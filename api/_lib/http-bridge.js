import { makeCustomersHandler } from './customers-handler.js';
import { makeGestaoResourceHandler } from './gestao-resource-handler.js';

export async function fromNodeRequest(req, origin, maxBytes = 16384) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers ?? {}))
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : String(value));
  const method = req.method ?? 'GET';
  let body;
  if (method !== 'GET' && method !== 'HEAD') {
    if (req.body !== undefined)
      body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    else {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += Buffer.byteLength(chunk);
        if (size > maxBytes) throw Object.assign(new Error('Request too large'), { status: 413 });
        chunks.push(Buffer.from(chunk));
      }
      body = Buffer.concat(chunks);
    }
    if (Buffer.byteLength(body) > maxBytes)
      throw Object.assign(new Error('Request too large'), { status: 413 });
  }
  return new Request(new URL(req.url?.startsWith('/') ? req.url : '/', origin),
    { method, headers, ...(body === undefined ? {} : { body }) });
}
export async function sendWebResponse(res, response) {
  res.statusCode = response.status;
  for (const [key, value] of response.headers.entries())
    if (key !== 'set-cookie') res.setHeader(key, value);
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  else if (response.headers.has('set-cookie'))
    res.setHeader('Set-Cookie', response.headers.get('set-cookie'));
  res.end(Buffer.from(await response.arrayBuffer()));
}
function unavailable(res, status = 503) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: status === 413 ? 'Requisição muito grande.' : 'Serviço indisponível.' }));
}
export async function handleAuthHttp(req, res, runtimeFactory) {
  try {
    const runtime = runtimeFactory();
    const request = await fromNodeRequest(req, runtime.allowedOrigins[0]);
    if (!new URL(request.url).pathname.startsWith('/api/auth/')) return unavailable(res);
    await sendWebResponse(res, await runtime.auth.handler(request));
  } catch (error) { unavailable(res, error?.status === 413 ? 413 : 503); }
}
export async function handleCustomersHttp(req, res, runtimeFactory) {
  try {
    const runtime = runtimeFactory();
    const request = await fromNodeRequest(req, runtime.allowedOrigins[0]);
    await sendWebResponse(res, await makeCustomersHandler(runtime)(request));
  } catch (error) { unavailable(res, error?.status === 413 ? 413 : 503); }
}

export async function handleGestaoResourceHttp(req, res, runtimeFactory) {
  try {
    const runtime = runtimeFactory();
    const request = await fromNodeRequest(req, runtime.allowedOrigins[0]);
    await sendWebResponse(res, await makeGestaoResourceHandler(runtime)(request));
  } catch (error) { unavailable(res, error?.status === 413 ? 413 : 503); }
}
