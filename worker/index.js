// Worker do site: serve a pasta site/ (assets) e guarda o arranjo dos objetos (menu Objetos) na nuvem.
// O arranjo fica num Durable Object (armazenamento do próprio Cloudflare, sem banco externo), então vale para
// qualquer aparelho e não some ao limpar o navegador.
//   GET  /api/arranjo            -> { arranjo, atualizado }   (arranjo = null se nunca foi salvo)
//   PUT  /api/arranjo            <- arranjo (JSON do menu Objetos)
//   GET  /api/arranjo/historico  -> lista das cópias anteriores (uma a cada 10 min, até 60)
//   GET  /api/arranjo/historico/<n> -> a cópia n (0 = a mais recente)
import { DurableObject } from 'cloudflare:workers';

const LIMITE = 200 * 1024, MAX_HIST = 60, INTERVALO_HIST = 10 * 60 * 1000;
const json = (dados, status = 200) => new Response(JSON.stringify(dados), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function valido(a) {
  if (!a || typeof a !== 'object' || !Array.isArray(a.objetos) || a.objetos.length > 300) return false;
  return a.objetos.every((o) => o && typeof o.id === 'string' && o.id.length < 80
    && ['x', 'y', 'altura', 'rotacao'].every((k) => o[k] === undefined || Number.isFinite(o[k]))
    && (o.escala === undefined || (Array.isArray(o.escala) && o.escala.length === 3 && o.escala.every((v) => Number.isFinite(v) && v > 0 && v < 20))));
}

export class Arranjo extends DurableObject {
  async fetch(req) {
    const url = new URL(req.url), s = this.ctx.storage;
    if (url.pathname === '/api/arranjo' && req.method === 'GET') {
      return json({ arranjo: (await s.get('arranjo')) ?? null, atualizado: (await s.get('atualizado')) ?? null });
    }
    if (url.pathname === '/api/arranjo' && req.method === 'PUT') {
      const texto = await req.text();
      if (texto.length > LIMITE) return json({ erro: 'arranjo grande demais' }, 413);
      let a; try { a = JSON.parse(texto); } catch { return json({ erro: 'JSON inválido' }, 400); }
      if (!valido(a)) return json({ erro: 'formato inválido' }, 400);
      const agora = Date.now(), anterior = await s.get('arranjo'), quando = await s.get('atualizado');
      if (anterior) {  // guarda uma cópia do que havia antes, no máximo uma a cada 10 minutos
        const hist = (await s.get('historico')) ?? [];
        if (!hist.length || agora - Date.parse(hist[0].atualizado) > INTERVALO_HIST) {
          hist.unshift({ atualizado: quando, arranjo: anterior });
          await s.put('historico', hist.slice(0, MAX_HIST));
        }
      }
      const atualizado = new Date(agora).toISOString();
      await s.put({ arranjo: a, atualizado });
      return json({ ok: true, atualizado });
    }
    if (url.pathname === '/api/arranjo/historico' && req.method === 'GET') {
      const hist = (await s.get('historico')) ?? [];
      return json(hist.map((h, i) => ({ n: i, atualizado: h.atualizado, objetos: h.arranjo.objetos.length })));
    }
    const m = url.pathname.match(/^\/api\/arranjo\/historico\/(\d+)$/);
    if (m && req.method === 'GET') {
      const h = ((await s.get('historico')) ?? [])[Number(m[1])];
      return h ? json(h) : json({ erro: 'não existe' }, 404);
    }
    return json({ erro: 'não encontrado' }, 404);
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/arranjo')) {
      return env.ARRANJO.get(env.ARRANJO.idFromName('gustavo')).fetch(req);  // um arranjo só, o do apartamento
    }
    return env.ASSETS.fetch(req);
  },
};
