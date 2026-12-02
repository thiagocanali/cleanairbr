import test from 'node:test';
import assert from 'node:assert/strict';
import {AccessDenied,requireAdmin} from '../api/_lib/require-admin.js';
const request={};
const providers=(session,user)=>({getSession:async()=>session&&session.session===undefined?{...session,session:{expiresAt:new Date(Date.now()+60_000)}}:session,findUser:async()=>user});
test('nega acesso sem sessão',async()=>{await assert.rejects(requireAdmin(request,providers(null,null)),e=>e instanceof AccessDenied&&e.status===401)});
test('nega sessão sem identificador',async()=>{await assert.rejects(requireAdmin(request,providers({user:{}},null)),e=>e.status===401)});
test('nega conta não cadastrada',async()=>{await assert.rejects(requireAdmin(request,providers({user:{id:'u1'}},null)),e=>e.status===403)});
test('nega papel comum mesmo que sessão declare admin',async()=>{await assert.rejects(requireAdmin(request,providers({user:{id:'u1',role:'admin'}},{id:'u1',role:'user'})),e=>e.status===403)});
test('nega usuário de outro identificador',async()=>{await assert.rejects(requireAdmin(request,providers({user:{id:'u1'}},{id:'u2',role:'admin'})),e=>e.status===403)});
test('permite somente administrador verificado no banco',async()=>{assert.deepEqual(await requireAdmin(request,providers({user:{id:'u1'}},{id:'u1',role:'admin'})),{userId:'u1'})});
test('nega quando provedores não estão configurados',async()=>{await assert.rejects(requireAdmin(request,{}),TypeError)});

test('nega sessão expirada antes de buscar o papel no banco',async()=>{let called=0;await assert.rejects(requireAdmin(request,{getSession:async()=>({user:{id:'u1'},session:{expiresAt:new Date(0)}}),findUser:async()=>{called++;return {id:'u1',role:'admin'}}}),e=>e.status===401);assert.equal(called,0)});
test('nega expiração malformada',async()=>{await assert.rejects(requireAdmin(request,{getSession:async()=>({user:{id:'u1'},session:{expiresAt:'invalid'}}),findUser:async()=>({id:'u1',role:'admin'})}),e=>e.status===401)});
test('aceita sessão futura com papel administrativo confirmado no banco',async()=>{const date=new Date(Date.now()+60_000);assert.deepEqual(await requireAdmin(request,{getSession:async()=>({user:{id:'u1'},session:{expiresAt:date}}),findUser:async()=>({id:'u1',role:'admin'})}),{userId:'u1'})});

test('nega sessão sem expiração antes de acessar role',async()=>{let reads=0;await assert.rejects(requireAdmin(request,{getSession:async()=>({user:{id:'u1'},session:{}}),findUser:async()=>{reads++;return {id:'u1',role:'admin'}}}),e=>e.status===401);assert.equal(reads,0)});
test('nega expiração null e sessões inválidas',async()=>{for(const expiresAt of [null,undefined,'',NaN,0,1,Date.now()+60_000,{},true]){await assert.rejects(requireAdmin(request,{getSession:async()=>({user:{id:'u1'},session:{expiresAt}}),findUser:async()=>({id:'u1',role:'admin'})}),e=>e.status===401)}});
