// Menu "Objetos": coloca no apartamento os objetos do Gustavo (site/objetos/, vindos de scripts/publicar_objetos.py)
// e deixa mudar posição, rotação e tamanho de cada um. O arranjo fica salvo no navegador (localStorage) e pode
// ser baixado em JSON. O arranjo "oficial" do projeto fica em site/objetos/layout.json (carregado na 1ª visita).
//
// Coordenadas do arranjo (as mesmas da planta): x = leste, y = sul (z do three.js), altura = y do three.js, em metros.
// rotacao (graus): 0 = frente do objeto virada para o sul (entrada); 90 = leste; 180 = norte (varanda); -90 = oeste.
// escala: [largura, altura, profundidade], 1 = tamanho do catálogo.
import * as THREE from 'three';

const CHAVE = 'hsh.arranjo.v1', RAD = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const fmt = (v, n = 2) => v.toFixed(n).replace('.', ',');
const FRENTE = (g) => {  // para onde a frente aponta, em palavras
  const a = ((Math.round(g) % 360) + 540) % 360 - 180;
  const nomes = [[0, 'entrada (sul)'], [90, 'leste'], [180, 'varanda (norte)'], [-180, 'varanda (norte)'], [-90, 'oeste']];
  let melhor = nomes[0]; for (const n of nomes) if (Math.abs(a - n[0]) < Math.abs(a - melhor[0])) melhor = n;
  return Math.abs(a - melhor[0]) <= 22 ? melhor[1] : `${Math.round(a)}°`;
};

