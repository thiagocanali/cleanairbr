import {requireAdmin} from './require-admin.js';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const columns='id,full_name,phone,email,preferred_contact,contact_consent,created_at';
export function makeCustomerService(deps){
 if(typeof deps?.query!=='function')throw new TypeError('Executor SQL não configurado.');
 return {
 async list(request,search=''){
  await requireAdmin(request,deps);
  if(typeof search!=='string'||search.length>200)throw new TypeError('Busca inválida.');
  const result=await deps.query("select "+columns+" from public.customers where strpos(lower(full_name),lower($1::text)) > 0 or $1::text = '' order by full_name,id limit 100",[search.trim()]);
  return result.rows;
 },
 async create(request,input){
  await requireAdmin(request,deps);
  if(!input||typeof input!=='object'||Array.isArray(input))throw new TypeError('Cliente inválido.');
  const name=input.full_name;
  if(typeof name!=='string'||!name.trim()||name.length>200)throw new TypeError('Nome inválido.');
  const optional=(key,max)=>{const v=input[key];if(v==null||v==='')return null;if(typeof v!=='string'||v.length>max)throw new TypeError('Campo inválido: '+key);return v.trim()||null;};
  const contact=input.preferred_contact??'whatsapp';
  const consent=input.contact_consent??false;
  if(!['whatsapp','phone','email','none'].includes(contact)||typeof consent!=='boolean')throw new TypeError('Preferência de contato inválida.');
  const values=[name.trim(),optional('phone',50),optional('email',254),contact,consent];
  const result=await deps.query('insert into public.customers(full_name,phone,email,preferred_contact,contact_consent) values ($1,$2,$3,$4,$5) returning '+columns,values);
  const row=result?.rows?.[0];
  if(!row||!UUID.test(row.id))throw new Error('Banco não confirmou o cadastro.');
  return row;
 }
 };
}
