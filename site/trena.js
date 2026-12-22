// Trena: clicar em dois pontos da cena e ver a distância entre eles, para saber se um móvel cabe.
//  - o ponto cai na superfície que está embaixo do mouse (parede, piso, móvel, objeto do menu Objetos);
//  - ímã: perto de uma quina ou de uma borda reta (canto de parede, borda de bancada), o ponto gruda nela
//    (Alt solta o ímã);
//  - Shift: mede só reto, na direção mais próxima (comprimento, largura ou altura);
//  - "1 clique": mede a distância livre do ponto clicado até o que estiver em frente (de parede a parede,
//    do piso ao teto, da cama até a parede...);
//  - andando, arrastar continua olhando: só o clique sem arrastar marca o ponto; no modo imersivo (mouse
//    travado) o ponto é o centro da tela.
// Com o painel aberto, o clique é só da trena: não abre porta, não escolhe objeto nem parede. Abrir a trena
// fecha os painéis Objetos, Pintura, Luz e Design, e abrir qualquer um deles fecha a trena.
// Desenho sob demanda (quadro.js): cada mudança na trena pede quadros novos até a cena ser desenhada de fato
// pelo menos uma vez com ela (num computador lento, um quadro pode levar mais que o prazo de pedirQuadro).
// As medidas ficam só nesta visita (não vão para a nuvem). Elas valem o que a planta vale: ver docs/medidas.md.
import * as THREE from 'three';
import { pedirQuadro, animar } from './quadro.js';

const COR = 0xe67e22;
const fmtM = (d) => (d >= 1 ? `${d.toFixed(2).replace('.', ',')} m` : d >= 0.1 ? `${Math.round(d * 100)} cm` : `${(d * 100).toFixed(1).replace('.', ',')} cm`);
const OUTROS = [['painel-objetos', 'bt-objetos'], ['painel-pintura', 'bt-pintura'], ['painel-luz', 'bt-luz'], ['painel-design', 'bt-design']];

