import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createNeonRuntime } from '../api/_lib/neon-runtime.js';
import { makeCustomersHandler } from '../api/_lib/customers-handler.js';

// Must never run against a configured remote database.
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.PGHOST !== '127.0.0.1' ||
    process.env.PGDATABASE !== 'cleanair_ci' || process.env.PGUSER !== 'cleanair_ci') {
  throw new Error('Better Auth integration is restricted to disposable local CI PostgreSQL');
}
const origin = 'http://127.0.0.1:3000';
const env = {
  NODE_ENV: 'test', CLEANAIR_NEON_API_ENABLED: 'true',
  CLEANAIR_ALLOW_SIGNUP: 'true', BETTER_AUTH_URL: origin,
  BETTER_AUTH_SECRET: 'synthetic-auth-integration-secret-32-chars',
  DATABASE_URL: 'postgresql://' + encodeURIComponent(process.env.PGUSER) + ':' +
    encodeURIComponent(process.env.PGPASSWORD) + '@127.0.0.1:5432/' + process.env.PGDATABASE,
};
const runtime = createNeonRuntime(env);
const defaultRole = await runtime.pool.query("SELECT column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='app_users' AND column_name='role'");
assert.equal(defaultRole.rows[0]?.column_default, null, 'admin role must never be implicit');
const email = 'ci-' + randomUUID() + '@example.invalid';
const password = 'synthetic-long-password-123';
const api = async (path, body, cookie = '') => runtime.auth.handler(new Request(origin + '/api/auth/' + path, {
  method: 'POST',
  headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
}));
let userId;
try {
  const registered = await api('sign-up/email', { name: 'Synthetic Admin', email, password });
  assert.equal(registered.status, 200, 'sign-up must create a synthetic account');
  const registeredBody = await registered.json();
  userId = registeredBody.user.id;
  const registeredCookies = registered.headers.getSetCookie()
    .map(value => value.split(';')[0]).join('; ');
  assert.ok(registeredCookies, 'registration must issue a session cookie');

  const loggedIn = await api('sign-in/email', { email, password });
  assert.equal(loggedIn.status, 200, 'sign-in must succeed with valid credentials');
  const cookie = loggedIn.headers.getSetCookie()
    .map(value => value.split(';')[0]).join('; ');
  assert.ok(cookie, 'login must issue a session cookie');
  const session = await runtime.auth.api.getSession({ headers: new Headers({ cookie }) });
  assert.equal(session?.user?.id, userId, 'session must resolve on server');

  const anonymous = await makeCustomersHandler(runtime)(
    new Request(origin + '/api/customers', { method: 'GET' }));
  assert.equal(anonymous.status, 401, 'unverified user cannot list customers');
  const nonAdmin = await makeCustomersHandler(runtime)(
    new Request(origin + '/api/customers', { headers: { cookie } }));
  assert.equal(nonAdmin.status, 403, 'new accounts never bootstrap admin automatically');

  await runtime.pool.query(
    'INSERT INTO public.app_users(email,name,role,auth_user_id) VALUES ($1,$2,$3,$4)',
    [email, 'CI Synthetic Admin', 'admin', userId]);
  const authorized = await makeCustomersHandler(runtime)(
    new Request(origin + '/api/customers', { headers: { cookie } }));
  assert.equal(authorized.status, 200, 'server role lookup permits a provisioned admin');

  const badPassword = await api('sign-in/email', { email, password: 'wrong-password-123' });
  assert.ok(badPassword.status >= 400, 'invalid password must not authenticate');
  const ended = await api('sign-out', {}, cookie);
  assert.equal(ended.status, 200, 'sign-out must revoke the session');
  const afterLogout = await runtime.auth.api.getSession({ headers: new Headers({ cookie }) });
  assert.equal(afterLogout, null, 'revoked cookie must not restore user session');

  console.log('Real Better Auth / disposable PostgreSQL: signup, signin, session, admin authorization, wrong password, logout passed');
} finally {
  if (userId) {
    await runtime.pool.query('DELETE FROM public.auth_user WHERE id = $1', [userId]);
  }
  await runtime.pool.end();
}
