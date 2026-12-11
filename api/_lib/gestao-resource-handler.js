import { requireAdmin, AccessDenied } from './require-admin.js';
import { createAuthorizedVisit } from './create-authorized-visit.js';
import { VisitValidationError } from './visit-validation.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields = ['label','brand','model'];
const responseHeaders = {
  'content-type':'application/json; charset=utf-8',
  'cache-control':'no-store', 'x-content-type-options':'nosniff',
};
const reply = (status,data) => new Response(JSON.stringify(data),{status,headers:responseHeaders});
const validId = value => typeof value==='string' && UUID.test(value);
const optionalText = (value,max=200) => {
  if(value===null || value===undefined || value==='') return null;
  if(typeof value!=='string' || value.length>max) throw new TypeError('Campo inválido.');
  return value.trim()||null;
};
function payloadObject(value) {
  if(!value || typeof value!=='object' || Array.isArray(value)) throw new TypeError('JSON inválido.');
  return value;
}
function equipmentFields(body,creating) {
  const data = payloadObject(body);
  const result={};
  if(creating) {
    if(!validId(data.customer_id))throw new TypeError('Cliente inválido.');
    result.customer_id=data.customer_id;
  }
  for(const field of fields) {
    if(!Object.hasOwn(data,field))continue;
    result[field]=optionalText(data[field]);
    if(field==='label' && !result[field])throw new TypeError('Identificação obrigatória.');
  }
  if(creating && !result.label)throw new TypeError('Identificação obrigatória.');
  if(!creating && !Object.keys(result).length)throw new TypeError('Nenhuma alteração informada.');
  return result;
}
function writeIsSameOrigin(request,allowedOrigins) {
  const origin=request.headers.get('origin');
  const site=request.headers.get('sec-fetch-site');
  if(site==='cross-site'||site==='same-site')return false;
  if(origin) return Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
  return site==='same-origin';
}
async function readBody(request) {
  const mime=request.headers.get('content-type') ?? '';
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(mime))
    throw Object.assign(new TypeError('Envie JSON.'),{httpStatus:415});
  const length=request.headers.get('content-length');
  if(length!==null) {
    if(!/^(?:0|[1-9][0-9]*)$/.test(length.trim()))
      throw new TypeError('Content-Length inválido.');
    if(Number(length)>16384)throw Object.assign(new TypeError('Requisição grande.'),{httpStatus:413});
  }
  const raw=await request.text();
  if(Buffer.byteLength(raw,'utf8')>16384)
    throw Object.assign(new TypeError('Requisição grande.'),{httpStatus:413});
  try { return payloadObject(JSON.parse(raw)); }
  catch { throw new TypeError('JSON inválido.'); }
}
export function makeGestaoResourceHandler(deps) {
  if(typeof deps?.getSession!=='function'||typeof deps?.findUser!=='function'||
     typeof deps?.query!=='function')throw new TypeError('Backend não configurado.');
  return async request => {
    try {
      const url=new URL(request.url), method=request.method;
      const match=/^\/api\/(equipment|visits|reminders)(?:\/([0-9a-f-]+))?$/i.exec(url.pathname);
      if(!match)return reply(404,{error:'Rota não encontrada.'});
      const [,resource,id]=match;
      const allowed = resource==='equipment'
        ? ((!id && ['GET','POST'].includes(method)) || (id && ['PATCH','DELETE'].includes(method)))
        : resource==='visits'
          ? !id && ['GET','POST'].includes(method)
          : ((!id && method==='GET') || (id && method==='PATCH'));
      if(!allowed)return reply(405,{error:'Método não permitido.'});
      if(id && !validId(id))return reply(400,{error:'Identificador inválido.'});
      if(!['GET','HEAD'].includes(method)&&!writeIsSameOrigin(request,deps.allowedOrigins))
        return reply(403,{error:'Origem não autorizada.'});
      // Every operation checks database-backed admin role before reading request body.
      await requireAdmin(request,deps);
      const body=method==='POST'||method==='PATCH'?await readBody(request):undefined;
      const query=deps.query;
      if(resource==='equipment') {
        if(method==='GET'){
          const customerId=url.searchParams.get('customerId');
          if(!validId(customerId))return reply(400,{error:'Cliente inválido.'});
          const result=await query('SELECT id,customer_id,label,brand,model,equipment_type,capacity_btu,created_at FROM public.equipment WHERE customer_id=$1::uuid ORDER BY created_at DESC LIMIT 100',[customerId]);
          return reply(200,{items:result.rows});
        }
        if(method==='POST'){
          const data=equipmentFields(body,true);
          const result=await query('INSERT INTO public.equipment(customer_id,label,brand,model) VALUES ($1::uuid,$2,$3,$4) RETURNING id,customer_id,label,brand,model',[data.customer_id,data.label,data.brand??null,data.model??null]);
          return reply(201,{item:result.rows[0]});
        }
        if(method==='PATCH'){
          const data=equipmentFields(body,false),keys=Object.keys(data);
          const params=keys.map(k=>data[k]);params.push(id);
          const assignments=keys.map((key,i)=>key+'=$'+(i+1)).join(',');
          const result=await query('UPDATE public.equipment SET '+assignments+' WHERE id=$'+params.length+'::uuid RETURNING id,customer_id,label,brand,model',params);
          return result.rows[0]?reply(200,{item:result.rows[0]}):reply(404,{error:'Equipamento não encontrado.'});
        }
        const result=await query('DELETE FROM public.equipment WHERE id=$1::uuid RETURNING id',[id]);
        return result.rows.length?reply(200,{item:result.rows[0]}):reply(404,{error:'Equipamento não encontrado.'});
      }
      if(resource==='visits'){
        if(method==='GET'){
          const equipmentId=url.searchParams.get('equipmentId');
          if(!validId(equipmentId))return reply(400,{error:'Equipamento inválido.'});
          const result=await query("SELECT v.id,v.equipment_id,v.performed_at,v.service_type,v.description,v.next_contact_on,COALESCE((SELECT json_agg(m ORDER BY m.phase) FROM public.measurements m WHERE m.visit_id=v.id),'[]'::json) AS measurements FROM public.service_visits v WHERE v.equipment_id=$1::uuid ORDER BY v.performed_at DESC LIMIT 100",[equipmentId]);
          return reply(200,{items:result.rows});
        }
        const created=await createAuthorizedVisit(request,deps,body);
        return reply(201,{item:created});
      }
      if(method==='GET'){
        const result=await query("SELECT r.id,r.customer_id,r.equipment_id,r.due_on,r.status,json_build_object('full_name',c.full_name,'phone',c.phone,'preferred_contact',c.preferred_contact,'contact_consent',c.contact_consent) AS customers,json_build_object('label',e.label) AS equipment FROM public.reminders r JOIN public.customers c ON c.id=r.customer_id JOIN public.equipment e ON e.id=r.equipment_id WHERE r.status='pendente' ORDER BY r.due_on,r.id LIMIT 100",[]);
        return reply(200,{items:result.rows});
      }
      if(body.status!=='concluido')return reply(400,{error:'Status inválido.'});
      const result=await query("UPDATE public.reminders SET status='concluido',contacted_at=now() WHERE id=$1::uuid AND status='pendente' RETURNING id,status,contacted_at",[id]);
      return result.rows.length?reply(200,{item:result.rows[0]}):reply(404,{error:'Lembrete não encontrado.'});
    } catch(error) {
      if(error instanceof AccessDenied)return reply(error.status,{error:error.message});
      if(error instanceof TypeError)return reply(error.httpStatus??400,{error:error.message});
      // No SQL exceptions, credentials, or user data in public errors.
      return reply(500,{error:'Não foi possível concluir a operação.'});
    }
  };
}