export async function iniciarObjetos({ scene, camera, canvas, colisores, orbita, geo, getModo, loader }) {
  const catalogo = await fetch('objetos/catalogo.json').then((r) => r.json());
  const porId = Object.fromEntries(catalogo.itens.map((i) => [i.id, i]));
  const modelos = new Map();  // id -> Promise<Object3D> (cada .glb é baixado só uma vez)
  const carregar = (id) => {
    if (!modelos.has(id)) modelos.set(id, loader.loadAsync(`objetos/${porId[id].arquivo}`).then((g) => g.scene));
    return modelos.get(id);
  };

  const grupo = new THREE.Group(); grupo.name = 'Objetos_Gustavo'; scene.add(grupo);
  const colocados = [];  // { uid, id, obj (Object3D), malhas[] }
  let sel = null, seq = 0;
  const caixa = new THREE.Box3Helper(new THREE.Box3(), 0xe67e22); caixa.visible = false; scene.add(caixa);

  // ------------------------------------------------------------ colocar / tirar
  async function adicionar(id, d = {}) {
    const item = porId[id]; if (!item) return null;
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
    if (item.tipo !== 'parede') colisores.push(...malhas);  // móveis de piso bloqueiam a passagem ao andar
    return c;
  }
  function remover(c) {
    grupo.remove(c.obj); colocados.splice(colocados.indexOf(c), 1);
    for (const m of c.malhas) { const i = colisores.indexOf(m); if (i >= 0) colisores.splice(i, 1); }
    if (sel === c) selecionar(null);
    salvar(); listar();
  }
  const paraDados = (c) => ({
    id: c.id, x: +c.obj.position.x.toFixed(3), y: +c.obj.position.z.toFixed(3), altura: +c.obj.position.y.toFixed(3),
    rotacao: Math.round(((c.obj.rotation.y / RAD) % 360 + 540) % 360 - 180), escala: c.obj.scale.toArray().map((v) => +v.toFixed(3)),
  });
  const arranjo = () => ({ versao: 1, descricao: 'Arranjo dos objetos (site, menu Objetos). x = leste, y = sul, altura; metros e graus.', objetos: colocados.map(paraDados) });
  function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(arranjo())); } catch { /* modo anônimo */ } }
  async function aplicar(a) {
    [...colocados].forEach((c) => { grupo.remove(c.obj); for (const m of c.malhas) { const i = colisores.indexOf(m); if (i >= 0) colisores.splice(i, 1); } });
    colocados.length = 0; selecionar(null);
    for (const d of a?.objetos ?? []) await adicionar(d.id, d);
    salvar(); listar();
  }
  async function arranjoPadrao() {
    try { return await fetch('objetos/layout.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)); } catch { return null; }
  }

  // posição inicial de um objeto novo: andando, onde você está olhando (na parede à frente, se houver);
  // na maquete, no centro da vista
  const ray = new THREE.Raycaster();
  function posicaoNova(item) {
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const alt = item.tipo === 'parede' ? 1.5 : 0;
    if (getModo() !== 'andar') return { x: orbita.target.x, y: orbita.target.z, altura: alt, rotacao: 0 };
    ray.set(new THREE.Vector3(camera.position.x, 1.0, camera.position.z), fwd); ray.far = 5;
    const h = ray.intersectObjects(colisores.filter((m) => !m.userData.objeto), false).find((x) => x.face);
    const virarPara = (v) => Math.atan2(v.x, v.z) / RAD;
    if (item.tipo === 'piso_solto' || !h) {
      const d = h ? Math.max(0.6, Math.min(1.3, h.distance - 0.5)) : 1.3;
      return { x: camera.position.x + fwd.x * d, y: camera.position.z + fwd.z * d, altura: 0, rotacao: virarPara(fwd.clone().negate()) };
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
  const cat = $('obj-catalogo');
  for (const it of catalogo.itens) {
    const b = document.createElement('button'); b.className = 'obj-cat'; b.title = `Adicionar: ${it.nome} (${fmt(it.largura)} × ${fmt(it.profundidade)} × ${fmt(it.altura)} m)`;
    b.innerHTML = `${it.miniatura ? `<img src="objetos/${it.miniatura}" alt="">` : ''}<span>${it.nome.replace(/ \(par\)$/, '')}</span>`;
    b.onclick = async () => {
      b.disabled = true;
      const c = await adicionar(it.id, posicaoNova(it));
      b.disabled = false; selecionar(c); salvar(); listar();
    };
    cat.appendChild(b);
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
  const DIMS = [['largura', 0], ['altura', 1], ['profundidade', 2]];
  for (const [k] of DIMS) {
    const l = document.createElement('label'); l.className = 'obj-dim';
    l.innerHTML = `<span>${k[0].toUpperCase() + k.slice(1)}</span><input type="number" min="0.02" max="5" step="0.01"><small>m</small>`;
    ent[`d_${k}`] = l.querySelector('input'); ent[`d_${k}`].onchange = (e) => mudarDim(k, Number(e.target.value));
    $('obj-dims').appendChild(l);
  }
  function definir(k, v) {
    if (!sel || !Number.isFinite(v)) return;
    const o = sel.obj;
    if (k === 'x') o.position.x = v; else if (k === 'y') o.position.z = v; else if (k === 'altura') o.position.y = v;
    else if (k === 'rotacao') o.rotation.y = v * RAD;
    atualizar(); salvar();
  }
  function mudarDim(k, v) {
    if (!sel || !(v > 0)) return;
    const it = porId[sel.id], i = DIMS.find((d) => d[0] === k)[1], s = sel.obj.scale.toArray();
    const novo = v / it[k];
    if ($('obj-proporcao').checked) { const f = novo / s[i]; sel.obj.scale.multiplyScalar(f); } else { s[i] = novo; sel.obj.scale.fromArray(s); }
    atualizar(); salvar();
  }
  function atualizar() {  // painel e caixa de seleção refletem o objeto selecionado
    ed.classList.toggle('oculto', !sel);
    caixa.visible = !!sel && !painel.classList.contains('oculto');
    if (!sel) return;
    const d = paraDados(sel), it = porId[sel.id];
    $('obj-nome').textContent = it.nome;
    for (const [k] of CAMPOS) {
      const v = d[k]; const [r, n] = ent[k];
      r.value = v; if (document.activeElement !== n) n.value = k === 'rotacao' ? v : v.toFixed(2);
    }
    $('obj-frente').textContent = `Frente virada para: ${FRENTE(d.rotacao)}`;
    DIMS.forEach(([k, i]) => { if (document.activeElement !== ent[`d_${k}`]) ent[`d_${k}`].value = (it[k] * d.escala[i]).toFixed(2); });
    const pct = d.escala.every((v) => Math.abs(v - d.escala[0]) < 1e-3) ? `${Math.round(d.escala[0] * 100)}%` : 'fora de proporção';
    $('obj-escala').textContent = `Tamanho: ${pct} do original`;
    caixa.box.setFromObject(sel.obj);
  }
  function selecionar(c) {
    sel = c; atualizar();
    lista.querySelectorAll('button').forEach((b, i) => b.classList.toggle('ativo', colocados[i] === c));
  }
  $('obj-girar-esq').onclick = () => sel && definir('rotacao', paraDados(sel).rotacao + 90);
  $('obj-girar-dir').onclick = () => sel && definir('rotacao', paraDados(sel).rotacao - 90);
  $('obj-encostar').onclick = () => { if (sel) { if (!encostar(sel)) aviso('Nenhuma parede atrás do objeto (até 3 m).'); atualizar(); salvar(); } };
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
  $('obj-padrao').onclick = async () => { await aplicar(await arranjoPadrao()); aviso('Voltou ao arranjo do projeto.'); };
  $('obj-fechar').onclick = () => alternarPainel(false);
  let tAviso;
  function aviso(t) { const el = $('obj-aviso'); el.textContent = t; el.classList.remove('oculto'); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.add('oculto'), 3500); }
  function alternarPainel(v = painel.classList.contains('oculto')) {
    painel.classList.toggle('oculto', !v); $('bt-objetos').classList.toggle('ativo', v);
    if (v) $('ajuda').classList.add('oculto');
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
    ray.setFromCamera(ndc(e), camera); ray.far = 60;
    const h = ray.intersectObjects(grupo.children, true)[0]; if (!h) return;
    let o = h.object; while (o && !o.userData.colocado) o = o.parent;
    if (!o) return;
    e.preventDefault(); e.stopPropagation();  // não gira a câmera nem mexe em porta
    selecionar(o.userData.colocado);
    arraste = { id: e.pointerId, plano: new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.point.y), desl: o.position.clone().sub(h.point), moveu: false };
  }, true);
  addEventListener('touchstart', (e) => { if (arraste) e.stopPropagation(); }, true);
  addEventListener('touchmove', (e) => { if (arraste) e.stopPropagation(); }, true);
  addEventListener('pointermove', (e) => {
    if (!arraste || e.pointerId !== arraste.id || !sel) return;
    e.stopPropagation();
    ray.setFromCamera(ndc(e), camera);
    const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(arraste.plano, p)) return;
    const lim = (v, a, b) => Math.max(a, Math.min(b, v));  // não deixa o objeto sair do apartamento
    sel.obj.position.x = lim(p.x + arraste.desl.x, ex0, ex1); sel.obj.position.z = lim(p.z + arraste.desl.z, ey0, ey1); arraste.moveu = true; atualizar();
  }, true);
  addEventListener('pointerup', (e) => {
    if (!arraste || e.pointerId !== arraste.id) return;
    if (arraste.moveu) salvar();
    arraste = null; e.stopPropagation();
  }, true);
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.code === 'KeyO') alternarPainel();
    if (painel.classList.contains('oculto') || !sel) return;
    if (e.code === 'Delete' || e.code === 'Backspace') remover(sel);
    if (e.code === 'KeyR') definir('rotacao', paraDados(sel).rotacao + (e.shiftKey ? -90 : 90));
  });

  // ------------------------------------------------------------ início: o que estava salvo no navegador, senão o arranjo do projeto
  let inicial = null;
  try { inicial = JSON.parse(localStorage.getItem(CHAVE)); } catch { /* ignora */ }
  await aplicar(inicial ?? await arranjoPadrao());
  return { colocados, adicionar, remover, selecionar, aplicar, arranjo, alternarPainel, get selecionado() { return sel; } };
}
