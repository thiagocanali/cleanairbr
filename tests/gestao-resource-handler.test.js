import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGestaoResourceHandler } from '../api/_lib/gestao-resource-handler.js';

const origin='https://gestao.example.invalid';
const id='123e4567-e89b-42d3-a456-426614174000';
function setup(role='admin') {
  const calls=[];
  const deps={
    allowedOrigins:[origin],
    getSession:async()=>({user:{id:'synthetic-admin'},session:{expiresAt:new Date(Date.now()+60000)}}),
    findUser:async()=>({id:'synthetic-admin',role}),
    query:async(sql,args)=>{
      calls.push({sql,args});
      return {rows:sql.includes('create_service_visit')?[{id}]:[{id,customer_id:id,label:'Equipamento CI',status:'concluido'}]};
    },
  };
  return {deps,calls,handle:makeGestaoResourceHandler(deps)};
}
function req(method,path,body,headers={}) {
  return new Request(origin+path,{
    method,
    headers:{
      ...(method!=='GET'?{origin,'sec-fetch-site':'same-origin','content-type':'application/json'}:{}),
      ...headers,
    },
    ...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)}),
  });
}
test('non-admin and anonymous users never query equipment, visits or reminders',async()=>{
  const {handle,calls,deps}=setup('customer');
  for(const path of ['/api/equipment?customerId='+id,'/api/visits?equipmentId='+id,'/api/reminders']){
    const result=await handle(req('GET',path));
    assert.equal(result.status,403);
  }
  deps.getSession=async()=>null;
  assert.equal((await handle(req('GET','/api/reminders'))).status,401);
  assert.equal(calls.length,0);
});
test('equipment accepts whitelisted fields and parameterized SQL',async()=>{
  const {handle,calls}=setup();
  const created=await handle(req('POST','/api/equipment',{customer_id:id,label:'Teste',brand:'Fabricante'}));
  assert.equal(created.status,201);
  assert.match(calls[0].sql,/INSERT INTO public.equipment/);
  assert.deepEqual(calls[0].args,[id,'Teste','Fabricante',null]);
  const updated=await handle(req('PATCH','/api/equipment/'+id,{model:'Novo'}));
  assert.equal(updated.status,200);
  assert.match(calls[1].sql,/model=\$1/);
  assert.deepEqual(calls[1].args,['Novo',id]);
  const deleted=await handle(req('DELETE','/api/equipment/'+id));
  assert.equal(deleted.status,200);
  assert.deepEqual(calls[2].args,[id]);
});
test('writes reject cross-origin requests, malformed JSON and invalid identifiers without SQL',async()=>{
  const {handle,calls}=setup();
  const external=await handle(req('POST','/api/equipment',{customer_id:id,label:'X'},
    {origin:'https://evil.example.invalid','sec-fetch-site':'cross-site'}));
  assert.equal(external.status,403);
  assert.equal((await handle(req('POST','/api/equipment','not-json'))).status,400);
  assert.equal((await handle(req('POST','/api/equipment',{customer_id:'bad',label:'X'}))).status,400);
  assert.equal((await handle(req('PATCH','/api/reminders/'+id,{status:'dispensado'}))).status,400);
  assert.equal((await handle(req('DELETE','/api/visits/'+id))).status,405);
  assert.equal(calls.length,0);
});
test('visits use the atomic PostgreSQL procedure and validate measurements before SQL',async()=>{
  const {handle,calls}=setup();
  const visit={equipment_id:id,service_type:'higienizacao',description:'CI',next_contact_on:null,
    measurements:[{phase:'antes',air_velocity_ms:3.2}]};
  const created=await handle(req('POST','/api/visits',visit));
  assert.equal(created.status,201);
  assert.match(calls[0].sql,/public\.create_service_visit/);
  assert.deepEqual(calls[0].args.slice(0,4),[id,'higienizacao','CI',null]);
  assert.equal((await handle(req('POST','/api/visits',
    {...visit,measurements:[{phase:'antes'},{phase:'antes'}]}))).status,400);
  assert.equal(calls.length,1);
});
test('read contracts paginate with bounded queries and reminders complete only pending items',async()=>{
  const {handle,calls}=setup();
  assert.equal((await handle(req('GET','/api/equipment?customerId='+id))).status,200);
  assert.equal((await handle(req('GET','/api/visits?equipmentId='+id))).status,200);
  assert.equal((await handle(req('GET','/api/reminders'))).status,200);
  assert.ok(calls.every(c=>/LIMIT 100|INSERT|UPDATE|DELETE/.test(c.sql)));
  const complete=await handle(req('PATCH','/api/reminders/'+id,{status:'concluido'}));
  assert.equal(complete.status,200);
  assert.match(calls.at(-1).sql,/status='pendente'/);
});
