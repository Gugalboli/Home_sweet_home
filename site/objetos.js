// Menu "Objetos": coloca no apartamento os objetos do Gustavo (site/objetos/, vindos de scripts/publicar_objetos.py)
// e deixa mudar posição, rotação e tamanho de cada um. O arranjo fica salvo no navegador (localStorage) e pode
// ser baixado em JSON. Cada mudança é salva sozinha na nuvem (/api/arranjo, worker/index.js), e também no navegador
// (localStorage) para não perder nada sem internet. O arranjo "oficial" do projeto fica em site/objetos/layout.json
// (usado quando a nuvem ainda está vazia).
//
// Coordenadas do arranjo (as mesmas da planta): x = leste, y = sul (z do three.js), altura = y do three.js, em metros.
// rotacao (graus): 0 = frente do objeto virada para o sul (entrada); 90 = leste; 180 = norte (varanda); -90 = oeste.
// escala: [largura, altura, profundidade], 1 = tamanho do catálogo.
import * as THREE from 'three';
import { ITEM_REDE, configurarRedes, criarRede, montarPainelRede, superficieNaTela } from './rede.js';
import { criarFisica } from './fisica.js';

const CHAVE = 'hsh.arranjo.v2', CHAVE_V1 = 'hsh.arranjo.v1', API = 'api/arranjo', API_V = 'api/versoes', RAD = Math.PI / 180;
const VERSAO_URL = new URLSearchParams(location.search).get('v');  // ?v=<id>: abre uma versão compartilhada (congelada)
const $ = (id) => document.getElementById(id);
const fmt = (v, n = 2) => v.toFixed(n).replace('.', ',');
const FRENTE = (g) => {  // para onde a frente aponta, em palavras
  const a = ((Math.round(g) % 360) + 540) % 360 - 180;
  const nomes = [[0, 'entrada (sul)'], [90, 'leste'], [180, 'varanda (norte)'], [-180, 'varanda (norte)'], [-90, 'oeste']];
  let melhor = nomes[0]; for (const n of nomes) if (Math.abs(a - n[0]) < Math.abs(a - melhor[0])) melhor = n;
  return Math.abs(a - melhor[0]) <= 22 ? melhor[1] : `${Math.round(a)}°`;
};

