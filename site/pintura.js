// Botão "Pintura": planejar que parede pintar e de que cor.
//
// Como uma parede é identificada: pelo cômodo e pelo lado dele, nunca pelas coordenadas nem pela numeração das
// paredes do modelo. A chave é "<cômodo>:<lado>", com lado N (lado da varanda), S (lado da entrada), O (esquerda,
// oeste), L (direita, leste) ou teto. Assim a pintura continua valendo quando a planta muda de medida.
//
// Como a cor aparece: no shader das superfícies pintáveis (tinta das paredes T1, textura da varanda T2 e teto TT;
// azulejo não), cada pixel acha o cômodo onde está (geo.comodos, lido do planta_geometria.json de agora) e o lado
// pela direção da face, igual à classificação das faces no gerador do 3D (scripts/gerar_modelo_3d.py,
// classifica_parede). Se aquela parede tem tinta, troca a cor base pela da tinta; a luz (sol, céu assado, lâmpadas)
// continua a mesma, então a cor é vista com a luz de cada hora.
//
// Portas: cada porta é um "objeto" que também se pinta, com a chave "porta:<nome>" (entrada, cozinha, banheiro,
// varanda), tirada de geo.portas. A folha ganha um material próprio (cópia do PD1/PD2/PD3, com o shader de luzes.js),
// e a tinta troca a cor dele; a maçaneta e o vidro não mudam. As 3 folhas da varanda são uma porta só.
//
// Paletas prontas (tons quentes) trocam a cartela. Combinações: a pintura atual pode ser guardada com um nome, e
// duas delas (ou uma e a atual) aparecem lado a lado, desenhadas da mesma vista e com a mesma luz.
//
// O plano fica salvo junto com o arranjo dos objetos (campo "pintura": paredes, portas e combinações), na nuvem e
// nos links de versão (?v=).
import * as THREE from 'three';
import { pedirQuadro } from './quadro.js';

const MAX = 40;  // paredes pintadas ao mesmo tempo (6 cômodos × 5 superfícies = 30)
const PINTAVEIS = new Set(['T1', 'T2', 'TT']);
const MAT_PORTA = new Set(['PD1', 'PD2', 'PD3']);
const NOME_PORTA = { entrada: 'Porta de entrada', cozinha: 'Porta da cozinha', banheiro: 'Porta do banheiro', varanda: 'Porta da varanda (3 folhas)' };
const VIDRO_PORTA = { varanda: 0.52 };  // parte de vidro da folha (docs/acabamentos.md, PD3): não leva tinta
const portaDoNome = (n) => n.replace(/^porta_/, '').replace(/_(esq|dir)$/, '');
const LADOS = ['N', 'S', 'L', 'O', 'teto'];
const NOME_LADO = { N: 'parede do lado da varanda', S: 'parede do lado da entrada', O: 'parede da esquerda (oeste)', L: 'parede da direita (leste)', teto: 'teto' };
const NOMES = { quarto: 'Quarto', sala: 'Sala', hall: 'Hall', cozinha: 'Cozinha', banheiro: 'Banheiro', varanda: 'Varanda' };
// rendimento médio de tinta acrílica: ~10 m² por litro em cada demão, 2 demãos (estimativa; vale o da lata)
const RENDIMENTO = 10, DEMAOS = 2;
// cartela de partida (cores genéricas, sem marca): neutros quentes, verdes, terrosos e alguns escuros
export const CARTELA = [
  ['Branco neve', '#F7F7F4'], ['Off-white', '#EFEBE2'], ['Areia', '#E3D6C1'], ['Greige', '#CFC6B8'],
  ['Cinza quente', '#B4ADA3'], ['Linho', '#D9CBB0'], ['Palha', '#E6D29A'], ['Mostarda', '#C99A3A'],
  ['Terracota', '#B8674A'], ['Rosa queimado', '#C99A8E'], ['Argila', '#A47B62'], ['Café', '#6E5240'],
  ['Sálvia', '#A9B49A'], ['Verde-oliva', '#7C8158'], ['Verde musgo', '#55603F'], ['Verde floresta', '#2F4A3A'],
  ['Azul névoa', '#B7C5C9'], ['Azul petróleo', '#2F5560'], ['Azul marinho', '#2B3547'], ['Grafite', '#45464A'],
];

