import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCustomersHandler } from '../api/_lib/customers-handler.js';

const customerId = '11111111-1111-4111-8111-111111111111';
function build(role='admin') {
  const calls = [];
  const deps = {
    getSession: async () => ({ user: { id: 'verified-user' }, session: { expiresAt: new Date(Date.now() + 60_000) } }),
    findUser: async id => ({ id, role }),
    query: async (sql, args) => {
      calls.push({ sql, args });
      return { rows: sql.startsWith('select ') ? [{ id: customerId, full_name: 'Teste' }]
        : [{ id: customerId, full_name: 'Teste' }] };
    },
  };
  return { handler: makeCustomersHandler(deps), calls, deps };
}
const req = (method, path, body, headers={}) => new Request('https://example.invalid'+path,
  
  { method, headers: { ...(method === 'POST' || method === 'PATCH' ? {'sec-fetch-site':'same-origin'} : {}), ...headers }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });

test('rejects providers missing at startup, fails closed', () => {
  assert.throws(() => makeCustomersHandler({ query: async () => null }), /providers required/);
});
test('anonymous session and non-admin roles never query customer data', async () => {
  for (const role of ['user', 'manager']) {
    const { handler, calls } = build(role);
    const response = await handler(req('GET', '/api/customers'));
    assert.equal(response.status, 403);
    assert.equal(calls.length, 0);
  }
  const { handler, calls, deps } = build();
  deps.getSession = async () => null;
  assert.equal((await handler(req('GET', '/api/customers'))).status, 401);
  assert.equal(calls.length, 0);
});
test('admin listing parametrizes search and disables caching', async () => {
  const { handler, calls } = build();
  const response = await handler(req('GET', '/api/customers?search='+encodeURIComponent("a' OR TRUE")));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(calls[0].args, ["a' OR TRUE"]);
  assert.equal((await response.json()).items.length, 1);
});
test('create and update use backend permission checks and parameterized SQL', async () => {
  const { handler, calls } = build();
  const created = await handler(req('POST', '/api/customers', { full_name: 'Teste' }));
  assert.equal(created.status, 201);
  const updated = await handler(req('PATCH', '/api/customers/'+customerId, { full_name: 'Teste' }));
  assert.equal(updated.status, 200);
  assert.ok(calls.every(x => x.sql.includes('$1')));
  assert.ok(calls.some(x => x.sql.startsWith('insert ')));
  assert.ok(calls.some(x => x.sql.startsWith('update ')));
});
test('rejects invalid JSON and oversized requests without database writes', async () => {
  const { handler, calls } = build();
  assert.equal((await handler(req('POST', '/api/customers', '{oops'))).status, 400);
  assert.equal((await handler(req('POST', '/api/customers', 'a'.repeat(16385)))).status, 413);
  assert.equal(calls.length, 0);
});
test('rejects unsupported routes and methods without opening SQL', async () => {
  const { handler, calls } = build();
  assert.equal((await handler(req('DELETE', '/api/customers/'+customerId))).status, 405);
  assert.equal((await handler(req('GET', '/api/other'))).status, 404);
  assert.equal(calls.length, 0);
});
test('hides query exceptions from HTTP responses', async () => {
  const { handler, deps } = build();
  deps.query = async () => { throw new Error('private database connection string') };
  const response = await handler(req('GET','/api/customers'));
  assert.equal(response.status, 500);
  assert.doesNotMatch(JSON.stringify(await response.json()), /connection string/);
});

test('cross-origin mutation is denied before SQL and without valid Fetch Metadata', async () => {
  const { handler, calls } = build();
  assert.equal((await handler(req('POST','/api/customers',{full_name:'X'},{'origin':'https://attacker.invalid','sec-fetch-site':'cross-site'}))).status,403);
  assert.equal((await handler(req('POST','/api/customers',{full_name:'X'},{'sec-fetch-site':''}))).status,403);
  assert.equal(calls.length,0);
});

test('untrusted Origin cannot claim same-origin using a forged URL', async () => {
  const { handler, calls } = build();
  assert.equal((await handler(req('POST','/api/customers',{full_name:'X'}, {'origin':'https://attacker.invalid','sec-fetch-site':'same-origin'}))).status,403);
  assert.equal(calls.length,0);
});

test('não interpreta DELETE e PATCH em coleção como escrita autorizada', async () => {
  const { handler, calls } = build();
  assert.equal((await handler(req('PATCH', '/api/customers', {full_name:'Teste'}))).status, 405);
  assert.equal((await handler(req('POST', '/api/customers/' + customerId, {full_name:'Teste'}))).status, 405);
  assert.equal(calls.length, 0);
});

test('rota ou método desconhecido não consulta sessão nem SQL', async () => {
  const { handler, calls, deps } = build();
  let checks = 0;
  deps.getSession = async () => { checks += 1; throw new Error('should not authenticate'); };
  assert.equal((await handler(req('GET', '/api/unknown'))).status, 404);
  assert.equal((await handler(req('DELETE', '/api/customers/' + customerId))).status, 405);
  assert.equal(checks, 0);
  assert.equal(calls.length, 0);
});

test('Content-Length malformado não entra na escrita SQL', async () => {
  const { handler, calls } = build();
  const request = req('POST', '/api/customers', { full_name: 'Teste' });
  const malformed = new Request(request.url, {method:'POST',headers:{'sec-fetch-site':'same-origin','content-length':'NaN'},body:'{"full_name":"Teste"}'});
  const result = await handler(malformed);
  assert.equal(result.status,400);
  assert.equal(calls.length,0);
});