// luz: motor de iluminação (site/luzes.js). Luminárias (itens com "luz") viram fontes de luz; o estado de cada uma
// (ligada, lúmens, cor, dimmer) vai junto no arranjo, no campo "luz" do objeto, e o das luminárias do apartamento
// em "luzes". Os pontos de luz genéricos (spot, plafon, pendente…) vêm de luz.catalogo, desenhados no próprio site.
export async function iniciarObjetos({ scene, camera, canvas, colisores, orbita, geo, getModo, loader, modelo, luz = null, pintura = null, vento = null }) {
  const catalogo = await fetch('objetos/catalogo.json').then((r) => r.json());
  catalogo.itens.push(ITEM_REDE);  // rede de dormir: feita no site, com física própria (rede.js)
  catalogo.itens.push(...(luz?.catalogo ?? []).filter((it) => !catalogo.itens.some((x) => x.id === it.id)));
  configurarRedes({ camera, orbita, getModo, geo, modelo: modelo ?? scene });
  const porId = Object.fromEntries(catalogo.itens.map((i) => [i.id, i]));
  const modelos = new Map();  // id -> Promise<Object3D> (cada .glb é baixado só uma vez)
  const carregar = (id) => {
    if (!modelos.has(id)) modelos.set(id, porId[id].criar ? Promise.resolve(porId[id].criar()) : loader.loadAsync(`objetos/${porId[id].arquivo}`).then((g) => g.scene));
    return modelos.get(id);
  };

  const grupo = new THREE.Group(); grupo.name = 'Objetos_Gustavo'; scene.add(grupo);
  const colocados = [];  // { uid, id, obj (Object3D), malhas[] }
  let sel = null, seq = 0;
  const caixa = new THREE.Box3Helper(new THREE.Box3(), 0xe67e22); caixa.visible = false; scene.add(caixa);
  // física: colisão, ímã nas paredes e entre objetos, cotas (site/fisica.js)
  const fis = criarFisica({ scene, camera, geo, colisores, porId, colocados, caixa });

  // ------------------------------------------------------------ colocar / tirar
  async function adicionar(id, d = {}) {
    const item = porId[id]; if (!item) return null;
    if (item.tipo === 'rede') {  // a rede não é um .glb: é simulada (rede.js)
      const rede = criarRede(d, () => { salvar(); if (sel?.rede === rede) atualizar(); });
      const c = { uid: ++seq, id, obj: rede.obj, malhas: rede.malhas, rede };
      rede.obj.userData.colocado = c; grupo.add(rede.obj); colocados.push(c); colisores.push(rede.tecido);
      return c;
    }
    const base = await carregar(id);
    const obj = base.clone(true); obj.name = `Objeto_${id}`;
    const malhas = [];
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.objeto = true; malhas.push(o); } });
    const c = { uid: ++seq, id, obj, malhas };
    obj.userData.colocado = c;
    obj.position.set(d.x ?? 1.4, d.altura ?? 0, d.y ?? 5.3);
    obj.rotation.y = (d.rotacao ?? 0) * RAD;
    obj.scale.fromArray(d.escala ?? [1, 1, 1]);
    grupo.add(obj); colocados.push(c);
    if (item.tipo !== 'parede' && item.tipo !== 'teto' && !item.tapete) colisores.push(...malhas);  // móveis de piso bloqueiam a passagem ao andar
    luz?.aoAdicionar(c, item, d.luz);
    vento?.aoAdicionar(c, item, d.vento);  // split e ventiladores (site/vento.js)
    return c;
  }
  function remover(c) {
    c.rede?.destruir();
    grupo.remove(c.obj); colocados.splice(colocados.indexOf(c), 1); luz?.aoRemover(c); vento?.aoRemover(c);
    for (const m of c.malhas) { const i = colisores.indexOf(m); if (i >= 0) colisores.splice(i, 1); }
    if (sel === c) selecionar(null);
    salvar(); listar();
  }
  const paraDados = (c) => (c.rede ? c.rede.dados() : {
    id: c.id, x: +c.obj.position.x.toFixed(3), y: +c.obj.position.z.toFixed(3), altura: +c.obj.position.y.toFixed(3),
    rotacao: Math.round(((c.obj.rotation.y / RAD) % 360 + 540) % 360 - 180), escala: c.obj.scale.toArray().map((v) => +v.toFixed(3)),
    ...(c.lampada && Object.keys(luz.dados(c)).length ? { luz: luz.dados(c) } : {}),
    ...(c.ventoCfg ? { vento: vento.dados(c) } : {}),
  });
  const arranjo = () => ({ versao: 1, descricao: 'Arranjo dos objetos (site, menu Objetos). x = leste, y = sul, altura; metros e graus.', objetos: colocados.map(paraDados), ...(luz ? { luzes: luz.arranjoExtra() } : {}), ...(pintura ? { pintura: pintura.arranjoExtra() } : {}), ...(vento ? { vento: vento.arranjoExtra() } : {}) });
  // ---- salvamento contínuo: navegador na hora; nuvem 0,8 s depois da última mudança (e ao fechar a página)
  let nuvem = null;  // null = ainda não sei; true = a nuvem responde; false = sem nuvem (offline ou servidor local)
  let pendente = false, tSalvar = null, tRetentar = null, enviando = false, semApi = false;
  let versao = null;  // versão compartilhada aberta pelo link: nada do que se muda nela é salvo  // semApi: servidor sem /api (ex.: python -m http.server)
  // proposta de design aberta no menu Disposição (site/design.js): mexer nela não salva nada na nuvem
  let proposta = null, minha = null;
  const local = (sinc) => { if (versao || proposta) return; try { localStorage.setItem(CHAVE, JSON.stringify({ arranjo: arranjo(), atualizado: new Date().toISOString(), sincronizado: sinc })); } catch { /* modo anônimo */ } };
  const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  function status(txt, cls = '') { const el = $('obj-nuvem'); el.textContent = txt; el.className = `obj-nuvem ${cls}`; }
  function salvar() {
    if (proposta) { status(`Proposta “${proposta.nome}”: o que você mudar aqui fica só nesta tela, sem mexer na sua disposição.`, 'pendente'); return; }
    if (versao) { status(`Versão compartilhada: o que você mudar aqui não é salvo nem altera a decoração principal.`, 'pendente'); return; }
    local(false); pendente = true;
    status('Salvando…', 'pendente');
    if (semApi) { status('Este servidor não tem a nuvem: salvo só neste navegador.', 'erro'); return; }
    clearTimeout(tSalvar); tSalvar = setTimeout(enviar, 800);
  }
  async function enviar(manterViva = false) {
    clearTimeout(tSalvar); clearTimeout(tRetentar);
    if (!pendente || (enviando && !manterViva)) return;
    enviando = true; pendente = false;
    try {
      const r = await fetch(API, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(arranjo()), keepalive: manterViva });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const { atualizado } = await r.json();
      if (!pendente) local(true);
      nuvem = true; status(`✓ Salvo na nuvem às ${hora(atualizado)}`);
    } catch {
      pendente = true; nuvem = false;
      status('Sem conexão com a nuvem: salvo só neste aparelho. Tento de novo sozinho.', 'erro');
      tRetentar = setTimeout(enviar, 15000);
    } finally { enviando = false; if (pendente && nuvem) enviar(); }
  }
  const aoSair = () => { if (pendente) enviar(true); };
  addEventListener('pagehide', aoSair);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') aoSair(); });
  async function aplicar(a, { guardar = true } = {}) {
    [...colocados].forEach((c) => { c.rede?.destruir(); grupo.remove(c.obj); luz?.aoRemover(c); vento?.aoRemover(c); for (const m of c.malhas) { const i = colisores.indexOf(m); if (i >= 0) colisores.splice(i, 1); } });
    colocados.length = 0; selecionar(null);
    // baixa todos os modelos de uma vez (em paralelo) antes de montar a cena
    await Promise.all([...new Set((a?.objetos ?? []).map((d) => d.id))].filter((id) => porId[id] && porId[id].tipo !== 'rede').map((id) => carregar(id).catch(() => null)));
    for (const d of a?.objetos ?? []) if (porId[d.id]) await adicionar(d.id, d);
    luz?.aplicarExtra(a?.luzes);
    pintura?.aplicarExtra(a?.pintura);
    vento?.aplicarExtra(a?.vento);  // aparelhos do apartamento (ventilador do quarto)  // pintura das paredes (site/pintura.js); arranjo sem o campo não mexe nela
    if (guardar) salvar();
    listar();
  }
  async function arranjoPadrao() {
    try { return await fetch('objetos/layout.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)); } catch { return null; }
  }

  // posição inicial de um objeto novo: andando, onde você está olhando (na parede à frente, se houver);
  // na maquete, no centro da vista
  const ray = new THREE.Raycaster();
  function posicaoNova(item) {
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    // parede: 1,5 m; teto: pendurado no teto (a origem é o ponto de fixação); apoiável (micro-ondas, abajur): na altura de uma bancada
    // split: no alto da parede (altura_padrao do catálogo)
    const alt = item.vento?.altura_padrao ?? (item.tipo === 'parede' ? 1.5 : item.tipo === 'teto' ? geo.pe_direito : item.apoiavel ? 0.9 : 0);
    if (getModo() !== 'andar') return { x: orbita.target.x, y: orbita.target.z, altura: alt, rotacao: 0 };
    ray.set(new THREE.Vector3(camera.position.x, 1.0, camera.position.z), fwd); ray.far = 5;
    const h = ray.intersectObjects(colisores.filter((m) => !m.userData.objeto), false).find((x) => x.face);
    const virarPara = (v) => Math.atan2(v.x, v.z) / RAD;
    if (item.tipo === 'piso_solto' || item.tipo === 'teto' || !h) {
      const d = h ? Math.max(0.6, Math.min(1.3, h.distance - 0.5)) : 1.3;
      return { x: camera.position.x + fwd.x * d, y: camera.position.z + fwd.z * d, altura: item.tipo === 'parede' ? 0 : alt, rotacao: virarPara(fwd.clone().negate()) };
    }
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); n.y = 0; n.normalize();
    return { x: h.point.x, y: h.point.z, altura: alt, rotacao: virarPara(n) };
  }
  // encosta a face de trás na parede atrás do objeto, alinhando a rotação com a parede
  function encostar(c) {
    const o = c.obj, frente = new THREE.Vector3(Math.sin(o.rotation.y), 0, Math.cos(o.rotation.y));
    const alt = porId[c.id].tipo === 'parede' ? o.position.y : 0.4;
    ray.set(new THREE.Vector3(o.position.x, alt, o.position.z).addScaledVector(frente, 0.3), frente.clone().negate()); ray.far = 3;
    const h = ray.intersectObjects(colisores.filter((m) => !c.malhas.includes(m)), false).find((x) => x.face);
    if (!h) return false;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); n.y = 0; n.normalize();
    o.rotation.y = Math.atan2(n.x, n.z); o.position.x = h.point.x; o.position.z = h.point.z;
    return true;
  }

  // ------------------------------------------------------------ painel
  const painel = $('painel-objetos'), lista = $('obj-colocados'), ed = $('obj-editor');
  const painelRede = montarPainelRede($('obj-editor-rede'), { salvar: () => salvar(), aviso: (t) => aviso(t) });
  const cat = $('obj-catalogo');
  // catálogo agrupado por categoria (campo "categoria" do catalogo.json); só "Do Gustavo" começa aberto
  const CATEGORIAS = { gustavo: 'Do Gustavo', rede: 'Rede de dormir', eletrodomestico: 'Eletrodomésticos', planta: 'Plantas', luminaria: 'Luminárias', quadro: 'Quadros', movel: 'Móveis', textil: 'Tapetes e cortinas', clima: 'Ar e ventilação' };
  const catDe = (i) => i.categoria ?? (i.tipo === 'rede' ? 'rede' : i.luz || i.id.startsWith('luz_') ? 'luminaria' : 'gustavo');
  const grades = {};
  const grade = (k) => {
    if (!grades[k]) {
      const det = document.createElement('details'); det.className = 'obj-grupo'; det.open = k === 'gustavo';
      const n = catalogo.itens.filter((i) => catDe(i) === k).length;
      det.innerHTML = `<summary>${CATEGORIAS[k] ?? k} <small>(${n})</small></summary><div class="obj-grade"></div>`;
      cat.appendChild(det); grades[k] = det.lastElementChild;
    }
    return grades[k];
  };
  for (const it of catalogo.itens) {
    const b = document.createElement('button'); b.className = 'obj-cat'; b.title = `Adicionar: ${it.nome} (${fmt(it.largura)} × ${fmt(it.profundidade)} × ${fmt(it.altura)} m)`;
    b.innerHTML = `${it.miniatura ? `<img src="objetos/${it.miniatura}" alt="">` : it.icone ? `<b class="obj-icone">${it.icone}</b>` : ''}<span>${it.nome.replace(/ \(par\)$/, '')}</span>`;
    b.onclick = async () => { b.disabled = true; await colocarNovo(it.id); b.disabled = false; };
    grade(catDe(it)).appendChild(b);
  }
  async function colocarNovo(id) {
    const c = await adicionar(id, porId[id].tipo === 'rede' ? {} : posicaoNova(porId[id]));
    if (!c.rede) fis.soltarNovo(c);
    selecionar(c); salvar(); listar(); return c;
  }
  function listar() {
    lista.innerHTML = '';
    if (!colocados.length) { lista.innerHTML = '<p class="vazio">Nenhum objeto na casa. Escolha um acima para adicionar.</p>'; return; }
    for (const c of colocados) {
      const b = document.createElement('button'); b.textContent = porId[c.id].nome;
      b.classList.toggle('ativo', c === sel); b.onclick = () => selecionar(c); lista.appendChild(b);
    }
  }

  // campos do editor: [chave, rótulo, min, max, passo]
  const [ex0, ey0, ex1, ey1] = geo.externo;
  const CAMPOS = [
    ['x', 'Posição leste (x)', ex0, ex1, 0.01], ['y', 'Posição sul (y)', ey0, ey1, 0.01], ['altura', 'Altura do chão', 0, 2.6, 0.01],
    ['rotacao', 'Rotação (°)', -180, 180, 1],
  ];
  const ent = {};
  for (const [k, rot, mn, mx, p] of CAMPOS) {
    const l = document.createElement('label'); l.className = 'obj-campo';
    l.innerHTML = `<span>${rot}</span><input type="range" min="${mn}" max="${mx}" step="${p}"><input type="number" min="${mn}" max="${mx}" step="${p}">`;
    const [r, n] = l.querySelectorAll('input'); ent[k] = [r, n];
    const mudar = (v) => { definir(k, Number(v)); };
    r.oninput = () => mudar(r.value); n.onchange = () => mudar(n.value);
    $('obj-campos').appendChild(l);
  }
  // tamanho: % do original (régua e botões) e cada medida em cm, com − e + (segure para repetir)
  const DIMS = [['largura', 0], ['altura', 1], ['profundidade', 2]];
  function repetir(b, fn) {  // clique = 1 passo; segurar = vários
    let t1, t2;
    const parar = () => { clearTimeout(t1); clearInterval(t2); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); document.activeElement?.blur?.(); fn(); t1 = setTimeout(() => { t2 = setInterval(fn, 70); }, 380); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, parar));
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
  }
  for (const [k] of DIMS) {
    const l = document.createElement('div'); l.className = 'obj-dim';
    l.innerHTML = `<span>${k[0].toUpperCase() + k.slice(1)}</span><button class="obj-mais" title="−1 cm">−</button><input type="number" min="1" max="500" step="1" aria-label="${k} em cm"><button class="obj-mais" title="+1 cm">+</button><small>cm</small>`;
    const [menos, mais] = l.querySelectorAll('button'), n = l.querySelector('input');
    ent[`d_${k}`] = n;
    n.oninput = () => { const v = Number(n.value); if (v >= 1) mudarDim(k, v / 100); };
    n.onchange = () => atualizar();
    const passo = (d) => () => sel && mudarDim(k, Math.max(0.01, medida(k) + d / 100));
    repetir(menos, passo(-1)); repetir(mais, passo(1));
    $('obj-dims').appendChild(l);
  }
  const medida = (k) => porId[sel.id][k] * sel.obj.scale.getComponent(DIMS.find((d) => d[0] === k)[1]);
  function escalarPara(pct) {  // pct do original, mantendo as proporções atuais entre as medidas
    if (!sel || !(pct > 0)) return;
    pct = Math.max(10, Math.min(300, pct));
    sel.obj.scale.multiplyScalar(pct / 100 / sel.obj.scale.x);
    fis.acomodar(sel, 'tamanho');
    atualizar(); salvar();
  }
  const pctAtual = () => (sel ? sel.obj.scale.x * 100 : 100);
  $('obj-pct').oninput = (e) => escalarPara(Number(e.target.value));
  $('obj-pct-n').oninput = (e) => { const v = Number(e.target.value); if (v >= 10) escalarPara(v); };
  $('obj-pct-n').onchange = () => atualizar();
  repetir($('obj-menor'), () => escalarPara(Math.round(pctAtual()) - 5));
  repetir($('obj-maior'), () => escalarPara(Math.round(pctAtual()) + 5));
  function definir(k, v) {
    if (!sel || !Number.isFinite(v)) return;
    const o = sel.obj;
    if (k === 'x') o.position.x = v; else if (k === 'y') o.position.z = v; else if (k === 'altura') o.position.y = v;
    else if (k === 'rotacao') o.rotation.y = v * RAD;
    fis.acomodar(sel, k);
    atualizar(); salvar();
  }
  function mudarDim(k, v) {
    if (!sel || !(v > 0)) return;
    const it = porId[sel.id], i = DIMS.find((d) => d[0] === k)[1], s = sel.obj.scale.toArray();
    const novo = Math.max(0.05, Math.min(5, v / it[k]));
    if ($('obj-proporcao').checked) { const f = novo / s[i]; sel.obj.scale.multiplyScalar(f); } else { s[i] = novo; sel.obj.scale.fromArray(s); }
    fis.acomodar(sel, 'tamanho');
    atualizar(); salvar();
  }
  function atualizar() {  // painel e caixa de seleção refletem o objeto selecionado
    ed.classList.toggle('oculto', !sel);
    const aberto = !painel.classList.contains('oculto');
    for (const c of colocados) c.rede?.alcas(c === sel && aberto);  // rede: bolinhas nos ganchos em vez da caixa
    $('obj-generico').classList.toggle('oculto', !!sel?.rede); $('obj-duplicar').classList.toggle('oculto', !!sel?.rede);
    if (painelRede.rede !== (sel?.rede ?? null)) painelRede.mostrar(sel?.rede ?? null);
    caixa.visible = !!sel && aberto && !sel.rede;
    if (!sel) { fis.mostrar(null, false); return; }
    if (sel.rede) { fis.mostrar(null, false); $('obj-nome').textContent = porId[sel.id].nome; painelRede.atualizar(); return; }
    const d = paraDados(sel), it = porId[sel.id];
    $('obj-nome').textContent = it.nome;
    for (const [k] of CAMPOS) {
      const v = d[k]; const [r, n] = ent[k];
      r.value = v; if (document.activeElement !== n) n.value = k === 'rotacao' ? v : v.toFixed(2);
    }
    $('obj-frente').textContent = `Frente virada para: ${FRENTE(d.rotacao)}`;
    DIMS.forEach(([k, i]) => { if (document.activeElement !== ent[`d_${k}`]) ent[`d_${k}`].value = Math.round(it[k] * d.escala[i] * 100); });
    const pct = Math.round(d.escala[0] * 100);
    $('obj-pct').value = pct; if (document.activeElement !== $('obj-pct-n')) $('obj-pct-n').value = pct;
    const prop = d.escala.every((v) => Math.abs(v - d.escala[0]) < 1e-3);
    $('obj-escala').textContent = prop ? `Original: ${Math.round(it.largura * 100)} × ${Math.round(it.altura * 100)} × ${Math.round(it.profundidade * 100)} cm (L × A × P)`
      : `Fora da proporção original (${d.escala.map((v) => Math.round(v * 100)).join(' / ')}%)`;
    caixa.box.setFromObject(sel.obj);
    const pen = fis.mostrar(sel, caixa.visible);
    $('obj-fisica-txt').textContent = !fis.ativa ? '' : pen > 0.01 ? `Está ${Math.round(pen * 100)} cm dentro de algo (caixa vermelha). Arraste ou use Encostar.` : '';
  }
  function selecionar(c) {
    sel = c; atualizar();
    lista.querySelectorAll('button').forEach((b, i) => b.classList.toggle('ativo', colocados[i] === c));
  }
  $('obj-girar-esq').onclick = () => sel && definir('rotacao', paraDados(sel).rotacao + 90);
  $('obj-girar-dir').onclick = () => sel && definir('rotacao', paraDados(sel).rotacao - 90);
  const encostarLado = (lado) => {
    if (!sel) return;
    const ok = fis.ativa ? fis.encostar(sel, lado) : (lado === 'tras' && encostar(sel));
    if (!ok) aviso(fis.ativa ? 'Nada para encostar nessa direção (até 3,5 m), ou o objeto está preso dentro de algo.' : 'Nenhuma parede atrás do objeto (até 3 m).');
    atualizar(); salvar();
  };
  $('obj-encostar').onclick = () => encostarLado('tras');
  $('obj-encostar-esq').onclick = () => encostarLado('esq');
  $('obj-encostar-dir').onclick = () => encostarLado('dir');
  $('obj-fisica').checked = fis.ativa;
  $('obj-fisica').onchange = (e) => { fis.ativa = e.target.checked; atualizar(); };
  $('obj-ajeitar').onclick = () => { const n = fis.ajeitarTodos(); aviso(n ? `${n} objeto(s) ajeitado(s).` : 'Tudo já estava no lugar.'); if (n) salvar(); atualizar(); };
  $('obj-original').onclick = () => { if (sel) { sel.obj.scale.set(1, 1, 1); atualizar(); salvar(); } };
  $('obj-duplicar').onclick = async () => {
    if (!sel) return; const d = paraDados(sel); d.x += 0.3; d.y += 0.3;
    selecionar(await adicionar(sel.id, d)); salvar(); listar();
  };
  $('obj-remover').onclick = () => sel && remover(sel);
  $('obj-baixar').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(arranjo(), null, 2)], { type: 'application/json' }));
    a.download = 'layout.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('obj-abrir').onclick = () => $('obj-arquivo').click();
  $('obj-arquivo').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { await aplicar(JSON.parse(await f.text())); aviso(`Arranjo "${f.name}" carregado.`); } catch { aviso('Arquivo inválido.'); }
    e.target.value = '';
  };
  // ---- compartilhar versão: congela o arranjo atual num link próprio (?v=<id>), que não muda depois
  const linkDe = (id) => `${location.origin}${location.pathname}?v=${id}`;
  const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch { const i = $('obj-link'); i.select(); try { return document.execCommand('copy'); } catch { return false; } }
  }
  $('obj-compartilhar').onclick = async () => {
    const b = $('obj-compartilhar'); b.disabled = true;
    try {
      const r = await fetch(API_V, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: $('obj-versao-nome').value, arranjo: arranjo() }) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const { id } = await r.json(), link = linkDe(id);
      $('obj-link').value = link; $('obj-link-caixa').classList.remove('oculto'); $('obj-versao-nome').value = '';
      aviso((await copiar(link)) ? 'Link copiado! É só colar na conversa.' : 'Link criado. Copie o endereço abaixo.');
      listarVersoes();
    } catch { aviso('Não deu para criar o link (sem conexão com a nuvem?).'); }
    b.disabled = false;
  };
  $('obj-copiar').onclick = async () => aviso((await copiar($('obj-link').value)) ? 'Link copiado!' : 'Selecione o endereço e copie.');
  if (navigator.share) $('obj-enviar').classList.remove('oculto');
  $('obj-enviar').onclick = () => navigator.share({ title: 'Home Sweet Home', text: 'Olha a decoração do apartamento:', url: $('obj-link').value }).catch(() => {});
  async function listarVersoes() {
    const ul = $('obj-versoes');
    try {
      const vs = await fetch(API_V, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : []));
      ul.innerHTML = '';
      $('obj-versoes-caixa').classList.toggle('oculto', !vs.length);
      for (const v of vs.slice(0, 15)) {
        const li = document.createElement('li'), a = document.createElement('a');
        a.href = linkDe(v.id); a.textContent = v.nome || `Versão ${v.id}`; a.target = '_blank'; a.rel = 'noopener';
        li.append(a, ` · ${quando(v.criada)} · ${v.objetos} obj.`); ul.appendChild(li);
      }
    } catch { /* sem nuvem */ }
  }
  $('obj-usar-versao').onclick = async () => {
    if (!versao) return;
    const v = versao; versao = null;
    salvar(); history.replaceState(null, '', location.pathname); $('faixa-versao').classList.add('oculto'); $('obj-versao-acoes').classList.add('oculto');
    aviso(`"${v.nome || `Versão ${v.id}`}" agora é a decoração principal (a anterior fica no histórico).`);
  };
  $('obj-padrao').onclick = async () => { await aplicar(await arranjoPadrao()); aviso('Voltou ao arranjo do projeto.'); };
  $('obj-fechar').onclick = () => alternarPainel(false);
  let tAviso;
  function aviso(t) { const el = $('obj-aviso'); el.textContent = t; el.classList.remove('oculto'); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.add('oculto'), 3500); }
  function alternarPainel(v = painel.classList.contains('oculto')) {
    painel.classList.toggle('oculto', !v); $('bt-objetos').classList.toggle('ativo', v);
    if (v) { $('ajuda').classList.add('oculto'); $('painel-luz')?.classList.add('oculto'); $('bt-luz')?.classList.remove('ativo'); $('medidor')?.classList.add('oculto'); }
    if (v && document.pointerLockElement) document.exitPointerLock();
    atualizar();
  }
  $('bt-objetos').onclick = () => alternarPainel();

  // ------------------------------------------------------------ clicar e arrastar na cena (com o menu aberto)
  // Clique num objeto seleciona; arrastar move no plano horizontal (a altura não muda).
  const ndc = (e) => new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  let arraste = null;
  addEventListener('pointerdown', (e) => {
    if (e.target !== canvas || painel.classList.contains('oculto') || document.pointerLockElement) return;
    if (painelRede.escolhendo && painelRede.clique(ndc(e))) { e.preventDefault(); e.stopPropagation(); return; }  // rede: escolhendo os ganchos
    ray.setFromCamera(ndc(e), camera); ray.far = 60;
    const visivel = (x) => { for (let p = x; p; p = p.parent) if (!p.visible) return false; return true; };
    const h = ray.intersectObjects(grupo.children, true).find((x) => visivel(x.object)); if (!h) return;
    let o = h.object; while (o && !o.userData.colocado) o = o.parent;
    if (!o) return;
    e.preventDefault(); e.stopPropagation();  // não gira a câmera nem mexe em porta
    selecionar(o.userData.colocado);
    if (sel.rede) {  // rede: arrastar uma bolinha leva o gancho pela parede; o tecido só seleciona
      const k = h.object.userData.gancho;
      if (k !== undefined) arraste = { id: e.pointerId, gancho: k, moveu: false };
      return;
    }
    arraste = { id: e.pointerId, plano: new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.point.y), desl: o.position.clone().sub(h.point), moveu: false };
    arraste.f = fis.inicio(o.userData.colocado, h, arraste.plano);
  }, true);
  addEventListener('touchstart', (e) => { if (arraste) e.stopPropagation(); }, true);
  addEventListener('touchmove', (e) => { if (arraste) e.stopPropagation(); }, true);
  addEventListener('pointermove', (e) => {
    if (!arraste || e.pointerId !== arraste.id || !sel) return;
    e.stopPropagation();
    if (arraste.gancho !== undefined) {
      const s = superficieNaTela(ndc(e));
      if (s && s.normal.y < 0.6) { sel.rede.moverGancho(arraste.gancho, s.ponto.addScaledVector(s.normal, 0.03), s.normal); arraste.moveu = true; }
      return;
    }
    ray.setFromCamera(ndc(e), camera);
    // com a física: desliza nas paredes, não atravessa nada e encosta sozinho (Alt solta); quadros andam pela parede
    if (fis.ativa) { if (fis.arrastar(sel, ray, arraste.f, e.altKey)) { arraste.moveu = true; atualizar(); } return; }
    const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(arraste.plano, p)) return;
    const lim = (v, a, b) => Math.max(a, Math.min(b, v));  // não deixa o objeto sair do apartamento
    sel.obj.position.x = lim(p.x + arraste.desl.x, ex0, ex1); sel.obj.position.z = lim(p.z + arraste.desl.z, ey0, ey1); arraste.moveu = true; atualizar();
  }, true);
  addEventListener('pointerup', (e) => {
    if (!arraste || e.pointerId !== arraste.id) return;
    if (arraste.moveu) { salvar(); if (sel?.rede) painelRede.atualizar(); }
    arraste = null; e.stopPropagation();
  }, true);
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.code === 'KeyO') alternarPainel();
    if (painel.classList.contains('oculto') || !sel) return;
    if (e.code === 'Delete' || e.code === 'Backspace') remover(sel);
    if (sel.rede && e.code !== 'Delete' && e.code !== 'Backspace') return;
    if (e.code === 'KeyR') definir('rotacao', paraDados(sel).rotacao + (e.shiftKey ? -90 : 90));
    if (e.code === 'KeyG') encostarLado('tras');
    if (e.code === 'Equal' || e.code === 'NumpadAdd') escalarPara(Math.round(pctAtual()) + 5);
    if (e.code === 'Minus' || e.code === 'NumpadSubtract') escalarPara(Math.round(pctAtual()) - 5);
  });
  // Shift + rodinha do mouse sobre a cena: muda o tamanho do objeto selecionado (2% por passo)
  canvas.addEventListener('wheel', (e) => {
    if (!e.shiftKey || !sel || sel.rede || painel.classList.contains('oculto')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = (e.deltaY || e.deltaX) > 0 ? -2 : 2;
    escalarPara(Math.round(pctAtual()) + d);
  }, { passive: false, capture: true });

  // ------------------------------------------------------------ início: o que estava salvo no navegador, senão o arranjo do projeto
  // a nuvem é a fonte principal; o navegador guarda o que ainda não chegou lá (ex.: mudança feita sem internet)
  if (VERSAO_URL) {  // link de versão compartilhada: mostra exatamente aquela decoração, sem salvar nada
    try {
      const r = await fetch(`${API_V}/${encodeURIComponent(VERSAO_URL)}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const v = await r.json();
      versao = v; nuvem = true;
      await aplicar(v.arranjo, { guardar: false });
      const nome = v.nome ? `“${v.nome}”` : `versão ${v.id}`;
      $('faixa-versao-txt').textContent = `Você está vendo a ${nome}, de ${quando(v.criada)}. Pode andar e mexer à vontade: nada é salvo.`;
      $('faixa-versao').classList.remove('oculto'); $('obj-versao-acoes').classList.remove('oculto');
      status(`Versão compartilhada: o que você mudar aqui não é salvo nem altera a decoração principal.`, 'pendente');
      listarVersoes();
      return api();
    } catch {
      versao = null; history.replaceState(null, '', location.pathname);
      aviso('Esse link de versão não existe mais. Abrindo a decoração principal.');
    }
  }
  let loc = null;
  try {
    loc = JSON.parse(localStorage.getItem(CHAVE));
    const v1 = !loc && JSON.parse(localStorage.getItem(CHAVE_V1));  // versão anterior do site: só no navegador
    if (v1) loc = { arranjo: v1, atualizado: null, sincronizado: false };
  } catch { /* ignora */ }
  let remoto = null;
  try {
    const r = await fetch(API, { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) { remoto = await r.json(); nuvem = true; } else { nuvem = false; semApi = r.status === 404 || r.ok; }
  } catch { nuvem = false; }
  const localNaoEnviado = loc && !loc.sincronizado && loc.arranjo?.objetos;
  const localMaisNovo = localNaoEnviado && (!remoto?.atualizado || !loc.atualizado || loc.atualizado > remoto.atualizado);
  if (nuvem && remoto?.arranjo && !localMaisNovo) {
    await aplicar(remoto.arranjo, { guardar: false }); local(true);
    status(`✓ Salvo na nuvem (última mudança: ${new Date(remoto.atualizado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })})`);
  } else if (localNaoEnviado) {
    await aplicar(loc.arranjo, { guardar: false });
    pendente = true; if (nuvem) enviar(); else if (!semApi) status('Sem conexão com a nuvem: salvo só neste aparelho.', 'erro');
  } else {
    await aplicar(loc?.arranjo ?? await arranjoPadrao(), { guardar: false });
    status(nuvem ? '✓ Nuvem pronta: as mudanças serão salvas sozinhas.' : 'Sem conexão com a nuvem: salvo só neste aparelho.', nuvem ? '' : 'erro');
  }
  if (semApi) status('Este servidor não tem a nuvem: salvo só neste navegador.', 'erro');
  else if (nuvem === false) tRetentar = setTimeout(() => { pendente = pendente || !!localNaoEnviado; enviar(); }, 15000);
  listarVersoes();
  return api();
  // menu Disposição: troca entre a disposição do Gustavo (a salva na nuvem) e as propostas de design.
  // p = { id, nome, arranjo } ou null para voltar à sua. As mudanças feitas numa proposta ficam guardadas nela
  // (p.editado) enquanto a página estiver aberta, para dar para ir e voltar comparando.
  async function mostrarDisposicao(p) {
    if (p === proposta) return;
    if (proposta) proposta.editado = arranjo();
    else { if (pendente) await enviar(); minha = arranjo(); }
    proposta = p ?? null;
    await aplicar(p ? (p.editado ?? p.arranjo) : minha, { guardar: false });
    if (p) salvar();
    else status(versao ? 'Versão compartilhada: o que você mudar aqui não é salvo nem altera a decoração principal.' : nuvem ? '✓ Sua disposição (salva na nuvem).' : 'Sua disposição.', versao ? 'pendente' : '');
  }
  // a proposta aberta vira a disposição do Gustavo; a anterior fica guardada como versão (link) para voltar quando quiser
  async function adotarProposta() {
    if (!proposta) return null;
    let link = null;
    try {
      const r = await fetch(API_V, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: `Minha disposição antes de “${proposta.nome}”`, arranjo: minha }) });
      if (r.ok) { link = linkDe((await r.json()).id); listarVersoes(); }
    } catch { /* sem nuvem: segue, o navegador e o histórico da nuvem ainda guardam */ }
    proposta.editado = null; proposta = null; minha = null;
    if (versao) { versao = null; history.replaceState(null, '', location.pathname); $('faixa-versao').classList.add('oculto'); $('obj-versao-acoes').classList.add('oculto'); }
    salvar();
    return { link };
  }
  function api() { return { mostrarDisposicao, adotarProposta, get proposta() { return proposta; }, colocados, fisica: fis, adicionar, remover, salvar, colocarNovo, catalogo: porId, selecionar, aplicar, arranjo, alternarPainel, escalarPara, enviar, get selecionado() { return sel; }, get pendente() { return pendente; }, get versao() { return versao; } }; }
}
