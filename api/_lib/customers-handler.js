import { AccessDenied, requireAdmin } from './require-admin.js';
import { makeCustomerService } from './customer-service.js';

// Server-only transport adapter. Dependencies MUST come from a real verified
// auth provider and an isolated PostgreSQL pool before publishing an HTTP route.
// Never accept getSession/findUser/query implementations from request data.
export function makeCustomersHandler(deps) {
  const service = makeCustomerService(deps);
  if (typeof deps?.getSession !== 'function' || typeof deps?.findUser !== 'function') {
    throw new TypeError('Verified server authentication providers required');
  }
  return async function handle(request) {
    const headers = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    };
    const respond = (status, payload) => new Response(JSON.stringify(payload), { status, headers });
    try {
      const method = request?.method;
      const path = new URL(request.url).pathname;
      const match = /^\/api\/customers(?:\/([0-9a-f-]+))?$/i.exec(path);
      if (!match) return respond(404, { error: 'Rota não encontrada.' });
      if (!((method === 'GET' && !match[1]) || (method === 'POST' && !match[1]) ||
            (method === 'PATCH' && match[1]))) return respond(405, { error: 'Método não permitido.' });
      // Cookie-backed mutation must carry same-origin Fetch Metadata or an
      // explicitly configured trusted Origin. A matching Host is not proof.
      if (method === 'POST' || method === 'PATCH') {
        const origin = request.headers?.get?.('origin');
        const site = request.headers?.get?.('sec-fetch-site');
        const allowed = Array.isArray(deps.allowedOrigins) && origin && deps.allowedOrigins.includes(origin);
        // Never infer the trusted origin from user-controlled Host/URL. A
        // no-Origin request requires browser same-origin Fetch Metadata.
        if (site === 'cross-site' || site === 'same-site' ||
            (origin && !allowed) || (!origin && site !== 'same-origin')) {
          return respond(403, { error: 'Origem não autorizada.' });
        }
      }
      if (method === 'GET' && !match[1]) {
        const search = new URL(request.url).searchParams.get('search') ?? '';
        return respond(200, { items: await service.list(request, search) });
      }
      if ((method === 'POST' && !match[1]) || (method === 'PATCH' && match[1])) {
        // Require authorization BEFORE consuming or parsing the request body.
        // The service rechecks at the transaction/query boundary as defense in depth.
        await requireAdmin(request, deps);
        const declaredLength = request.headers?.get?.('content-length');
        if (declaredLength !== null && declaredLength !== undefined) {
          if (!/^(?:0|[1-9][0-9]*)$/.test(declaredLength.trim())) return respond(400, { error: 'Content-Length inválido.' });
          if (Number(declaredLength) > 16384) return respond(413, { error: 'Requisição muito grande.' });
        }
        const raw = await request.text();
        if (Buffer.byteLength(raw, 'utf8') > 16384) return respond(413, { error: 'Requisição muito grande.' });
        let input;
        try { input = JSON.parse(raw); } catch { return respond(400, { error: 'JSON inválido.' }); }
        const record = method === 'POST'
          ? await service.create(request, input)
          : await service.update(request, match[1], input);
        return respond(record ? method === 'POST' ? 201 : 200 : 404,
          record ? { item: record } : { error: 'Cliente não encontrado.' });
      }
      return respond(405, { error: 'Método não permitido.' });
    } catch (error) {
      if (error instanceof AccessDenied) return respond(error.status, { error: error.message });
      if (error instanceof TypeError) return respond(400, { error: 'Solicitação inválida.' });
      // Never expose SQL, stack traces, credentials or private customer data.
      return respond(500, { error: 'Não foi possível concluir a operação.' });
    }
  };
}
