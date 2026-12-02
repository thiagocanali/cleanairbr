import test from 'node:test';
import assert from 'node:assert/strict';
import { fromNodeRequest, handleAuthHttp, handleCustomersHttp } from '../api/_lib/http-bridge.js';

const origin = 'https://gestao.example.invalid';
const customerId = '11111111-1111-4111-8111-111111111111';
function fakeRes() {
  return {
    statusCode: 200, headers: {}, payload: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(buffer) { this.payload = Buffer.isBuffer(buffer) ? buffer.toString() : String(buffer); },
  };
}

test('Node bridge preserves the original path, cookies and request body', async () => {
  const input = await fromNodeRequest({
    method: 'POST', url: '/api/auth/sign-in/email', headers: { cookie: 'test=present', origin },
    body: { email: 'synthetic@example.invalid', password: 'not-a-secret' },
  }, origin);
  assert.equal(new URL(input.url).pathname, '/api/auth/sign-in/email');
  assert.equal(input.headers.get('cookie'), 'test=present');
  assert.equal((await input.json()).email, 'synthetic@example.invalid');
});

test('auth bridge forwards verified server-side cookies without disclosing error details', async () => {
  let requested;
  const response = fakeRes();
  await handleAuthHttp({
    method: 'GET', url: '/api/auth/get-session', headers: { cookie: 'better-auth.session_token=synthetic' },
  }, response, () => ({
    allowedOrigins: [origin],
    auth: { handler: async request => {
      requested = request;
      return new Response(JSON.stringify({ user: { id: 'synthetic' } }), {
        status: 200, headers: { 'set-cookie': 'session=test; Path=/; HttpOnly; SameSite=Lax' },
      });
    } },
  }));
  assert.equal(response.statusCode, 200);
  assert.match(requested.headers.get('cookie'), /synthetic/);
  assert.match(response.headers['set-cookie'][0], /HttpOnly/);
  assert.equal(JSON.parse(response.payload).user.id, 'synthetic');
  const unavailable = fakeRes();
  await handleAuthHttp({ method: 'GET', url: '/api/auth/get-session', headers: {} },
    unavailable, () => { throw new Error('private database url'); });
  assert.equal(unavailable.statusCode, 503);
  assert.doesNotMatch(unavailable.payload, /database url/);
});

test('customer HTTP endpoint requires the real session and administrative role', async () => {
  let sqlCalls = 0;
  const deps = {
    allowedOrigins: [origin],
    getSession: async () => ({ user: { id: 'synthetic-user' }, session: { expiresAt: new Date(Date.now() + 60000) } }),
    findUser: async () => ({ id: 'synthetic-user', role: 'admin' }),
    query: async () => { sqlCalls++; return { rows: [{ id: customerId, full_name: 'Synthetic' }] }; },
  };
  const response = fakeRes();
  await handleCustomersHttp({ method: 'GET', url: '/api/customers?search=Synthetic', headers: {} },
    response, () => deps);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(JSON.parse(response.payload).items[0].id, customerId);
  assert.equal(sqlCalls, 1);

  const denied = fakeRes();
  await handleCustomersHttp({ method: 'GET', url: '/api/customers', headers: {} },
    denied, () => ({ ...deps, getSession: async () => null }));
  assert.equal(denied.statusCode, 401);
  assert.equal(sqlCalls, 1);

  const forged = fakeRes();
  await handleCustomersHttp({
    method: 'POST', url: '/api/customers',
    headers: { origin: 'https://evil.example.invalid', 'sec-fetch-site': 'cross-site' },
    body: JSON.stringify({ full_name: 'Forged' }),
  }, forged, () => deps);
  assert.equal(forged.statusCode, 403);
  assert.equal(sqlCalls, 1);
});

test('oversized Node request is rejected before reaching auth or SQL', async () => {
  const response = fakeRes();
  let authenticated = false;
  await handleCustomersHttp({
    method: 'POST', url: '/api/customers',
    headers: { 'sec-fetch-site': 'same-origin' },
    body: 'a'.repeat(16385),
  }, response, () => ({
    allowedOrigins: [origin],
    getSession: async () => { authenticated = true; return null; },
  }));
  assert.equal(response.statusCode, 413);
  assert.equal(authenticated, false);
});