// paletas prontas em tons quentes (cores genéricas, sem marca; hex aproximado). A primeira é a cartela toda.
export const PALETAS = [
  { id: 'todas', nome: 'Todas', cores: CARTELA },
  { id: 'terra', nome: 'Terra e argila', cores: [['Off-white', '#EFEBE2'], ['Linho', '#D9CBB0'], ['Areia', '#E3D6C1'], ['Argila', '#A47B62'], ['Terracota', '#B8674A'], ['Tijolo', '#8E4B36']] },
  { id: 'mata', nome: 'Verde da mata', cores: [['Branco quente', '#F2EEE6'], ['Linho', '#D9CBB0'], ['Sálvia', '#A9B49A'], ['Verde-oliva', '#7C8158'], ['Verde musgo', '#55603F'], ['Verde floresta', '#2F4A3A']] },
  { id: 'japandi', nome: 'Japandi quente', cores: [['Branco quente', '#F2EEE6'], ['Greige', '#CFC6B8'], ['Cinza quente', '#B4ADA3'], ['Pedra', '#9C9184'], ['Café', '#6E5240'], ['Carvão quente', '#3E3833']] },
  { id: 'caramelo', nome: 'Café e caramelo', cores: [['Creme', '#EFE3CE'], ['Nude', '#D8B9A0'], ['Caramelo', '#B07A4F'], ['Canela', '#94603F'], ['Café', '#6E5240'], ['Chocolate', '#4E3629']] },
  { id: 'sol', nome: 'Pôr do sol', cores: [['Off-white', '#EFEBE2'], ['Palha', '#E6D29A'], ['Mostarda', '#C99A3A'], ['Ocre', '#B07D2E'], ['Terracota', '#B8674A'], ['Rosa queimado', '#C99A8E']] },
  { id: 'rosa', nome: 'Rosa terroso', cores: [['Areia', '#E3D6C1'], ['Blush', '#E6C7BA'], ['Rosa queimado', '#C99A8E'], ['Rosa argila', '#C4877A'], ['Vinho terroso', '#7A3E3A'], ['Café', '#6E5240']] },
];
const MAX_COMB = 20;

const U = {
  pintBox: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },
  pintCor: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, -1)) },
  pintN: { value: 0 },
  pintSelBox: { value: new THREE.Vector4() },
  pintSelLado: { value: -1 },
  pintSelForca: { value: 0 },
  pintAlt: { value: 2.6 },
};
const PARS = `
uniform vec4 pintBox[${MAX}];
uniform vec4 pintCor[${MAX}];
uniform int pintN;
uniform vec4 pintSelBox;
uniform float pintSelLado;
uniform float pintSelForca;
uniform float pintAlt;
varying vec3 vPintPos;
varying vec3 vPintN;
float pintLado(vec3 n) { return n.x > 0.7 ? 3.0 : n.x < -0.7 ? 2.0 : n.z > 0.7 ? 0.0 : n.z < -0.7 ? 1.0 : n.y < -0.7 ? 4.0 : -1.0; }
bool pintDentro(vec4 b, vec3 q) { return q.x >= b.x && q.x <= b.z && q.z >= b.y && q.z <= b.w && q.y > -0.05 && q.y < pintAlt + 0.05; }
`;
const CODIGO = `
  {
    vec3 pn = normalize(vPintN);
    if (!gl_FrontFacing) pn = -pn;
    float lado = pintLado(pn);
    vec3 q = vPintPos + pn * 0.03;
    if (lado >= 0.0) {
      for (int i = 0; i < ${MAX}; i++) {
        if (i >= pintN) break;
        vec4 c = pintCor[i];
        if (abs(c.w - lado) < 0.5 && pintDentro(pintBox[i], q)) {
          // mantém a variação da textura (grafiato da varanda), troca só a cor
          float tex = clamp(dot(diffuseColor.rgb / max(diffuse, vec3(0.001)), vec3(0.3333)), 0.6, 1.2);
          diffuseColor.rgb = c.rgb * tex;
        }
      }
      if (abs(pintSelLado - lado) < 0.5 && pintDentro(pintSelBox, q)) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.45, 0.08), pintSelForca);
    }
  }
`;
function patch(sh) {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vPintPos;\nvarying vec3 vPintN;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n\tvPintPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n\tvPintN = normalize(mat3(modelMatrix) * objectNormal);');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <alphamap_fragment>', `${CODIGO}\n#include <alphamap_fragment>`);
}
/** Faz o material mostrar a pintura (encadeia com o shader de luzes.js, que já está no material). */
function prepararParaPintura(m) {
  if (m.userData.pintura) return;
  m.userData.pintura = true;
  const antes = m.onBeforeCompile, chave = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { antes.call(m, sh, r); patch(sh); };
  m.customProgramCacheKey = () => `${chave.call(m)}-pintura`;
  m.needsUpdate = true;
}

const fmt = (v, d = 2) => v.toFixed(d).replace('.', ',');
const hexValido = (h) => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h);