export function iniciarTrena({ scene, camera, canvas, ignorar = [], fecharOutros = () => {} }) {
  const $ = (id) => document.getElementById(id);
  const painel = $('painel-trena'), botao = $('bt-trena');
  const ignorados = new Set(ignorar);
  let sujo = false;
  function redesenhar() { sujo = true; animar('trena', true); pedirQuadro(0.3); }
  const depois0 = scene.onAfterRender;
  scene.onAfterRender = function (...a) {
    depois0.apply(this, a);
    if (sujo) { sujo = false; animar('trena', false); }
  };
  let ativa = false;

  // ------------------------------------------------------------ desenho (linhas, pontas e rótulos)
  // por cima de tudo (como as cotas do menu Objetos): a medida aparece mesmo atrás de uma parede
  const grupo = new THREE.Group(); grupo.name = 'Trena'; scene.add(grupo);
  const matLinha = new THREE.LineBasicMaterial({ color: COR, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  const matPrev = new THREE.LineDashedMaterial({ color: COR, dashSize: 0.04, gapSize: 0.025, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9, toneMapped: false });
  const matPonta = new THREE.MeshBasicMaterial({ color: COR, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  const matIma = new THREE.MeshBasicMaterial({ color: 0x1565c0, depthTest: false, depthWrite: false, transparent: true, toneMapped: false });
  const geoPonta = new THREE.SphereGeometry(1, 16, 10);
  // cor de tela, não luz: no quadro HDR do pós-processamento (visual.js) a cena está em lux e a exposição só
  // entra no fim, então a cor vai dividida pela exposição; desenhando direto na tela (qualidade Leve, mapa
  // de lux), vai a cor pura (toneMapped: false)
  const base = new Map();
  [matLinha, matPrev, matPonta, matIma].forEach((m) => base.set(m, m.color.clone()));
  function corDeTela(renderer, _s, _c, _g, mat) {
    const b = base.get(mat); if (!b) return;
    mat.color.copy(b);
    if (renderer.getRenderTarget()) mat.color.multiplyScalar(1 / Math.max(1e-6, renderer.toneMappingExposure));
  }
  const linhas = new THREE.LineSegments(new THREE.BufferGeometry(), matLinha);
  const previa = new THREE.LineSegments(new THREE.BufferGeometry(), matPrev);
  const cursor = new THREE.Mesh(geoPonta, matPonta);
  cursor.userData.foraDaFoto = true;  // a bolinha que segue o mouse não sai na foto (site/foto.js)
  for (const o of [linhas, previa, cursor]) { o.onBeforeRender = corDeTela; o.renderOrder = 1000; o.frustumCulled = false; o.visible = false; grupo.add(o); }
  const pontas = [];  // esferas das pontas das medidas prontas e do 1º ponto

  const rotulos = document.createElement('div'); rotulos.id = 'trena-rotulos'; document.body.appendChild(rotulos);
  const rotuloPrev = document.createElement('span'); rotuloPrev.className = 'previa'; rotuloPrev.style.display = 'none'; rotulos.appendChild(rotuloPrev);

  const medidas = [];  // { a, b, el }
  let primeiro = null;  // 1º ponto da medida em andamento
  let alvo = null;  // ponto embaixo do mouse: { p, n, ima }

  const setSeg = (l, segs) => {
    l.geometry.dispose();
    l.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs.flatMap((s) => [...s[0].toArray(), ...s[1].toArray()])), 3));
    if (l.material.isLineDashedMaterial) l.computeLineDistances();
    l.visible = segs.length > 0;
  };
  // tracinhos nas pontas, perpendiculares à medida (como numa cota de planta)
  function segmentosDe(a, b) {
    const d = b.clone().sub(a); if (d.lengthSq() < 1e-10) return [];
    d.normalize();
    const perp = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0).cross(d) : new THREE.Vector3(0, 1, 0).cross(d);
    perp.normalize().multiplyScalar(0.035);
    return [[a, b], [a.clone().add(perp), a.clone().sub(perp)], [b.clone().add(perp), b.clone().sub(perp)]];
  }
  function tamanhoPonta(p) { return Math.max(0.008, Math.min(0.05, p.distanceTo(camera.position) * 0.006)); }
  function novaPonta(p, mat = matPonta) {
    const m = new THREE.Mesh(geoPonta, mat); m.position.copy(p); m.renderOrder = 1001; m.frustumCulled = false; m.onBeforeRender = corDeTela;
    grupo.add(m); pontas.push(m); return m;
  }
  function textoDe(a, b) {
    const d = b.clone().sub(a), h = Math.hypot(d.x, d.z), v = Math.abs(d.y), L = d.length();
    const partes = h > 0.01 && v > 0.01 ? ` (na horizontal ${fmtM(h)}, na vertical ${fmtM(v)})` : '';
    return { total: fmtM(L), partes, L, h, v };
  }
  function redesenharMedidas() {
    setSeg(linhas, medidas.flatMap((m) => segmentosDe(m.a, m.b)));
    listar(); redesenhar();
  }

  // ------------------------------------------------------------ achar o ponto na cena
  const ray = new THREE.Raycaster();
  const visivel = (x) => { for (let p = x; p; p = p.parent) if (!p.visible || ignorados.has(p) || p === grupo) return false; return true; };
  function acerto(origem, dir, far = 60) {
    if (dir) ray.set(origem, dir); else ray.setFromCamera(origem, camera);
    ray.far = far;
    return ray.intersectObjects(scene.children, true).find((x) => x.object.isMesh && x.face && visivel(x.object) && !x.object.material?.transparent && !x.object.material?.isShaderMaterial) ?? null;
  }
  const VA = new THREE.Vector3(), VB = new THREE.Vector3(), VC = new THREE.Vector3(), VT = new THREE.Vector3();
  // ímã: quina (vértice) do triângulo atingido, ou borda reta alinhada com os eixos (as diagonais da
  // triangulação não contam), dentro de uma tolerância que cresce com a distância
  function ima(h) {
    const pos = h.object.geometry?.attributes?.position; if (!pos || h.object.isSkinnedMesh || h.object.isInstancedMesh) return null;
    const vs = [h.face.a, h.face.b, h.face.c].map((i, k) => [VA, VB, VC][k].fromBufferAttribute(pos, i).applyMatrix4(h.object.matrixWorld).clone());
    const tol = Math.max(0.015, Math.min(0.08, h.distance * 0.012));
    let melhor = null, dMin = tol;
    for (const v of vs) { const d = v.distanceTo(h.point); if (d < dMin) { dMin = d; melhor = { p: v, tipo: 'quina' }; } }
    if (melhor) return melhor;
    const arestas = [[vs[0], vs[1]], [vs[1], vs[2]], [vs[2], vs[0]]];
    const maior = arestas.reduce((m, e, i) => (e[0].distanceToSquared(e[1]) > arestas[m][0].distanceToSquared(arestas[m][1]) ? i : m), 0);
    dMin = tol * 0.7;
    arestas.forEach(([a, b], i) => {
      if (i === maior) return;
      const d = VT.copy(b).sub(a), L = d.length(); if (L < 0.02) return;
      d.divideScalar(L);
      if (Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)) < 0.995) return;  // só borda reta (eixo x, y ou z)
      const t = Math.max(0, Math.min(L, h.point.clone().sub(a).dot(d)));
      const q = a.clone().addScaledVector(d, t), dist = q.distanceTo(h.point);
      if (dist < dMin) { dMin = dist; melhor = { p: q, tipo: 'borda' }; }
    });
    return melhor;
  }
  function pontoEm(ndc, semIma) {
    const h = acerto(ndc); if (!h) return null;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    if (n.dot(ray.ray.direction) > 0) n.negate();  // face vista de trás
    const m = semIma || !$('trena-ima').checked ? null : ima(h);
    return { p: m ? m.p : h.point.clone(), n, ima: m?.tipo ?? null };
  }
  // Shift: só reto, na direção (x, y ou z) em que a medida mais anda
  function reto(a, b) {
    const d = b.clone().sub(a), ax = Math.abs(d.x), ay = Math.abs(d.y), az = Math.abs(d.z);
    const q = a.clone();
    if (ax >= ay && ax >= az) q.x = b.x; else if (ay >= az) q.y = b.y; else q.z = b.z;
    return q;
  }
  // 1 clique: do ponto até o que estiver em frente, na direção da normal da superfície
  function livreAte(s) {
    const h = acerto(s.p.clone().addScaledVector(s.n, 0.002), s.n, 30);
    return h ? h.point.clone() : null;
  }

  // ------------------------------------------------------------ mouse e toque
  let ndc = null, mods = { shift: false, alt: false }, gesto = null, precisa = true;
  const ndcDe = (e) => (document.pointerLockElement === canvas ? new THREE.Vector2(0, 0) : new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
  addEventListener('pointerdown', (e) => {
    if (!ativa || e.target !== canvas) return;
    gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, mov: 0 };
  }, true);
  addEventListener('pointermove', (e) => {
    mods = { shift: e.shiftKey, alt: e.altKey };
    if (!ativa) return;
    if (gesto && e.pointerId === gesto.id) gesto.mov += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    if (e.target === canvas || document.pointerLockElement === canvas) { ndc = ndcDe(e); precisa = true; }
  }, true);
  addEventListener('pointerup', (e) => {
    if (!ativa || !gesto || e.pointerId !== gesto.id) return;
    const lim = e.pointerType === 'touch' ? 10 : 5;
    const curto = Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) < lim && gesto.mov < lim * 3;
    gesto = null;
    if (!curto || e.target !== canvas || e.button > 0) return;
    marcar(ndcDe(e), e.shiftKey, e.altKey);
  }, true);
  addEventListener('pointercancel', () => { gesto = null; }, true);

  function marcar(n, shift, alt) {
    const s = pontoEm(n, alt);
    if (!s) { aviso('Aqui não tem superfície. Clique numa parede, no piso, num móvel ou no teto.'); return; }
    if ($('trena-livre').checked) {
      const q = livreAte(s);
      if (!q) { aviso('Nada em frente a este ponto (até 30 m).'); return; }
      adicionar(s.p, q); return;
    }
    if (!primeiro) {
      primeiro = { p: s.p, ponta: novaPonta(s.p) };
      status(); precisa = true; redesenhar(); return;
    }
    const b = shift ? reto(primeiro.p, s.p) : s.p;
    if (b.distanceTo(primeiro.p) < 0.002) { aviso('Os dois pontos estão no mesmo lugar. Clique em outro ponto.'); return; }
    const a = primeiro.p; removerPonta(primeiro.ponta); primeiro = null;
    adicionar(a, b);
  }
  function removerPonta(m) { grupo.remove(m); pontas.splice(pontas.indexOf(m), 1); }
  function adicionar(a, b) {
    const el = document.createElement('span'); rotulos.appendChild(el);
    const t = textoDe(a, b); el.textContent = t.total;
    const m = { a: a.clone(), b: b.clone(), el, pontas: [novaPonta(a), novaPonta(b)] };
    medidas.push(m);
    redesenharMedidas(); status(); precisa = true;
    return m;
  }
  function apagar(m) {
    const i = medidas.indexOf(m); if (i < 0) return;
    medidas.splice(i, 1); m.el.remove(); m.pontas.forEach(removerPonta);
    redesenharMedidas(); status();
  }
  function apagarTodas() { [...medidas].forEach(apagar); cancelar(); }
  function cancelar() {
    if (!primeiro) return;
    removerPonta(primeiro.ponta); primeiro = null;
    setSeg(previa, []); rotuloPrev.style.display = 'none'; status(); redesenhar();
  }

  // ------------------------------------------------------------ painel
  const lista = $('trena-lista');
  function listar() {
    lista.innerHTML = '';
    $('trena-vazio').classList.toggle('oculto', medidas.length > 0);
    $('trena-apagar').classList.toggle('oculto', medidas.length === 0);
    medidas.forEach((m, i) => {
      const t = textoDe(m.a, m.b), li = document.createElement('li');
      const txt = document.createElement('span'); txt.innerHTML = `<b>${i + 1}.</b> ${t.total}<small>${t.partes}</small>`;
      const x = document.createElement('button'); x.textContent = '×'; x.title = 'Apagar esta medida'; x.onclick = () => apagar(m);
      li.append(txt, x); lista.appendChild(li);
    });
  }
  function status(prev) {
    const el = $('trena-status');
    if ($('trena-livre').checked) el.innerHTML = 'Clique num ponto: a trena mede até o que estiver em frente.';
    else if (!primeiro) el.innerHTML = 'Clique no <b>1º ponto</b>.';
    else el.innerHTML = prev ? `Agora o <b>2º ponto</b>: <b class="trena-num">${prev.total}</b><small>${prev.partes}</small>` : 'Agora o <b>2º ponto</b> (<kbd>Esc</kbd> cancela).';
  }
  let tAviso = 0;
  function aviso(t) { const el = $('trena-aviso'); el.textContent = t; el.classList.remove('oculto'); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.add('oculto'), 3500); }

  function alternarPainel(v = !ativa) {
    if (v === ativa) return;
    ativa = v;
    painel.classList.toggle('oculto', !v); botao.classList.toggle('ativo', v);
    document.body.classList.toggle('trena-ativa', v);
    if (v) { fecharOutros(); $('ajuda')?.classList.add('oculto'); status(); precisa = true; }
    else { cancelar(); alvo = null; cursor.visible = false; setSeg(previa, []); rotuloPrev.style.display = 'none'; gesto = null; }
    redesenhar();
  }
  botao.onclick = () => alternarPainel();
  $('trena-fechar').onclick = () => alternarPainel(false);
  $('trena-apagar').onclick = apagarTodas;
  $('trena-livre').onchange = () => { cancelar(); status(); precisa = true; };
  $('trena-ima').onchange = () => { precisa = true; };
  // abrir outro painel fecha a trena (cada painel cuida dos próprios cliques na cena)
  // o painel Vento não usa o clique na cena e fica do outro lado da tela: convive com a trena, menos no celular,
  // onde os dois painéis se sobreporiam
  const estreita = matchMedia('(max-width: 700px)');
  const conflitantes = () => (estreita.matches ? [...OUTROS, ['painel-vento']] : OUTROS);
  const obs = new MutationObserver(() => {
    if (ativa && conflitantes().some(([p]) => $(p) && !$(p).classList.contains('oculto'))) alternarPainel(false);
  });
  [...OUTROS, ['painel-vento']].forEach(([p]) => { if ($(p)) obs.observe($(p), { attributes: true, attributeFilter: ['class'] }); });

  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.code === 'KeyK' && !e.ctrlKey && !e.metaKey) alternarPainel();
    if (!ativa) return;
    if (e.code === 'Escape') cancelar();
    if ((e.code === 'Backspace' || e.code === 'Delete') && !primeiro && medidas.length) apagar(medidas[medidas.length - 1]);
    if (e.key === 'Shift' || e.key === 'Alt') { mods = { shift: e.shiftKey, alt: e.altKey }; precisa = true; }
  });
  addEventListener('keyup', (e) => { if (e.key === 'Shift' || e.key === 'Alt') { mods = { shift: e.shiftKey, alt: e.altKey }; precisa = true; } });

  // ------------------------------------------------------------ a cada quadro: prévia e rótulos
  const V = new THREE.Vector3(), ultimaCam = new THREE.Matrix4();
  let tRaio = 0;
  function posicionar(el, p) {
    V.copy(p).project(camera);
    const fora = V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1;
    el.style.display = fora ? 'none' : '';
    if (!fora) el.style.transform = `translate(${((V.x + 1) / 2) * innerWidth}px, ${((1 - V.y) / 2) * innerHeight}px) translate(-50%, -50%)`;
  }
  function atualizar(t) {
    requestAnimationFrame(atualizar);
    const camMudou = !ultimaCam.equals(camera.matrixWorld);
    if (camMudou) { ultimaCam.copy(camera.matrixWorld); if (ativa && document.pointerLockElement === canvas) { ndc = new THREE.Vector2(0, 0); } precisa = precisa || ativa; }
    // prévia: raio só quando o mouse ou a câmera mexem, no máximo ~25 vezes por segundo (a cena é grande)
    if (ativa && ndc && precisa && t - tRaio > 40) {
      tRaio = t; precisa = false;
      alvo = pontoEm(ndc, mods.alt);
      if (alvo) {
        cursor.position.copy(alvo.p); cursor.material = alvo.ima ? matIma : matPonta; cursor.visible = true;
      } else cursor.visible = false;
      if (primeiro && alvo && !$('trena-livre').checked) {
        const b = mods.shift ? reto(primeiro.p, alvo.p) : alvo.p;
        setSeg(previa, segmentosDe(primeiro.p, b));
        const tx = textoDe(primeiro.p, b);
        rotuloPrev.textContent = tx.total; rotuloPrev.style.display = ''; rotuloPrev._p = primeiro.p.clone().add(b).multiplyScalar(0.5);
        status(tx);
      } else if ($('trena-livre').checked && alvo) {
        const q = livreAte(alvo);
        setSeg(previa, q ? segmentosDe(alvo.p, q) : []);
        if (q) { rotuloPrev.textContent = fmtM(q.distanceTo(alvo.p)); rotuloPrev.style.display = ''; rotuloPrev._p = alvo.p.clone().add(q).multiplyScalar(0.5); } else rotuloPrev.style.display = 'none';
      } else { setSeg(previa, []); rotuloPrev.style.display = 'none'; }
      redesenhar();
    }
    // pontas com tamanho constante na tela; rótulos no meio de cada medida
    // (este laço pode rodar depois do desenho do quadro: se a câmera mexeu, pede mais um com o tamanho certo)
    if (camMudou || ativa) {
      for (const m of pontas) m.scale.setScalar(tamanhoPonta(m.position));
      if (cursor.visible) cursor.scale.setScalar(tamanhoPonta(cursor.position) * 1.15);
      if (camMudou && (pontas.length || cursor.visible)) redesenhar();
    }
    for (const m of medidas) posicionar(m.el, V.copy(m.a).add(m.b).multiplyScalar(0.5).clone());
    if (rotuloPrev.style.display !== 'none' && rotuloPrev._p) posicionar(rotuloPrev, rotuloPrev._p);
  }
  requestAnimationFrame(atualizar);
  listar();

  return {
    get ativa() { return ativa; }, alternarPainel, apagarTodas, cancelar,
    medir: (a, b) => adicionar(new THREE.Vector3(...a), new THREE.Vector3(...b)),
    get medidas() { return medidas.map((m) => ({ a: m.a.toArray(), b: m.b.toArray(), d: m.a.distanceTo(m.b) })); },
    pontoEm: (x, y, semIma = false) => pontoEm(new THREE.Vector2(x, y), semIma),
  };
}
