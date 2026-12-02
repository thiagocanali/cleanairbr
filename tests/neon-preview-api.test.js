import test from 'node:test';
import assert from 'node:assert/strict';
import { signInNeon, signOutNeon, listNeonCustomers, createNeonCustomer, getNeonSession } from '../src/lib/neonPreviewApi.js';

test('Neon preview sends same-origin cookies and never stores bearer tokens', async () => {
  const original = globalThis.fetch, calls = [];
  try {
    globalThis.fetch = async (path, options) => {
      calls.push({path,options});
      return new Response(JSON.stringify({ user: { id: 'test' }, items: [] }), {status:200});
    };
    await signInNeon('synthetic@example.invalid','synthetic-pass');
    await getNeonSession();
    await listNeonCustomers('A B');
    await createNeonCustomer({full_name:'Synthetic',contact_consent:false});
    await signOutNeon();
    assert.deepEqual(calls.map(x=>x.path), [
      '/api/auth/sign-in/email','/api/auth/get-session',
      '/api/customers?search=A%20B','/api/customers','/api/auth/sign-out',
    ]);
    assert.ok(calls.every(x=>x.options.credentials==='same-origin' && x.options.cache==='no-store'));
    assert.equal(calls[0].options.headers.Authorization,undefined);
    assert.deepEqual(JSON.parse(calls[3].options.body),{full_name:'Synthetic',contact_consent:false});
  } finally { globalThis.fetch = original; }
});
test('Neon preview rejects authentication errors without retrying state-changing writes', async () => {
  const original = globalThis.fetch; let count=0;
  try {
    globalThis.fetch = async () => { count++; return new Response(JSON.stringify({error:'Negado'}),{status:401}); };
    await assert.rejects(createNeonCustomer({full_name:'Synthetic'}),/Negado/);
    assert.equal(count,1);
  } finally { globalThis.fetch=original; }
});
