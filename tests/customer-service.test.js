import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCustomerService} from '../api/_lib/customer-service.js';
const id='123e4567-e89b-42d3-a456-426614174000';
const deps=query=>({query,getSession:async()=>({user:{id:'u'},session:{expiresAt:new Date(Date.now()+60_000)}}),findUser:async()=>({id:'u',role:'admin'})});
test('nega consulta sem sessão antes do SQL',async()=>{let calls=0;const s=makeCustomerService({...deps(async()=>{calls++}),getSession:async()=>null});await assert.rejects(s.list({}),e=>e.status===401);assert.equal(calls,0)});
test('busca literal parametrizada',async()=>{const s=makeCustomerService(deps(async(sql,p)=>{assert.match(sql,/strpos/);assert.deepEqual(p,["%' OR 1=1"]);return {rows:[]}}));assert.deepEqual(await s.list({},"%' OR 1=1"),[])});
test('cadastro normaliza dados e ignora papel enviado',async()=>{const s=makeCustomerService(deps(async(sql,p)=>{assert.match(sql,/insert into public.customers/);assert.deepEqual(p,['Ana',null,null,'whatsapp',false]);return {rows:[{id}]}}));assert.equal((await s.create({},{full_name:' Ana ',role:'admin'})).id,id)});
test('rejeita consentimento textual antes do SQL',async()=>{const s=makeCustomerService(deps(async()=>assert.fail('SQL indevido')));await assert.rejects(s.create({},{full_name:'Ana',contact_consent:'false'}),TypeError)});
test('não confirma cadastro sem ID',async()=>{const s=makeCustomerService(deps(async()=>({rows:[]})));await assert.rejects(s.create({},{full_name:'Ana'}),/não confirmou/)});

test('atualização parcial preserva campos omitidos e ignora papel',async()=>{const s=makeCustomerService(deps(async(sql,p)=>{assert.match(sql,/set full_name=\$1,updated_at=now\(\)/);assert.deepEqual(p,['Ana',id]);return {rows:[{id}]}}));assert.equal((await s.update({},id,{full_name:' Ana ',role:'admin'})).id,id)});
test('atualização rejeita ID inválido e campos não permitidos',async()=>{const s=makeCustomerService(deps(async()=>assert.fail('SQL indevido')));await assert.rejects(s.update({},'bad',{full_name:'Ana'}),TypeError);await assert.rejects(s.update({},id,{role:'admin'}),TypeError)});
test('atualização retorna null quando cliente não existe',async()=>{const s=makeCustomerService(deps(async()=>({rows:[]})));assert.equal(await s.update({},id,{phone:null}),null)});
