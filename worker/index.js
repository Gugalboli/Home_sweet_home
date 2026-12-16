// Worker do site: serve a pasta site/ (assets) e guarda o arranjo dos objetos (menu Objetos) na nuvem.
// O arranjo fica num Durable Object (armazenamento do próprio Cloudflare, sem banco externo), então vale para
// qualquer aparelho e não some ao limpar o navegador.
//   GET  /api/arranjo            -> { arranjo, atualizado }   (arranjo = null se nunca foi salvo)
//   PUT  /api/arranjo            <- arranjo (JSON do menu Objetos)
//   GET  /api/arranjo/historico  -> lista das cópias anteriores (uma a cada 10 min, até 60)
//   GET  /api/arranjo/historico/<n> -> a cópia n (0 = a mais recente)
// Versões compartilhadas (botão "Compartilhar versão"): uma cópia congelada do arranjo, com link próprio (?v=<id>).
//   POST /api/versoes            <- { nome?, arranjo }  -> { id, criada }
//   GET  /api/versoes            -> lista (id, nome, criada, objetos), da mais nova para a mais antiga
//   GET  /api/versoes/<id>       -> { id, nome, criada, arranjo }
import { DurableObject } from 'cloudflare:workers';

const LIMITE = 200 * 1024, MAX_HIST = 60, INTERVALO_HIST = 10 * 60 * 1000, MAX_VERSOES = 500;
const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789';  // sem letras e números que se confundem (l, 1, o, 0, i)
const novoId = () => Array.from(crypto.getRandomValues(new Uint8Array(7)), (b) => ALFABETO[b % ALFABETO.length]).join('');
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
    if (url.pathname === '/api/versoes' && req.method === 'POST') {
      const texto = await req.text();
      if (texto.length > LIMITE) return json({ erro: 'versão grande demais' }, 413);
      let d; try { d = JSON.parse(texto); } catch { return json({ erro: 'JSON inválido' }, 400); }
      if (!d || !valido(d.arranjo)) return json({ erro: 'formato inválido' }, 400);
      const indice = (await s.get('versoes')) ?? [];
      if (indice.length >= MAX_VERSOES) return json({ erro: 'limite de versões atingido' }, 507);
      let id; do id = novoId(); while (await s.get(`versao:${id}`));
      const nome = typeof d.nome === 'string' ? d.nome.trim().slice(0, 80) : '';
      const criada = new Date().toISOString();
      await s.put({ [`versao:${id}`]: { id, nome, criada, arranjo: d.arranjo }, versoes: [{ id, nome, criada, objetos: d.arranjo.objetos.length }, ...indice] });
      return json({ id, criada }, 201);
    }
    if (url.pathname === '/api/versoes' && req.method === 'GET') return json((await s.get('versoes')) ?? []);
    const mv = url.pathname.match(/^\/api\/versoes\/([a-z0-9]{4,16})$/);
    if (mv && req.method === 'GET') {
      const v = await s.get(`versao:${mv[1]}`);
      return v ? json(v) : json({ erro: 'versão não encontrada' }, 404);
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
    if (url.pathname.startsWith('/api/arranjo') || url.pathname.startsWith('/api/versoes')) {
      return env.ARRANJO.get(env.ARRANJO.idFromName('gustavo')).fetch(req);  // um arranjo só, o do apartamento
    }
    return env.ASSETS.fetch(req);
  },
};
