import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { makeCustomersHandler } from '../api/_lib/customers-handler.js';
import { makeAdminUserLookup } from '../api/_lib/admin-user-lookup.js';

// Integration test runs ONLY against an ephemeral PostgreSQL service in GitHub CI.
// Never accept an arbitrary remote DATABASE_URL or run against production.
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.PGHOST !== '127.0.0.1' ||
    process.env.PGDATABASE !== 'cleanair_ci' || process.env.PGUSER !== 'cleanair_ci' ||
    !process.env.CI_PG_MODULE_PATH) {
  throw new Error('Only the isolated CI PostgreSQL service is permitted');
}
const require = createRequire(import.meta.url);
const { Client } = require(process.env.CI_PG_MODULE_PATH);
const db = new Client({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT),
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  connectionTimeoutMillis: 3000,
});
await db.connect();
let createdCustomerId;
let sqlCalls = 0;
const query = async (statement, params) => {
  sqlCalls += 1;
  return db.query(statement, params);
};
const userId = 'ci-customers-auth';
const email = 'customer-fixture@example.invalid';
const allowed = 'https://gestao.example.invalid';
function request(method, path = '/api/customers', data, headers = {}) {
  return new Request(allowed + path, {
    method,
    headers: {
      ...(method === 'POST' || method === 'PATCH' ? { 'sec-fetch-site': 'same-origin', origin: allowed } : {}),
      ...headers,
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
}
try {
  await db.query(
    'INSERT INTO public.auth_user(id,name,email,email_verified) VALUES ($1,$2,$3,true)',
    [userId, 'Usuário fictício CI', email],
  );
  await db.query(
    'INSERT INTO public.app_users(email,name,role,auth_user_id) VALUES ($1,$2,$3,$4)',
    [email, 'Admin fictício CI', 'admin', userId],
  );
  const findUser = makeAdminUserLookup(query);
  const deps = {
    query,
    findUser,
    getSession: async () => ({ user: { id: userId }, session: { expiresAt: new Date(Date.now() + 60_000) } }),
    allowedOrigins: [allowed],
  };
  const handle = makeCustomersHandler(deps);
  const name = "Cliente ' verificação CI";
  const created = await handle(request('POST', '/api/customers', {
    full_name: name,
    phone: '47900000000',
    contact_consent: true,
  }));
  assert.equal(created.status, 201, 'admin create must succeed');
  createdCustomerId = (await created.json()).item.id;
  assert.match(createdCustomerId, /^[0-9a-f-]{36}$/);
  assert.equal(created.headers.get('cache-control'), 'no-store');
  const persisted = await db.query('SELECT full_name, phone, contact_consent FROM public.customers WHERE id=$1::uuid', [createdCustomerId]);
  assert.deepEqual(persisted.rows[0], { full_name: name, phone: '47900000000', contact_consent: true });

  const result = await handle(request('GET', '/api/customers?search=' + encodeURIComponent(name)));
  assert.equal(result.status, 200);
  assert.equal((await result.json()).items.some(x => x.id === createdCustomerId), true);

  const injected = await handle(request('GET', '/api/customers?search=' + encodeURIComponent("' OR TRUE --")));
  assert.equal(injected.status, 200);
  assert.equal((await injected.json()).items.some(x => x.id === createdCustomerId), false,
    'SQL interpolation/injection must never broaden customer search');

  const updated = await handle(request('PATCH', '/api/customers/' + createdCustomerId, {
    full_name: 'Nome atualizado CI',
    preferred_contact: 'none',
  }));
  assert.equal(updated.status, 200);
  const after = await db.query('SELECT full_name,preferred_contact FROM public.customers WHERE id=$1::uuid', [createdCustomerId]);
  assert.deepEqual(after.rows[0], { full_name: 'Nome atualizado CI', preferred_contact: 'none' });

  const beforeAnonymous = sqlCalls;
  const unauthorized = makeCustomersHandler({ ...deps, getSession: async () => null });
  assert.equal((await unauthorized(request('GET'))).status, 401);
  assert.equal(sqlCalls, beforeAnonymous, 'anonymous users must not execute SQL');
  const noRole = makeCustomersHandler({
    ...deps,
    findUser: async () => ({ id: userId, role: 'customer' }),
  });
  assert.equal((await noRole(request('GET'))).status, 403);
  assert.equal(sqlCalls, beforeAnonymous, 'non-admin users must not execute customer SQL');

  const beforeCsrf = sqlCalls;
  assert.equal((await handle(request('POST', '/api/customers', { full_name: 'invasor' },
    { origin: 'https://evil.example.invalid', 'sec-fetch-site': 'cross-site' }))).status, 403);
  assert.equal(sqlCalls, beforeCsrf, 'cross-origin writes must be denied before SQL');

  console.log('Ephemeral PostgreSQL: admin CRUD, parameter binding, auth and Origin checks passed');
} finally {
  if (createdCustomerId) {
    await db.query('DELETE FROM public.customers WHERE id = $1::uuid', [createdCustomerId]);
  }
  await db.query('DELETE FROM public.auth_user WHERE id = $1', [userId]);
  await db.end();
}