export function iniciarPintura({ scene, camera, canvas, geo, mats, modelo, desenhar = null }) {
  const $ = (id) => document.getElementById(id);
  const painel = $('painel-pintura');
  U.pintAlt.value = geo.pe_direito ?? 2.6;
  modelo.traverse((o) => { if (o.isMesh && PINTAVEIS.has(o.material?.name)) prepararParaPintura(o.material); });

  // ------------------------------------------------------------ portas: cada folha com material próprio
  const portasGeo = {};  // "entrada" -> [entradas de geo.portas]
  for (const p of geo.portas ?? []) (portasGeo[portaDoNome(p.nome)] ??= []).push(p);
  const matsPorta = {};  // "entrada" -> [{ m, orig }]
  const portaDoObjeto = (o) => {
    for (let x = o; x; x = x.parent) {
      const k = Object.keys(portasGeo).find((n) => new RegExp(`porta_${n}(_|$)`).test(x.name));
      if (k) return k;
    }
    return null;
  };
  modelo.traverse((o) => {
    if (!o.isMesh || !MAT_PORTA.has(o.material?.name)) return;
    const k = portaDoObjeto(o); if (!k) return;
    const lista = (matsPorta[k] ??= []);
    let e = lista.find((x) => x.base === o.material);
    if (!e) {
      const m = o.material.clone();  // clone não leva o shader de luzes.js: copio
      m.onBeforeCompile = o.material.onBeforeCompile; m.customProgramCacheKey = o.material.customProgramCacheKey;
      e = { base: o.material, m, orig: o.material.color.clone() }; lista.push(e);
    }
    o.material = e.m;
  });
  const LARANJA = new THREE.Color(0.95, 0.45, 0.08);
  function aplicarPortas() {
    for (const [k, lista] of Object.entries(matsPorta)) {
      const p = !comparar && paredes[`porta:${k}`];
      const f = sel?.comodo === 'porta' && sel.lado === k && !painel.classList.contains('oculto') ? U.pintSelForca.value : 0;
      for (const e of lista) { if (p) e.m.color.set(p.cor); else e.m.color.copy(e.orig); if (f) e.m.color.lerp(LARANJA, f); }
    }
  }

  let paredes = {};        // "sala:N" ou "porta:entrada" -> { cor: '#rrggbb', nome?: 'nome ou código da tinta' }
  let sel = null;          // { comodo, lado }
  let corAtual = CARTELA[13][1], nomeAtual = CARTELA[13][0];
  let comparar = false;    // mostrar como está hoje (sem as tintas)
  let salvarCb = () => {};
  let combinacoes = [];    // [{ id, nome, criada, paredes: {...}, portas: {...} }] (mesmo formato do arranjo)
  let compA = null, compB = 'atual';  // o que vai para cada lado da comparação ('atual' = a pintura de agora)
  // o laço de desenho pode ser sob demanda: depois de mudar uma cor, peço um quadro novo
  const redesenhar = () => window.__app?.redesenhar?.();
  const chave = (c, l) => `${c}:${l}`;
  // material de cada lado de cada cômodo (planta_materiais.json): azulejo não entra no plano de pintura
  const matDe = (c, l) => (l === 'teto' ? 'TT' : mats?.parede_excecoes?.[c]?.[l] ?? mats?.parede_por_comodo?.[c] ?? 'T1');
  const pintavel = (c, l) => (c === 'porta' ? !!portasGeo[l] : !!geo.comodos[c] && LADOS.includes(l) && PINTAVEIS.has(matDe(c, l)));
  const valida = (k) => { const [c, l] = k.split(':'); return c === 'porta' ? !!portasGeo[l] : !!geo.comodos[c]; };

  // ------------------------------------------------------------ geometria de cada superfície (medidas de agora)
  const altura = (c) => (c === 'banheiro' && geo.forro_banheiro ? geo.forro_banheiro : geo.pe_direito);
  const comodoEm = (x, z) => {
    for (const [k, [x0, y0, x1, y1]] of Object.entries(geo.comodos)) if (x >= x0 && x <= x1 && z >= y0 && z <= y1) return k;
    return null;
  };
  // faixa logo atrás da parede (onde ficam os vãos dela) e o que tem do outro lado
  function faixa(c, l, d = 0.4) {
    const [x0, y0, x1, y1] = geo.comodos[c];
    return { N: [x0, y0 - d, x1, y0], S: [x0, y1, x1, y1 + d], O: [x0 - d, y0, x0, y1], L: [x1, y0, x1 + d, y1] }[l];
  }
  // cômodos do outro lado da parede (amostra ao longo dela: a parede norte do quarto divide com o banheiro e a varanda)
  function vizinhos(c, l) {
    if (l === 'teto') return [];
    const [x0, y0, x1, y1] = geo.comodos[c], d = 0.45, achados = [];
    for (let i = 1; i <= 9; i++) {
      const t = i / 10, x = x0 + t * (x1 - x0), y = y0 + t * (y1 - y0);
      const p = { N: [x, y0 - d], S: [x, y1 + d], O: [x0 - d, y], L: [x1 + d, y] }[l];
      const v = comodoEm(p[0], p[1]);
      if (v && v !== c && !achados.includes(v)) achados.push(v);
    }
    return achados;
  }
  const ARTIGO = { quarto: 'o quarto', sala: 'a sala', hall: 'o hall', cozinha: 'a cozinha', banheiro: 'o banheiro', varanda: 'a varanda' };
  function area(c, l) {
    if (c === 'porta') {  // folha(s): os 2 lados, sem a parte de vidro
      const larg = (portasGeo[l] ?? []).reduce((t, p) => t + p.largura, 0), alt = Math.max(...(portasGeo[l] ?? [{ altura: 2.1 }]).map((p) => p.altura));
      const bruta = 2 * larg * alt;
      return { bruta, liquida: bruta * (1 - (VIDRO_PORTA[l] ?? 0)), comp: 0, larg, alt };
    }
    const [x0, y0, x1, y1] = geo.comodos[c], H = altura(c);
    if (l === 'teto') return { bruta: (x1 - x0) * (y1 - y0), liquida: (x1 - x0) * (y1 - y0) };
    const horiz = l === 'N' || l === 'S', comp = horiz ? x1 - x0 : y1 - y0, bruta = comp * H;
    const [fx0, fy0, fx1, fy1] = faixa(c, l);
    let vaos = 0;
    for (const a of [...Object.values(geo.aberturas ?? {}), ...(geo.janelas ?? [])]) {
      if (a.tipo === 'vazio') continue;
      const [ax0, ay0, ax1, ay1] = a.box;
      if (ax1 <= fx0 || ax0 >= fx1 || ay1 <= fy0 || ay0 >= fy1) continue;
      const w = horiz ? Math.min(ax1, x1) - Math.max(ax0, x0) : Math.min(ay1, y1) - Math.max(ay0, y0);
      if (w > 0.05) vaos += w * (Math.min(a.topo ?? H, H) - (a.peitoril ?? 0));
    }
    return { bruta, liquida: Math.max(0, bruta - vaos), comp };
  }
  const nomeSup = (c, l) => {
    if (c === 'porta') return NOME_PORTA[l] ?? `Porta (${l})`;
    const v = vizinhos(c, l).map((k) => ARTIGO[k] ?? k);
    const txt = v.length > 1 ? `${v.slice(0, -1).join(', ')} e ${v.at(-1)}` : v[0];
    return `${NOMES[c] ?? c} · ${NOME_LADO[l]}${txt ? ` (divisa com ${txt})` : ''}`;
  };

  // ------------------------------------------------------------ uniforms do shader
  function sincronizar() {
    let i = 0;
    if (!comparar) {
      for (const [k, p] of Object.entries(paredes)) {
        const [c, l] = k.split(':'); const b = geo.comodos[c];  // portas: aplicarPortas()
        if (!b || !LADOS.includes(l) || !hexValido(p.cor) || i >= MAX) continue;
        const cor = new THREE.Color(p.cor);  // sRGB -> linear (ColorManagement)
        U.pintBox.value[i].set(b[0], b[1], b[2], b[3]);
        U.pintCor.value[i].set(cor.r, cor.g, cor.b, LADOS.indexOf(l));
        i++;
      }
    }
    U.pintN.value = i;
    const aberto = !painel.classList.contains('oculto');
    aplicarPortas();
    if (sel && aberto && sel.comodo !== 'porta') { const b = geo.comodos[sel.comodo]; U.pintSelBox.value.set(b[0], b[1], b[2], b[3]); U.pintSelLado.value = LADOS.indexOf(sel.lado); } else U.pintSelLado.value = -1;
    redesenhar();
  }

  // ------------------------------------------------------------ clicar numa parede
  const ray = new THREE.Raycaster();
  const visivel = (x) => { for (let p = x; p; p = p.parent) if (!p.visible) return false; return true; };
  function superficieEm(ndc) {
    ray.setFromCamera(ndc, camera); ray.far = 60;
    const h = ray.intersectObjects(scene.children, true).find((x) => x.object.isMesh && visivel(x.object) && x.face && !x.object.material?.transparent);
    if (!h) return null;
    const porta = portaDoObjeto(h.object);
    if (porta && MAT_PORTA.has(h.object.material?.name)) return { comodo: 'porta', lado: porta, pintavel: true, material: h.object.material.name, objeto: h.object };
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    if (n.dot(ray.ray.direction) > 0) n.negate();  // face vista de trás
    const lado = n.x > 0.7 ? 'O' : n.x < -0.7 ? 'L' : n.z > 0.7 ? 'N' : n.z < -0.7 ? 'S' : n.y < -0.7 ? 'teto' : null;
    const q = h.point.clone().addScaledVector(n, 0.03);
    const comodo = comodoEm(q.x, q.z);
    const pintavel = PINTAVEIS.has(h.object.material?.name);
    return { comodo, lado, pintavel, material: h.object.material?.name, objeto: h.object };
  }
  let toque = null;
  addEventListener('pointerdown', (e) => {
    if (e.target !== canvas || painel.classList.contains('oculto') || document.pointerLockElement) return;
    toque = [e.clientX, e.clientY, e.pointerId];
  }, true);
  addEventListener('pointerup', (e) => {
    if (!toque || e.pointerId !== toque[2]) return;
    const curto = Math.hypot(e.clientX - toque[0], e.clientY - toque[1]) < 6; toque = null;
    if (!curto || e.target !== canvas) return;
    const s = superficieEm(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
    if (!s) return;
    if (!s.pintavel || !s.comodo || !s.lado) {
      const pq = s.material === 'AZ1' || s.material === 'AZ2' ? 'Isso é azulejo: aqui o plano é só para tinta.'
        : s.material === 'PV1' || s.material === 'CR1' ? 'Isso é piso. Clique numa parede ou no teto.'
        : !s.comodo && s.pintavel ? 'Esse pedaço é o lado de um vão (batente). Clique no meio da parede.'
        : 'Isso não é parede nem porta (móvel, maçaneta ou janela). Clique numa parede, numa porta ou no teto.';
      aviso(pq); return;
    }
    selecionar(s.comodo, s.lado, e.altKey);
  }, true);
  // (com o painel aberto, app.js não abre porta no clique: o clique é só para escolher a parede)

  // destaque da parede escolhida: acende em laranja e apaga em ~1,5 s (para não atrapalhar a ver a cor)
  let tDestaque = 0;
  function piscar() {
    const t0 = performance.now(); cancelAnimationFrame(tDestaque); pedirQuadro(1.6);  // o destaque se apaga em 1,5 s
    const passo = () => {
      const k = (performance.now() - t0) / 1500;
      U.pintSelForca.value = k < 1 ? 0.35 * (1 - k) * (1 - k) : 0;
      aplicarPortas(); redesenhar();
      if (k < 1) tDestaque = requestAnimationFrame(passo);
    };
    passo();
  }
  function selecionar(comodo, lado, pintarJa = false) {
    sel = { comodo, lado }; piscar();
    if (pintarJa || $('pint-auto').checked) pintar(sel, corAtual, nomeAtual);
    sincronizar(); atualizar();
  }

  // ------------------------------------------------------------ editar
  function pintar(s, cor, nome) {
    if (!s || !hexValido(cor)) return;
    if (!pintavel(s.comodo, s.lado)) { aviso('Essa parede é de azulejo: aqui o plano é só para tinta.'); return; }
    paredes[chave(s.comodo, s.lado)] = { cor: cor.toUpperCase(), ...(nome ? { nome } : {}) };
    sincronizar(); salvarCb(); atualizar();
  }
  function limpar(s) { if (!s) return; delete paredes[chave(s.comodo, s.lado)]; sincronizar(); salvarCb(); atualizar(); }
  function escolherCor(cor, nome = '') {
    corAtual = cor.toUpperCase(); nomeAtual = nome;
    $('pint-cor').value = corAtual.toLowerCase(); $('pint-hex').value = corAtual; $('pint-nome').value = nome;
    document.querySelectorAll('#pint-cartela button').forEach((b) => b.classList.toggle('ativo', b.dataset.cor === corAtual));
  }

  // ------------------------------------------------------------ painel
  const cartela = $('pint-cartela');
  let paleta = PALETAS[0];
  function mostrarPaleta(pl) {
    paleta = pl; cartela.innerHTML = '';
    cartela.classList.toggle('pint-paleta', pl.id !== 'todas');
    for (const [nome, cor] of pl.cores) {
      const b = document.createElement('button');
      b.dataset.cor = cor; b.title = `${nome} (${cor})`; b.style.background = cor; b.setAttribute('aria-label', nome);
      if (pl.id !== 'todas') { const t = document.createElement('span'); t.textContent = nome; b.appendChild(t); }
      b.onclick = () => { escolherCor(cor, nome); if (sel) pintar(sel, corAtual, nomeAtual); };
      cartela.appendChild(b);
    }
    document.querySelectorAll('#pint-paletas button').forEach((b) => b.classList.toggle('ativo', b.dataset.paleta === pl.id));
    document.querySelectorAll('#pint-cartela button').forEach((b) => b.classList.toggle('ativo', b.dataset.cor === corAtual));
  }
  const caixaPaletas = $('pint-paletas');
  caixaPaletas.innerHTML = '';
  for (const pl of PALETAS) {
    const b = document.createElement('button'); b.dataset.paleta = pl.id; b.title = pl.nome;
    if (pl.id !== 'todas') { const f = document.createElement('span'); f.className = 'pint-faixa'; for (const [, c] of pl.cores) { const x = document.createElement('i'); x.style.background = c; f.appendChild(x); } b.appendChild(f); }
    b.appendChild(document.createTextNode(pl.nome));
    b.onclick = () => mostrarPaleta(pl);
    caixaPaletas.appendChild(b);
  }
  mostrarPaleta(PALETAS[0]);
  $('pint-cor').oninput = (e) => { escolherCor(e.target.value, ''); };
  $('pint-cor').onchange = () => { if (sel) pintar(sel, corAtual, nomeAtual); };
  $('pint-hex').onchange = (e) => {
    let h = e.target.value.trim(); if (!h.startsWith('#')) h = `#${h}`;
    if (hexValido(h)) { escolherCor(h, $('pint-nome').value); if (sel) pintar(sel, corAtual, nomeAtual); } else { aviso('Cor em hexadecimal, ex.: #7C8158'); e.target.value = corAtual; }
  };
  $('pint-nome').onchange = (e) => { nomeAtual = e.target.value.trim().slice(0, 80); if (sel && paredes[chave(sel.comodo, sel.lado)]) pintar(sel, corAtual, nomeAtual); };
  $('pint-aplicar').onclick = () => (sel ? pintar(sel, corAtual, nomeAtual) : aviso('Clique numa parede da cena primeiro.'));
  $('pint-limpar').onclick = () => limpar(sel);
  $('pint-comodo').onclick = () => {
    if (!sel) return aviso('Clique numa parede da cena primeiro.');
    if (sel.comodo === 'porta') return;
    for (const l of ['N', 'S', 'L', 'O'].filter((x) => pintavel(sel.comodo, x))) paredes[chave(sel.comodo, l)] = { cor: corAtual, ...(nomeAtual ? { nome: nomeAtual } : {}) };
    sincronizar(); salvarCb(); atualizar();
  };
  $('pint-pegar').onclick = () => { const p = sel && paredes[chave(sel.comodo, sel.lado)]; if (p) escolherCor(p.cor, p.nome ?? ''); };
  $('pint-comparar').onchange = (e) => { comparar = e.target.checked; sincronizar(); };
  $('pint-tudo').onclick = () => {
    if (!Object.keys(paredes).length) return;
    paredes = {}; sincronizar(); salvarCb(); atualizar(); aviso('Todas as tintas foram tiradas (o histórico da nuvem guarda a versão anterior).');
  };
  $('pint-fechar').onclick = () => alternarPainel(false);

  // ------------------------------------------------------------ combinações (guardar e comparar)
  function paraSalvo(mapa) {
    const par = {}, por = {};
    for (const [k, v] of Object.entries(mapa)) { if (k.startsWith('porta:')) por[k.slice(6)] = structuredClone(v); else par[k] = structuredClone(v); }
    return { paredes: par, portas: por };
  }
  function deSalvo(p) {
    const mapa = {};
    const todas = [...Object.entries(p?.paredes ?? {}), ...Object.entries(p?.portas ?? {}).map(([k, v]) => [`porta:${k}`, v])];
    for (const [k, v] of todas) {
      const [c, l] = String(k).split(':');
      if (c && (c === 'porta' ? /^[a-z_]+$/.test(l ?? '') : LADOS.includes(l)) && hexValido(v?.cor)) mapa[chave(c, l)] = { cor: v.cor.toUpperCase(), ...(typeof v.nome === 'string' && v.nome ? { nome: v.nome.slice(0, 80) } : {}) };
    }
    return mapa;
  }
  const assinatura = (mapa) => JSON.stringify(Object.keys(mapa).sort().map((k) => [k, mapa[k].cor]));
  const combDe = (id) => (id === 'atual' ? { id: 'atual', nome: 'Pintura atual', mapa: paredes } : (() => { const c = combinacoes.find((x) => x.id === id); return c && { ...c, mapa: deSalvo(c) }; })());
  function guardarComb(nome, mapa = paredes) {
    const c = { id: `c${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, nome: (nome || `Combinação ${combinacoes.length + 1}`).slice(0, 60), criada: new Date().toISOString(), ...paraSalvo(mapa) };
    combinacoes.unshift(c);
    if (combinacoes.length > MAX_COMB) combinacoes.length = MAX_COMB;
    return c;
  }
  $('pint-comb-guardar').onclick = () => {
    if (!Object.keys(paredes).length) return aviso('Pinte alguma parede ou porta antes de guardar.');
    const c = guardarComb($('pint-comb-nome').value.trim());
    $('pint-comb-nome').value = '';
    if (!compA) compA = c.id;
    salvarCb(); atualizarCombs(); aviso(`Guardada: “${c.nome}”. Agora dá para mudar a pintura e comparar.`);
  };
  function usarComb(id) {
    const c = combDe(id); if (!c || id === 'atual') return;
    // a pintura atual não se perde: se não estiver guardada, vira uma combinação
    const ass = assinatura(paredes);
    if (Object.keys(paredes).length && !combinacoes.some((x) => assinatura(deSalvo(x)) === ass)) guardarComb(`Antes de usar “${c.nome}”`);
    paredes = c.mapa; sincronizar(); salvarCb(); atualizar(); aviso(`Agora a pintura é “${c.nome}”.`);
  }
  function apagarComb(id) {
    combinacoes = combinacoes.filter((x) => x.id !== id);
    if (compA === id) compA = null; if (compB === id) compB = 'atual';
    salvarCb(); atualizarCombs();
  }
  function bolinhas(mapa, max = 8) {
    const f = document.createElement('span'); f.className = 'pint-faixa';
    const cores = [...new Set(Object.values(mapa).map((v) => v.cor))].slice(0, max);
    if (!cores.length) { const x = document.createElement('i'); x.className = 'vazia'; f.appendChild(x); }
    for (const c of cores) { const x = document.createElement('i'); x.style.background = c; f.appendChild(x); }
    return f;
  }
  function atualizarCombs() {
    const ul = $('pint-combs'); ul.innerHTML = '';
    if (compA && compA !== 'atual' && !combinacoes.some((x) => x.id === compA)) compA = null;
    if (compB !== 'atual' && !combinacoes.some((x) => x.id === compB)) compB = 'atual';
    for (const c of [{ id: 'atual', nome: 'Pintura atual', ...paraSalvo(paredes) }, ...combinacoes]) {
      const li = document.createElement('li'); li.className = 'pint-comb';
      const mapa = c.id === 'atual' ? paredes : deSalvo(c);
      const t = document.createElement('span'); t.className = 'pint-comb-nome'; t.textContent = c.nome;
      const n = document.createElement('small'); n.textContent = `${Object.keys(mapa).length} item(ns)`;
      const ab = document.createElement('span'); ab.className = 'pint-ab';
      for (const lado of ['A', 'B']) {
        const b = document.createElement('button'); b.textContent = lado; b.title = `Pôr no lado ${lado} da comparação`;
        b.classList.toggle('ativo', (lado === 'A' ? compA : compB) === c.id);
        b.onclick = () => { if (lado === 'A') compA = c.id; else compB = c.id; atualizarCombs(); };
        ab.appendChild(b);
      }
      li.append(bolinhas(mapa), t, n, ab);
      if (c.id !== 'atual') {
        const u = document.createElement('button'); u.textContent = 'Usar'; u.title = 'Passa a ser a pintura atual (a de agora fica guardada)'; u.onclick = () => usarComb(c.id);
        const x = document.createElement('button'); x.textContent = '×'; x.className = 'perigo'; x.title = 'Apagar esta combinação'; x.onclick = () => apagarComb(c.id);
        li.append(u, x);
      }
      ul.appendChild(li);
    }
    $('pint-comparar-ab').disabled = !compA || compA === compB;
  }

  // comparação: desenha a mesma vista duas vezes, uma com cada pintura, e mostra as duas imagens lado a lado
  function fotografar(mapa) {
    const antes = paredes, cmp = comparar, forca = U.pintSelForca.value;
    paredes = mapa; comparar = false; U.pintSelForca.value = 0;
    sincronizar();
    (desenhar ?? (() => {}))();
    const url = canvas.toDataURL('image/jpeg', 0.9);
    paredes = antes; comparar = cmp; U.pintSelForca.value = forca;
    sincronizar();
    return url;
  }
  function compararAB() {
    const a = combDe(compA), b = combDe(compB);
    if (!a || !b) return aviso('Escolha A e B na lista de combinações.');
    for (const [lado, c] of [['a', a], ['b', b]]) {
      $(`pint-comp-${lado}`).src = fotografar(c.mapa);
      $(`pint-comp-${lado}-nome`).textContent = `${lado.toUpperCase()} · ${c.nome}`;
      $(`pint-comp-${lado}-faixa`).replaceChildren(bolinhas(c.mapa, 12));
      $(`pint-comp-${lado}-usar`).classList.toggle('oculto', c.id === 'atual');
      $(`pint-comp-${lado}-usar`).onclick = () => { usarComb(c.id); $('pint-comp').classList.add('oculto'); };
    }
    $('pint-comp').classList.remove('oculto');
    redesenhar();
  }
  $('pint-comparar-ab').onclick = compararAB;
  $('pint-comp-atualizar').onclick = () => { $('pint-comp').classList.add('oculto'); requestAnimationFrame(() => compararAB()); };
  $('pint-comp-fechar').onclick = () => $('pint-comp').classList.add('oculto');
  addEventListener('keydown', (e) => { if (e.code === 'Escape') $('pint-comp').classList.add('oculto'); });

  function atualizar() {
    atualizarCombs();
    const ed = $('pint-sel');
    if (sel) {
      const a = area(sel.comodo, sel.lado), p = paredes[chave(sel.comodo, sel.lado)];
      $('pint-sel-nome').textContent = nomeSup(sel.comodo, sel.lado);
      $('pint-sel-info').textContent = sel.comodo === 'porta'
        ? `${fmt(a.larg)} × ${fmt(a.alt)} m · ${fmt(a.liquida, 1)} m² para pintar (os 2 lados${VIDRO_PORTA[sel.lado] ? ', sem o vidro' : ''})`
        : `${a.comp ? `${fmt(a.comp)} m de comprimento · ` : ''}${fmt(a.liquida, 1)} m² para pintar${a.liquida < a.bruta - 0.05 ? ' (sem portas e janelas)' : ''}`;
      $('pint-sel-cor').style.background = p ? p.cor : '';
      $('pint-sel-cor').classList.toggle('vazia', !p);
      $('pint-sel-tinta').textContent = p ? `${p.nome ? `${p.nome} · ` : ''}${p.cor}` : sel.comodo === 'porta' ? 'Sem tinta nova (cor de hoje)' : 'Sem tinta nova (branco de hoje)';
      $('pint-comodo').classList.toggle('oculto', sel.comodo === 'porta');
      $('pint-limpar').textContent = sel.comodo === 'porta' ? 'Voltar à cor de hoje' : 'Voltar ao branco';
      $('pint-limpar').disabled = !p; $('pint-pegar').disabled = !p;
      ed.classList.remove('oculto');
    } else ed.classList.add('oculto');
    // lista das paredes pintadas e resumo de tinta por cor
    const lista = $('pint-lista'); lista.innerHTML = '';
    const porCor = new Map();
    const ordem = [...Object.keys(NOMES), 'porta'], ordemLado = [...LADOS, ...Object.keys(NOME_PORTA)];
    const itens = Object.entries(paredes).filter(([k]) => valida(k))
      .sort(([a], [b]) => ordem.indexOf(a.split(':')[0]) - ordem.indexOf(b.split(':')[0]) || ordemLado.indexOf(a.split(':')[1]) - ordemLado.indexOf(b.split(':')[1]));
    for (const [k, p] of itens) {
      const [c, l] = k.split(':'), a = area(c, l).liquida;
      const li = document.createElement('li');
      const b = document.createElement('button'); b.className = 'pint-item' + (sel && chave(sel.comodo, sel.lado) === k ? ' ativo' : '');
      const bol = document.createElement('span'); bol.className = 'pint-bolinha'; bol.style.background = p.cor;
      const t = document.createElement('span'); t.textContent = nomeSup(c, l);
      const m = document.createElement('small'); m.textContent = `${fmt(a, 1)} m²`;
      b.append(bol, t, m); b.onclick = () => { sel = { comodo: c, lado: l }; piscar(); sincronizar(); atualizar(); };
      li.appendChild(b); lista.appendChild(li);
      const id = `${p.cor}|${p.nome ?? ''}`, r = porCor.get(id) ?? { cor: p.cor, nome: p.nome, area: 0 };
      r.area += a; porCor.set(id, r);
    }
    $('pint-vazio').classList.toggle('oculto', itens.length > 0);
    const tab = $('pint-tintas'); tab.innerHTML = '';
    if (porCor.size) {
      tab.innerHTML = '<tr><th>Tinta</th><th>Área</th><th>Litros*</th></tr>';
      for (const r of porCor.values()) {
        const tr = document.createElement('tr');
        const td1 = document.createElement('td'); const bol = document.createElement('span'); bol.className = 'pint-bolinha'; bol.style.background = r.cor;
        td1.append(bol, document.createTextNode(` ${r.nome || r.cor}`));
        const td2 = document.createElement('td'); td2.textContent = `${fmt(r.area, 1)} m²`;
        const td3 = document.createElement('td'); td3.textContent = `${fmt((r.area * DEMAOS) / RENDIMENTO, 1)} L`;
        tr.append(td1, td2, td3); tab.appendChild(tr);
      }
    }
    $('pint-tintas-nota').classList.toggle('oculto', !porCor.size);
  }

  let tAviso = 0;
  function aviso(t) { const el = $('pint-aviso'); el.textContent = t; el.classList.remove('oculto'); clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.add('oculto'), 3500); }

  function alternarPainel(v = painel.classList.contains('oculto')) {
    painel.classList.toggle('oculto', !v); $('bt-pintura').classList.toggle('ativo', v);
    if (v) {
      for (const [p, b] of [['painel-objetos', 'bt-objetos'], ['painel-luz', 'bt-luz'], ['painel-design', 'bt-design']]) { $(p)?.classList.add('oculto'); $(b)?.classList.remove('ativo'); }
      $('medidor')?.classList.add('oculto'); $('ajuda').classList.add('oculto');
      if (document.pointerLockElement) document.exitPointerLock();
    }
    sincronizar(); atualizar();
  }
  $('bt-pintura').onclick = () => alternarPainel();
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.code === 'KeyC' && !e.ctrlKey && !e.metaKey) alternarPainel();
  });
  // outro painel abriu: este fecha (os painéis ocupam o mesmo canto da tela)
  const obs = new MutationObserver(() => {
    if (painel.classList.contains('oculto')) return;
    if (['painel-objetos', 'painel-luz', 'painel-design'].some((id) => $(id) && !$(id).classList.contains('oculto'))) alternarPainel(false);
  });
  for (const id of ['painel-objetos', 'painel-luz', 'painel-design']) if ($(id)) obs.observe($(id), { attributes: true, attributeFilter: ['class'] });

  escolherCor(corAtual, nomeAtual);
  sincronizar(); atualizar();

  return {
    alternarPainel, selecionar, pintar: (comodo, lado, cor, nome) => pintar({ comodo, lado }, cor, nome), limpar: (comodo, lado) => limpar({ comodo, lado }),
    get paredes() { return paredes; }, area, superficieEm, uniforms: U,
    conectar(objetos) { salvarCb = () => objetos?.salvar(); },
    // contrato com o arranjo (objetos.js): vai no campo "pintura"
    arranjoExtra: () => ({ versao: 1, ...paraSalvo(paredes), combinacoes: structuredClone(combinacoes) }),
    compararAB, guardarComb: (nome) => { const c = guardarComb(nome); salvarCb(); atualizarCombs(); return c.id; }, usarComb,
    get combinacoes() { return combinacoes; }, definirComparacao(a, b) { compA = a; compB = b; atualizarCombs(); },
    aplicarExtra(p) {
      if (p === undefined) return;  // arranjo de antes da pintura (propostas, arranjo do projeto): não mexe
      paredes = deSalvo(p);
      combinacoes = (Array.isArray(p?.combinacoes) ? p.combinacoes : []).filter((c) => c && typeof c.id === 'string').slice(0, MAX_COMB)
        .map((c) => ({ id: c.id.slice(0, 40), nome: String(c.nome ?? 'Combinação').slice(0, 60), criada: c.criada ?? null, ...paraSalvo(deSalvo(c)) }));
      sincronizar(); atualizar();
    },
  };
}
