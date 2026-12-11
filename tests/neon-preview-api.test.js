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

test('Neon equipment, visits and reminder transports keep cookies and route mapping',async()=>{
  const original=globalThis.fetch, calls=[];
  try {
    globalThis.fetch=async (path,options)=>{
      calls.push({path,options});
      return new Response(JSON.stringify({items:[],item:{id:'synthetic'}}),{status:200});
    };
    const api=await import('../src/lib/neonPreviewApi.js');
    await api.listNeonEquipment('a b');
    await api.createNeonEquipment({customer_id:'test',label:'Fixture'});
    await api.listNeonVisits('equipment id');
    await api.createNeonVisit({equipment_id:'test',service_type:'higienizacao'});
    await api.listNeonReminders();
    await api.completeNeonReminder('reminder id');
    assert.deepEqual(calls.map(c=>c.path),[
      '/api/equipment?customerId=a%20b','/api/equipment',
      '/api/visits?equipmentId=equipment%20id','/api/visits',
      '/api/reminders','/api/reminders/reminder%20id',
    ]);
    assert.ok(calls.every(c=>c.options.credentials==='same-origin' && c.options.cache==='no-store'));
    assert.equal(JSON.parse(calls.at(-1).options.body).status,'concluido');
  }finally{globalThis.fetch=original;}
});
