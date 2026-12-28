// Ponto de entrada do Worker: /api/* vai para a API; o resto são os arquivos do site (public/).
import { onRequest } from './api.js';
import { SCHEMA, UPGRADES } from './schema.js';

// Cria as tabelas (se ainda não existirem) uma vez por instância do Worker.
let ready = null;
function ensureSchema(env) {
  ready ||= (async () => {
    for (const sql of UPGRADES) { try { await env.DB.prepare(sql).run(); } catch { /* já existe ou tabela nova */ } }
    await env.DB.batch(SCHEMA.map(sql => env.DB.prepare(sql)));
  })().catch(e => { ready = null; throw e; });
  return ready;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      await ensureSchema(env);
      return onRequest({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  },
};
