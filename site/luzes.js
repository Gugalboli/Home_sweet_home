// Iluminação física do site: luminárias com lúmens, temperatura de cor (K), dimmer e sombras,
// luz rebatida pelas paredes de cada cômodo, medidor de lux e mapa de lux (cores falsas).
//
// Unidades: a cena trabalha em lux. Uma luz com I candelas a d metros dá I / d² lux, como no mundo real
// (three.js com luzes físicas: decay = 2, distance = 0). O sol e o céu do site, que foram ajustados no olho,
// são multiplicados por ESCALA_DIA para ficarem na mesma escala aproximada (luz natural de ~150–300 lux
// dentro de casa). A exposição da câmera faz o papel do olho: se adapta à luz do cômodo, como a pupila.
//
// Uma luminária é qualquer objeto com uma lista "luz" (no catálogo dos objetos ou aqui em LUMINARIAS):
//   "luz": [{ "tipo": "ponto" | "spot" | "hemisferio", "pos": [x, y, z], "dir": [0, -1, 0], "lumens": 800,
//             "kelvin": 2700, "angulo": 60, "penumbra": 0.5, "sombra": true }]
// pos/dir no sistema do glTF do próprio objeto (y = altura). Materiais que brilham: nome começando por
// "Emissor"; malhas de cúpula (tecido, vidro, palha), que não devem bloquear a luz: nome começando por "Cupula".
// Ver docs/modelo_3d.md (seção Luz).
import * as THREE from 'three';

export const ESCALA_DIA = 150;           // lux por "unidade" antiga de luz do site
const EXPOSICAO_DIA = 1.05 / ESCALA_DIA;  // a exposição do dia continua igual à de antes
const E_REF = 200;                        // lux: com o olho adaptado, um cômodo com essa luz aparece "normal"
const OLHO_DIA = { varanda: 0.85, banheiro: 1.0, quarto: 1.1, sala: 1.4, hall: 1.45, cozinha: 1.3 };
const MAX_SOMBRAS = 6;                    // luzes com sombra ao mesmo tempo (as mais perto de você)
const PLANO_TRABALHO = 0.75;              // altura (m) em que a NBR mede a iluminância
const RAD = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const fmt = (v, n = 0) => v.toFixed(n).replace('.', ',');

// iluminância recomendada (lux, média no plano de trabalho) — antiga NBR 5413, valores para residências
export const RECOMENDADO = {
  sala: [150, 'geral; leitura 300–500'], quarto: [150, 'geral; cabeceira 300'], cozinha: [150, 'geral; bancada 300–500'],
  banheiro: [150, 'geral; espelho 300'], hall: [100, 'circulação'], varanda: [100, 'geral'],
};
const NOMES = { quarto: 'Quarto', sala: 'Sala', hall: 'Hall', cozinha: 'Cozinha', banheiro: 'Banheiro', varanda: 'Varanda' };
// escala do mapa de lux (cores falsas): lux -> cor (sRGB)
const ESCALA_FALSA = [[0, '#05051a'], [25, '#1b2a8c'], [50, '#2166d1'], [100, '#18b3c9'], [150, '#2fbf4a'],
  [200, '#a7d930'], [300, '#f2e10f'], [500, '#f59a10'], [750, '#e5321b'], [1000, '#f5f5f5']];

// ---------------------------------------------------------------- cor da luz pela temperatura (K)
// aproximação de Tanner Helland do corpo negro; normalizada para luminância 1 (os lúmens não mudam com a cor)
export function corKelvin(K) {
  const t = Math.max(1000, Math.min(12000, K)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = new THREE.Color().setRGB(...[r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255), THREE.SRGBColorSpace);
  const Y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return c.multiplyScalar(1 / Y);
}
// O olho se acostuma com a cor da luz (como o "balanço de branco" da câmera): à noite, dentro de casa, ele se
// ajusta para ~3500 K; de dia, para a luz do dia (~6000 K). A cor de cada lâmpada é mostrada relativa a isso.
function corVista(K, branco) {
  const c = corKelvin(K), w = corKelvin(branco);
  c.setRGB(c.r / w.r, c.g / w.g, c.b / w.b);
  return c.multiplyScalar(1 / (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
}

// ---------------------------------------------------------------- shader: luz rebatida e mapa de lux
// Uniforms compartilhados por todos os materiais (mudar o valor aqui muda em todos).
const MAX_SALAS = 8;
const U = {
  hswSala: { value: Array.from({ length: MAX_SALAS }, () => new THREE.Vector4(0, 0, -1, -1)) },
  hswSalaE: { value: Array.from({ length: MAX_SALAS }, () => new THREE.Vector3()) },
  hswAlt: { value: 2.6 },
  hswFalsa: { value: 0 },
  // curva da luz assada: < 1 levanta o fundo do apartamento sem apagar o degradê que vem da varanda
  // (no Blender a luz cai muito rápido; nas fotos de 19/12/2026 o branco das paredes segue claro até a sala)
  hswCurva: { value: 0.6 },
};
// (Color guarda em linear; o mapa de lux é escrito direto na tela, em sRGB, então converto de volta)
const glslSRGB = (h) => { const c = new THREE.Color(h).convertLinearToSRGB(); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const PARS_FRAG = `
uniform vec4 hswSala[${MAX_SALAS}];
uniform vec3 hswSalaE[${MAX_SALAS}];
uniform float hswAlt;
uniform float hswFalsa;
uniform float hswCurva;
varying vec3 vHswPos;
vec3 hswRebatida(vec3 p) {
  vec3 e = vec3(0.0);
  for (int i = 0; i < ${MAX_SALAS}; i++) {
    vec4 b = hswSala[i];
    float w = (1.0 - smoothstep(0.0, 0.04, b.x - p.x)) * (1.0 - smoothstep(0.0, 0.04, p.x - b.z))
            * (1.0 - smoothstep(0.0, 0.04, b.y - p.z)) * (1.0 - smoothstep(0.0, 0.04, p.z - b.w));
    e += w * hswSalaE[i];
  }
  return e * step(-0.05, p.y) * step(p.y, hswAlt + 0.05);
}
vec3 hswFalsaCor(float lux) {
  ${ESCALA_FALSA.map(([l, h], i) => `const vec3 c${i} = ${glslSRGB(h)};`).join('\n  ')}
  ${ESCALA_FALSA.slice(1).map(([l], i) => `if (lux < ${l.toFixed(1)}) return mix(c${i}, c${i + 1}, (lux - ${ESCALA_FALSA[i][0].toFixed(1)}) / ${(l - ESCALA_FALSA[i][0]).toFixed(1)});`).join('\n  ')}
  return c${ESCALA_FALSA.length - 1};
}
`;
function patch(sh, assada) {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vHswPos;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n\tvHswPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  let f = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PARS_FRAG}`);
  // luz "assada" no Blender (cor de vértice = irradiância do céu): multiplica só a luz indireta
  if (assada) f = f.replace('#include <color_fragment>', '');
  f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  ${assada ? 'vec3 hswAssada = pow(max(vColor.rgb, vec3(0.0)), vec3(hswCurva));\n\treflectedLight.indirectDiffuse *= hswAssada;\n\treflectedLight.indirectSpecular *= hswAssada;' : ''}
  reflectedLight.indirectDiffuse += hswRebatida(vHswPos) * BRDF_Lambert(diffuseColor.rgb);
  vec3 hswE = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * PI / max(diffuseColor.rgb, vec3(0.03));`);
  f = f.replace('#include <dithering_fragment>', `#include <dithering_fragment>
  if (hswFalsa > 0.5) gl_FragColor = vec4(hswFalsaCor(dot(hswE, vec3(0.2126, 0.7152, 0.0722))), gl_FragColor.a);`);
  sh.fragmentShader = f;
}
const patchAssada = (sh) => patch(sh, true), patchComum = (sh) => patch(sh, false);
/** Prepara um material da cena para a luz rebatida e o mapa de lux. assada = usa a luz do céu calculada no Blender. */
export function prepararMaterial(m, assada = false) {
  if (!m || m.userData.hsw || !(m.isMeshStandardMaterial)) return;
  if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return;  // já tem shader próprio: não mexo
  m.userData.hsw = true;
  m.onBeforeCompile = assada ? patchAssada : patchComum;
  m.customProgramCacheKey = () => (assada ? 'hsw-assada' : 'hsw');
  m.needsUpdate = true;
}

// ---------------------------------------------------------------- luminárias do site (desenhadas aqui)
// Pontos de luz genéricos para planejar a iluminação. Convenções iguais às do catálogo de objetos:
// teto = origem no ponto de fixação no teto, cresce para baixo; parede = origem na parede, frente para +z;
// piso_solto = origem no piso. As luminárias decorativas (modelos 3D) vêm do catálogo dos objetos.
const matCorpo = (cor = '#f1f1ee', r = 0.5, m = 0) => new THREE.MeshStandardMaterial({ color: cor, roughness: r, metalness: m });
const matEmissor = (nome = 'Emissor') => Object.assign(new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.4 }), { name: nome });
const matCupula = () => Object.assign(new THREE.MeshStandardMaterial({ color: '#efe7d8', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide }), { name: 'Emissor_cupula' });
function malha(geo, mat, x, y, z, nome = '') { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.name = nome; return m; }
const cil = (rt, rb, h, seg = 32, aberto = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, aberto);

export const LUMINARIAS = [
  {
    id: 'luz_spot', nome: 'Spot embutido', icone: '◉', tipo: 'teto', largura: 0.09, profundidade: 0.09, altura: 0.01,
    luz: [{ tipo: 'spot', pos: [0, -0.03, 0], dir: [0, -1, 0], angulo: 40, penumbra: 0.45, lumens: 450, kelvin: 3000 }],
    criar() {
      const g = new THREE.Group();
      g.add(malha(cil(0.045, 0.045, 0.008), matCorpo(), 0, -0.004, 0));
      g.add(malha(cil(0.03, 0.03, 0.003), matEmissor(), 0, -0.0095, 0));
      return g;
    },
  },
  {
    id: 'luz_plafon', nome: 'Plafon LED', icone: '◯', tipo: 'teto', largura: 0.3, profundidade: 0.3, altura: 0.05,
    luz: [{ tipo: 'hemisferio', pos: [0, -0.065, 0], lumens: 1600, kelvin: 3000 }],
    criar() {
      const g = new THREE.Group();
      const corpo = malha(cil(0.15, 0.15, 0.045), matCorpo(), 0, -0.0225, 0, 'Bloqueia'); g.add(corpo);  // bloqueia a luz para cima
      g.add(malha(cil(0.14, 0.14, 0.004), matEmissor(), 0, -0.047, 0));
      return g;
    },
  },
  {
    id: 'luz_pendente', nome: 'Pendente', icone: '⌒', tipo: 'teto', largura: 0.32, profundidade: 0.32, altura: 0.88,
    luz: [{ tipo: 'spot', pos: [0, -0.86, 0], dir: [0, -1, 0], angulo: 110, penumbra: 0.6, lumens: 806, kelvin: 2700 }],
    criar() {
      const g = new THREE.Group();
      g.add(malha(cil(0.05, 0.05, 0.015), matCorpo('#202020'), 0, -0.0075, 0));
      g.add(malha(cil(0.004, 0.004, 0.68, 8), matCorpo('#202020'), 0, -0.35, 0));
      g.add(malha(cil(0.04, 0.16, 0.18, 40, true), Object.assign(matCorpo('#2a2a2a', 0.6), { side: THREE.DoubleSide }), 0, -0.78, 0, 'Cupula_pendente'));
      g.add(malha(new THREE.SphereGeometry(0.04, 20, 12), matEmissor(), 0, -0.82, 0));
      return g;
    },
  },
  {
    id: 'luz_arandela', nome: 'Arandela (parede)', icone: '◐', tipo: 'parede', largura: 0.12, profundidade: 0.07, altura: 0.22,
    luz: [
      { tipo: 'spot', pos: [0, 0.14, 0.05], dir: [0, 1, 0], angulo: 100, penumbra: 0.5, lumens: 250, kelvin: 2700 },
      { tipo: 'spot', pos: [0, -0.14, 0.05], dir: [0, -1, 0], angulo: 100, penumbra: 0.5, lumens: 250, kelvin: 2700 },
    ],
    criar() {
      const g = new THREE.Group();
      const m = malha(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 24, 1, false, -Math.PI / 2, Math.PI), matCorpo('#e9e4da', 0.6), 0, 0, 0);
      g.add(m);
      g.add(malha(new THREE.CircleGeometry(0.058, 24, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), matEmissor(), 0, 0.111, 0));
      g.add(malha(new THREE.CircleGeometry(0.058, 24, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), matEmissor(), 0, -0.111, 0));
      return g;
    },
  },
  {
    id: 'luz_abajur', nome: 'Abajur (mesa)', icone: '⏃', tipo: 'piso_solto', largura: 0.32, profundidade: 0.32, altura: 0.5,
    luz: [
      { tipo: 'spot', pos: [0, 0.42, 0], dir: [0, 1, 0], angulo: 100, penumbra: 0.5, lumens: 160, kelvin: 2700 },
      { tipo: 'spot', pos: [0, 0.33, 0], dir: [0, -1, 0], angulo: 120, penumbra: 0.5, lumens: 290, kelvin: 2700 },
    ],
    criar() {
      const g = new THREE.Group();
      g.add(malha(cil(0.07, 0.08, 0.025), matCorpo('#b9a98e', 0.4), 0, 0.0125, 0));
      g.add(malha(cil(0.008, 0.008, 0.3, 8), matCorpo('#b9a98e', 0.3, 0.6), 0, 0.17, 0));
      g.add(malha(cil(0.12, 0.16, 0.2, 40, true), matCupula(), 0, 0.39, 0, 'Cupula_abajur'));
      g.add(malha(new THREE.SphereGeometry(0.03, 16, 10), matEmissor(), 0, 0.36, 0));
      return g;
    },
  },
  {
    id: 'luz_coluna', nome: 'Luminária de chão', icone: '╿', tipo: 'piso_solto', largura: 0.4, profundidade: 0.4, altura: 1.7,
    luz: [{ tipo: 'spot', pos: [0, 1.69, 0], dir: [0, 1, 0], angulo: 130, penumbra: 0.5, lumens: 1500, kelvin: 3000 }],
    criar() {
      const g = new THREE.Group();
      g.add(malha(cil(0.14, 0.15, 0.02), matCorpo('#1f1f1f', 0.4), 0, 0.01, 0));
      g.add(malha(cil(0.012, 0.012, 1.58, 8), matCorpo('#1f1f1f', 0.4), 0, 0.8, 0));
      g.add(malha(cil(0.2, 0.06, 0.1, 40, true), Object.assign(matCorpo('#1f1f1f', 0.4), { side: THREE.DoubleSide }), 0, 1.63, 0, 'Cupula_coluna'));
      g.add(malha(cil(0.17, 0.17, 0.004), matEmissor(), 0, 1.66, 0));
      return g;
    },
  },
];

// ---------------------------------------------------------------- motor
export function iniciarLuzes({ scene, renderer, camera, geo, modelo, portas, getModo }) {
  const H = geo.pe_direito;
  U.hswAlt.value = H;
  renderer.shadowMap.autoUpdate = false;  // a cena quase não muda: as sombras são refeitas só quando algo muda
  let sombrasSujas = true;
  const marcarSombras = () => { sombrasSujas = true; };

  const lampadas = [];   // { uid, nome, origem: 'fixa' | 'objeto', ref, base: {lumens, kelvin}, estado: {ligada, lumens, kelvin, dimmer}, luzes: [{luz, spec, frac}], emissores: [mat] }
  let seq = 0, sel = null, noite = false, sujo = true, redistribuir = true;
  const cfg = { auto: true, ev: 0, falsa: false, deDia: false };  // deDia: lâmpadas acesas também de dia
  const acesa = (lp) => lp.estado.ligada && lp.estado.dimmer > 0 && (noite || cfg.deDia);

  // ---- cômodos (para a luz rebatida e a tabela)
  const salas = Object.entries(geo.comodos).map(([k, [x0, y0, x1, y1]]) => {
    const w = x1 - x0, d = y1 - y0, Af = w * d, Aw = 2 * (w + d) * H;
    const rhoPiso = k === 'banheiro' ? 0.7 : 0.3;  // cerâmica branca; vinílico greige
    const rhoParede = k === 'varanda' ? 0.5 : 0.75;  // varanda: um lado aberto (fachada)
    return { k, box: [x0, y0, x1, y1], A: 2 * Af + Aw, Af, rho: (Af * rhoPiso + Af * 0.85 + Aw * rhoParede) / (2 * Af + Aw), Ei: new THREE.Vector3(), media: 0, minimo: 0 };
  });
  salas.forEach((s, i) => { if (i < MAX_SALAS) U.hswSala.value[i].set(s.box[0], s.box[1], s.box[2], s.box[3]); });
  const salaEm = (x, z, folga = 0) => salas.find((s) => x >= s.box[0] - folga && x <= s.box[2] + folga && z >= s.box[1] - folga && z <= s.box[3] + folga);
  const salaMaisPerto = (x, z) => salaEm(x, z) ?? salaEm(x, z, 0.2) ?? salas.reduce((a, s) => {
    const dx = Math.max(s.box[0] - x, 0, x - s.box[2]), dz = Math.max(s.box[1] - z, 0, z - s.box[3]);
    const dd = dx * dx + dz * dz; return !a || dd < a[1] ? [s, dd] : a;
  }, null)[0];
  // aberturas entre cômodos (ou para fora): por onde a luz rebatida passa
  const vaos = [];
  for (const [nome, a] of Object.entries(geo.aberturas)) {
    if (a.tipo === 'vazio') continue;
    // o vão liga os cômodos dos dois lados da parede: estica a caixa no sentido da espessura e vê quem ela toca
    const [x0, y0, x1, y1] = a.box, fino = x1 - x0 < y1 - y0, ex = fino ? 0.3 : -0.02, ey = fino ? -0.02 : 0.3;
    const viz = salas.filter((s) => x1 + ex > s.box[0] && x0 - ex < s.box[2] && y1 + ey > s.box[1] && y0 - ey < s.box[3]);
    const area = Math.max(x1 - x0, y1 - y0) * ((a.topo ?? 2.1) - (a.peitoril ?? 0));
    const ps = portas.filter((p) => p.nome.startsWith(nome));
    if (viz.length >= 1) vaos.push({ nome, a: viz[0], b: viz[1] ?? null, area, portas: ps });
  }
  for (const j of geo.janelas ?? []) {
    const [x0, y0, x1, y1] = j.box, s = salaMaisPerto((x0 + x1) / 2, (y0 + y1) / 2);
    vaos.push({ nome: j.nome, a: s, b: null, area: Math.max(x1 - x0, y1 - y0) * (j.topo - j.peitoril) * 0.5, portas: [] });
  }

  // ---- criar luzes de uma lâmpada
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  function criarLuz(spec, pai) {
    let l;
    if (spec.tipo === 'spot') {
      l = new THREE.SpotLight('#ffffff', 0, 0, Math.min(89.5, (spec.angulo ?? 60) / 2) * RAD, spec.penumbra ?? 0.5, 2);
      const d = new THREE.Vector3().fromArray(spec.dir ?? [0, -1, 0]).normalize();
      l.target.position.fromArray(spec.pos).add(d); pai.add(l.target);
      l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.015;
    } else {
      l = new THREE.PointLight('#ffffff', 0, 0, 2);
      l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.002; l.shadow.normalBias = 0.02;
    }
    l.position.fromArray(spec.pos);
    l.shadow.camera.near = 0.03; l.shadow.camera.far = 14; l.shadow.radius = 3;
    l.castShadow = false; l.name = 'Luz_fisica';
    pai.add(l);
    return l;
  }
  // ângulo sólido do facho (para converter lúmens em candelas)
  function anguloSolido(spec) {
    if (spec.tipo === 'ponto') return 4 * Math.PI;
    if (spec.tipo === 'hemisferio') return 2 * Math.PI;  // a metade de cima fica bloqueada pela própria luminária
    const meio = Math.min(89.5, (spec.angulo ?? 60) / 2) * RAD, ef = meio * (1 - (spec.penumbra ?? 0.5) / 2);
    return 2 * Math.PI * (1 - Math.cos(ef));
  }
  function novaLampada({ nome, origem, ref, pai, specs, emissores = [], estado = {} }) {
    const total = specs.reduce((a, s) => a + (s.lumens ?? 0), 0) || 800;
    const base = { lumens: total, kelvin: specs[0]?.kelvin ?? 3000 };
    const lp = {
      uid: ++seq, nome, origem, ref, base, emissores,
      estado: { ligada: true, lumens: base.lumens, kelvin: base.kelvin, dimmer: 1, ...estado },
      luzes: specs.map((s) => ({ spec: s, frac: (s.lumens ?? total / specs.length) / total, luz: criarLuz(s, pai) })),
    };
    lampadas.push(lp); aplicarEstado(lp);
    return lp;
  }
  function aplicarEstado(lp) {
    const e = lp.estado, cor = corVista(e.kelvin, noite ? 3500 : 6000), on = acesa(lp);
    for (const x of lp.luzes) {
      x.luz.color.copy(cor);
      x.luz.intensity = on ? (e.lumens * e.dimmer * x.frac) / anguloSolido(x.spec) : 0;  // candelas
    }
    for (const m of lp.emissores) m.emissive.copy(cor).convertLinearToSRGB();
    sujo = true; marcarSombras(); redistribuir = true;
  }

  // ---- luminárias do apartamento (plafons e luz do ventilador, vindas da planta)
  const DESCR = { sala: 'Plafon da sala', cozinha: 'Plafon da cozinha', banheiro: 'Plafon do banheiro', hall: 'Plafon do hall', quarto: 'Luz do ventilador (quarto)', varanda: 'Plafon da varanda' };
  geo.luzes.forEach((p, i) => {
    const fan = p.tipo === 'fan', s = salaMaisPerto(p.x, p.y);
    const malhaLuz = modelo.getObjectByName(fan ? 'Teto_ventilador_luz' : `Teto_plafon_${i}`);
    const emissores = [];
    if (malhaLuz) {
      malhaLuz.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissiveIntensity = 0; emissores.push(o.material); } });
    }
    // plafon: luz logo abaixo do disco (que bloqueia a metade de cima); ventilador: abaixo do globo
    const y = fan ? 2.155 : H - 0.075;
    novaLampada({
      nome: DESCR[s.k] ?? `Ponto de luz ${i + 1}`, origem: 'fixa', ref: `Luz_${i}`, pai: scene, emissores,
      specs: [{ tipo: 'hemisferio', pos: [p.x, y, p.y], lumens: 806, kelvin: 3000 }],
    });
  });

  // ---- luminárias colocadas pelo menu Objetos (hooks chamados por objetos.js)
  function aoAdicionar(c, item, estado) {
    const specs = item.luz ?? [];
    if (!specs.length) return;
    const emissores = [];
    c.obj.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const novos = mats.map((m) => {
        if (!/^emissor/i.test(m.name ?? '')) return m;
        const n = m.clone(); n.userData.fatorBrilho = /cupula/i.test(m.name) ? 0.12 : 1; emissores.push(n); return n;
      });
      o.material = Array.isArray(o.material) ? novos : novos[0];
      // a própria luminária não faz sombra da sua luz (a lâmpada fica dentro dela); o disco do plafon, sim
      o.castShadow = o.name === 'Bloqueia';
    });
    c.lampada = novaLampada({ nome: item.nome, origem: 'objeto', ref: c, pai: c.obj, specs, emissores, estado });
    listar();
  }
  function aoRemover(c) {
    const lp = c.lampada; if (!lp) return;
    for (const x of lp.luzes) { x.luz.parent?.remove(x.luz); x.luz.target?.parent?.remove(x.luz.target); x.luz.dispose(); }
    lampadas.splice(lampadas.indexOf(lp), 1);
    if (sel === lp) sel = null;
    sujo = true; marcarSombras(); listar();
  }
  const dadosLampada = (lp) => {
    const e = lp.estado, d = {};
    if (!e.ligada) d.ligada = false;
    if (e.lumens !== lp.base.lumens) d.lumens = Math.round(e.lumens);
    if (e.kelvin !== lp.base.kelvin) d.kelvin = Math.round(e.kelvin);
    if (e.dimmer !== 1) d.dimmer = +e.dimmer.toFixed(2);
    return d;
  };
  const dados = (c) => (c.lampada ? dadosLampada(c.lampada) : undefined);
  const arranjoExtra = () => {
    const fixas = {};
    for (const lp of lampadas) if (lp.origem === 'fixa') { const d = dadosLampada(lp); if (Object.keys(d).length) fixas[lp.ref] = d; }
    return { fixas };
  };
  function aplicarExtra(x) {
    for (const lp of lampadas) if (lp.origem === 'fixa') {
      lp.estado = { ligada: true, lumens: lp.base.lumens, kelvin: lp.base.kelvin, dimmer: 1, ...(x?.fixas?.[lp.ref] ?? {}) };
      aplicarEstado(lp);
    }
    listar();
  }

  // ---- luz rebatida (método das cavidades / "radiosidade" simplificada por cômodo)
  // Cada cômodo recebe o fluxo das lâmpadas dentro dele. A cada rebatida, as superfícies devolvem ρ do que recebem;
  // a parte que bate nos vãos (portas abertas, vão sala-quarto) passa para o cômodo vizinho; janelas e a fachada
  // da varanda deixam a luz sair. O resultado é uma iluminância média (lux) somada à luz indireta das superfícies.
  const posLuz = (x) => x.luz.getWorldPosition(_v);
  function calcular() {
    const n = salas.length, fi = salas.map(() => new THREE.Vector3());
    for (const lp of lampadas) {
      const on = acesa(lp) ? lp.estado.lumens * lp.estado.dimmer : 0;
      if (!on) continue;
      for (const x of lp.luzes) {
        const p = posLuz(x), s = salaMaisPerto(p.x, p.z);
        const c = x.luz.color; fi[salas.indexOf(s)].add(new THREE.Vector3(c.r, c.g, c.b).multiplyScalar(on * x.frac));
      }
    }
    // frações de troca pelos vãos
    const troca = salas.map(() => []), perda = salas.map(() => 0);
    for (const v of vaos) {
      const aberto = v.portas.length ? v.portas.reduce((a, p) => a + p.t, 0) / v.portas.length : 1;
      const A = v.area * aberto; if (A <= 0) continue;
      const ia = salas.indexOf(v.a);
      if (v.b) { const ib = salas.indexOf(v.b); troca[ia].push([ib, A / v.a.A]); troca[ib].push([ia, A / v.b.A]); } else perda[ia] += A / v.a.A;
    }
    let inc = fi.map((v) => v.clone());
    const tot = salas.map(() => new THREE.Vector3());
    for (let it = 0; it < 14; it++) {
      const novo = salas.map(() => new THREE.Vector3());
      for (let i = 0; i < n; i++) {
        const R = inc[i].clone().multiplyScalar(salas[i].rho);
        const sai = troca[i].reduce((a, t) => a + t[1], 0) + perda[i];
        novo[i].addScaledVector(R, Math.max(0, 1 - sai));
        for (const [j, f] of troca[i]) novo[j].addScaledVector(R, f);
      }
      novo.forEach((v, i) => tot[i].add(v)); inc = novo;
    }
    salas.forEach((s, i) => {
      s.Ei.copy(tot[i]).multiplyScalar(1 / s.A);
      if (i < MAX_SALAS) U.hswSalaE.value[i].copy(s.Ei);
    });
    // média e mínimo no plano de trabalho (0,75 m), em grade de 25 cm: direta das luzes do cômodo + rebatida
    for (const s of salas) {
      let soma = 0, min = Infinity, k = 0;
      const [x0, y0, x1, y1] = s.box, nx = Math.max(2, Math.round((x1 - x0) / 0.25)), nz = Math.max(2, Math.round((y1 - y0) / 0.25));
      const Ei = 0.2126 * s.Ei.x + 0.7152 * s.Ei.y + 0.0722 * s.Ei.z;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        _w.set(x0 + ((a + 0.5) * (x1 - x0)) / nx, PLANO_TRABALHO, y0 + ((b + 0.5) * (y1 - y0)) / nz);
        const E = Ei + direta(_w, new THREE.Vector3(0, 1, 0), s);
        soma += E; min = Math.min(min, E); k++;
      }
      s.media = soma / k; s.minimo = min;
    }
    sujo = false;
    atualizarTabela();
  }
  // iluminância direta num ponto (lux), das luzes de um cômodo (sem testar obstáculos) ou de todas (com teste)
  const _l = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3();
  function contribuicao(x, p, n) {
    const L = _l.copy(posLuz(x)).sub(p), d2 = Math.max(L.lengthSq(), 1e-4); L.normalize();
    const cosN = n.dot(L); if (cosN <= 0) return 0;
    let I = x.luz.intensity;
    if (x.luz.isSpotLight) {
      x.luz.target.getWorldPosition(_t); _d.copy(_t).sub(_v.copy(posLuz(x))).normalize();
      const c = -L.dot(_d), cc = Math.cos(x.luz.angle), pc = Math.cos(x.luz.angle * (1 - x.luz.penumbra));
      const t = Math.max(0, Math.min(1, (c - cc) / Math.max(1e-4, pc - cc))); I *= t * t * (3 - 2 * t);
    } else if (x.spec.tipo === 'hemisferio' && L.y < 0.02) return 0;  // nada acima da luminária
    const Y = 0.2126 * x.luz.color.r + 0.7152 * x.luz.color.g + 0.0722 * x.luz.color.b;
    return (I * Y * cosN) / d2;
  }
  function direta(p, n, sala) {
    let E = 0;
    for (const lp of lampadas) for (const x of lp.luzes) {
      if (!x.luz.intensity) continue;
      const q = posLuz(x); if (salaMaisPerto(q.x, q.z) !== sala) continue;
      E += contribuicao(x, p, n);
    }
    return E;
  }

  // ---- medidor de lux (centro da tela)
  const ray = new THREE.Raycaster(), alvo = new THREE.Vector2(0, 0);
  const visivel = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  function malhasCena() {
    const ms = []; scene.traverse((o) => { if (o.isMesh && visivel(o) && !o.material.transparent && !/^(Fundo|Ceu)/.test(o.name) && o.geometry.type !== 'SphereGeometry' || (o.isMesh && o.userData.objeto && visivel(o))) ms.push(o); });
    return ms;
  }
  let medida = null;
  function medir() {
    ray.setFromCamera(alvo, camera); ray.far = 30;
    const ms = malhasCena();
    const h = ray.intersectObjects(ms, false).find((x) => x.face && x.object.name !== 'Ceu');
    if (!h) { medida = null; return; }
    const p = h.point, n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    if (n.dot(ray.ray.direction) > 0) n.negate();
    const s = salaMaisPerto(p.x, p.z);
    let E = 0;
    const o = _t.copy(p).addScaledVector(n, 0.01);
    for (const lp of lampadas) for (const x of lp.luzes) {
      if (!x.luz.intensity) continue;
      const c = contribuicao(x, p, n); if (c < 0.05) continue;
      // obstáculo entre o ponto e a lâmpada? (a própria luminária não conta)
      const q = posLuz(x).clone(), dir = q.clone().sub(o), dist = dir.length(); dir.normalize();
      ray.set(o, dir); ray.far = dist - 0.06;
      const bloq = ray.intersectObjects(ms, false).some((b) => !(lp.origem === 'objeto' && eDe(b.object, lp.ref.obj)) && !/^Teto_(plafon|ventilador_luz)/.test(b.object.name));
      if (!bloq) E += c;
    }
    const Ei = s ? 0.2126 * s.Ei.x + 0.7152 * s.Ei.y + 0.0722 * s.Ei.z : 0;
    const dentro = s && p.x >= s.box[0] - 0.05 && p.x <= s.box[2] + 0.05 && p.z >= s.box[1] - 0.05 && p.z <= s.box[3] + 0.05;
    medida = { lux: E + (dentro ? Ei : 0), direta: E, rebatida: dentro ? Ei : 0, sala: s, altura: p.y, horizontal: Math.abs(n.y) > 0.8 };
  }
  const eDe = (o, raiz) => { for (let p = o; p; p = p.parent) if (p === raiz) return true; return false; };

  // ---- sombras: as luzes ligadas mais perto de você (no mesmo cômodo primeiro)
  let chaveSombras = '';
  function distribuirSombras() {
    const cam = camera.position, sc = salaMaisPerto(cam.x, cam.z);
    const cand = [];
    for (const lp of lampadas) for (const x of lp.luzes) {
      x.luz.castShadow = false;
      if (!x.luz.intensity || x.spec.sombra === false) continue;
      const p = posLuz(x);
      cand.push([x, (salaMaisPerto(p.x, p.z) === sc ? 0 : 100) + p.distanceTo(cam)]);
    }
    cand.sort((a, b) => a[1] - b[1]);
    const escolhidas = getModo() === 'maquete' ? cand.slice(0, MAX_SOMBRAS) : cand.slice(0, MAX_SOMBRAS);
    escolhidas.forEach(([x]) => { x.luz.castShadow = true; });
    const k = escolhidas.map(([x]) => x.luz.id).join(',');
    if (k !== chaveSombras) { chaveSombras = k; marcarSombras(); }
  }

  // ---- exposição (olho)
  let exposicao = EXPOSICAO_DIA;
  function exposicaoAlvo() {
    if (!noite) {
      // de dia o olho (e a câmera do celular) também se adapta: longe da varanda a luz é menor, mas a parede
      // continua parecendo branca. Fator por cômodo, calibrado nas fotos de 19/12/2026; na maquete, 1.
      const c = !cfg.auto || getModo() === 'maquete' ? null : salaEm(camera.position.x, camera.position.z, 0.1);
      return EXPOSICAO_DIA * (c ? (OLHO_DIA[c.k] ?? 1) : 1) * 2 ** cfg.ev;
    }
    if (!cfg.auto) return EXPOSICAO_DIA * (E_REF / 150) * 2 ** cfg.ev;  // fixa: calibrada para um cômodo de 150 lux
    const cam = camera.position, s = getModo() === 'maquete' ? null : salaEm(cam.x, cam.z, 0.1);
    const E = s ? s.media : salas.reduce((a, x) => a + x.media * x.Af, 0) / salas.reduce((a, x) => a + x.Af, 0);
    // o olho não compensa tudo: um cômodo com metade da luz ainda parece mais escuro
    const Eef = E_REF ** 0.4 * Math.max(3, E) ** 0.6;
    return EXPOSICAO_DIA * (E_REF / Eef) * 2 ** cfg.ev;
  }

  // ---- mudanças na cena que pedem sombra nova (objetos movidos, portas)
  let assinatura = '';
  function verificarMudancas() {
    const g = scene.getObjectByName('Objetos_Gustavo');
    let s = 0; g?.children.forEach((o, i) => { const e = o.matrixWorld.elements; s += (i + 1) * (e[12] * 3.1 + e[13] * 5.7 + e[14] * 7.3 + e[0] + e[2] + e[5] * 1.3); });
    const p = portas.reduce((a, q, i) => a + (i + 1) * q.t, 0);
    const k = `${(g?.children.length ?? 0)}|${s.toFixed(4)}|${p.toFixed(3)}`;
    if (k !== assinatura) { assinatura = k; sujo = true; marcarSombras(); }
  }

  // ---------------------------------------------------------------- painel
  const painel = $('painel-luz'), lista = $('luz-lista'), ed = $('luz-editor');
  function listar() {
    if (!lista) return;
    lista.innerHTML = '';
    const grupos = new Map();
    for (const lp of lampadas) {
      const p = posLuz(lp.luzes[0]), s = salaMaisPerto(p.x, p.z);
      if (!grupos.has(s.k)) grupos.set(s.k, []);
      grupos.get(s.k).push(lp);
    }
    for (const [k, lps] of [...grupos].sort((a, b) => Object.keys(NOMES).indexOf(a[0]) - Object.keys(NOMES).indexOf(b[0]))) {
      const h = document.createElement('div'); h.className = 'luz-grupo'; h.textContent = NOMES[k] ?? k; lista.appendChild(h);
      for (const lp of lps) {
        const l = document.createElement('div'); l.className = 'luz-item'; l.classList.toggle('ativo', lp === sel);
        const chk = document.createElement('input'); chk.type = 'checkbox'; chk.checked = lp.estado.ligada; chk.title = 'Ligar / desligar';
        chk.onchange = () => { lp.estado.ligada = chk.checked; aplicarEstado(lp); salvar(); atualizarEditor(); };
        const b = document.createElement('button'); b.className = 'luz-nome';
        b.innerHTML = `<span class="luz-bolinha" style="background:${'#' + corKelvin(lp.estado.kelvin).convertLinearToSRGB().multiplyScalar(0.8).getHexString()}"></span>${lp.nome}<small>${Math.round(lp.estado.lumens * lp.estado.dimmer)} lm · ${lp.estado.kelvin} K</small>`;
        b.onclick = () => { sel = sel === lp ? null : lp; listar(); atualizarEditor(); };
        l.append(chk, b); lista.appendChild(l);
      }
    }
  }
  const campo = (id) => $(id);
  function atualizarEditor() {
    if (!ed) return;
    ed.classList.toggle('oculto', !sel);
    if (!sel) return;
    const e = sel.estado;
    $('luz-ed-nome').textContent = sel.nome;
    campo('luz-ligada').checked = e.ligada;
    campo('luz-lumens').value = Math.round(e.lumens); if (document.activeElement !== campo('luz-lumens-n')) campo('luz-lumens-n').value = Math.round(e.lumens);
    campo('luz-dimmer').value = Math.round(e.dimmer * 100); $('luz-dimmer-txt').textContent = `${Math.round(e.dimmer * 100)}%`;
    campo('luz-kelvin').value = e.kelvin; $('luz-kelvin-txt').textContent = `${e.kelvin} K · ${nomeK(e.kelvin)}`;
    const watts = (e.lumens / 100).toFixed(1).replace('.', ',');
    $('luz-equiv').textContent = `≈ ${watts} W em LED (≈ 100 lm/W); uma incandescente de ${Math.round(e.lumens / 12)} W daria a mesma luz.`;
    $('luz-objeto').classList.toggle('oculto', sel.origem !== 'objeto');
  }
  const nomeK = (K) => (K <= 2800 ? 'branco quente (amarelada)' : K <= 3500 ? 'branco quente' : K <= 4500 ? 'branco neutro' : 'branco frio (azulada)');
  const mudar = (fn) => () => { if (!sel) return; fn(sel.estado); aplicarEstado(sel); salvar(); atualizarEditor(); listar(); };
  if (ed) {
    campo('luz-ligada').onchange = mudar((e) => { e.ligada = campo('luz-ligada').checked; });
    campo('luz-lumens').oninput = mudar((e) => { e.lumens = Number(campo('luz-lumens').value); });
    campo('luz-lumens-n').onchange = mudar((e) => { e.lumens = Math.max(10, Math.min(10000, Number(campo('luz-lumens-n').value) || e.lumens)); });
    campo('luz-dimmer').oninput = mudar((e) => { e.dimmer = Number(campo('luz-dimmer').value) / 100; });
    campo('luz-kelvin').oninput = mudar((e) => { e.kelvin = Number(campo('luz-kelvin').value); });
    for (const b of document.querySelectorAll('[data-lm]')) b.onclick = mudar((e) => { e.lumens = Number(b.dataset.lm); });
    for (const b of document.querySelectorAll('[data-k]')) b.onclick = mudar((e) => { e.kelvin = Number(b.dataset.k); });
    $('luz-original').onclick = mudar((e) => { Object.assign(e, { lumens: sel.base.lumens, kelvin: sel.base.kelvin, dimmer: 1, ligada: true }); });
    $('luz-mover').onclick = () => { if (sel?.origem === 'objeto' && objetos) { objetos.alternarPainel(true); objetos.selecionar(sel.ref); alternarPainel(false); } };
    $('luz-remover').onclick = () => { if (sel?.origem === 'objeto' && objetos) objetos.remover(sel.ref); };
  }
  function atualizarTabela() {
    const t = $('luz-tabela'); if (!t) return;
    t.innerHTML = '<tr><th>Cômodo</th><th>Média</th><th>Mín.</th><th>Indicado</th></tr>' + salas.map((s) => {
      const [rec, obs] = RECOMENDADO[s.k] ?? [100, ''];
      const st = s.media >= rec ? 'ok' : s.media >= rec * 0.6 ? 'quase' : 'baixo';
      return `<tr class="${st}" title="${obs}"><td>${NOMES[s.k] ?? s.k}</td><td>${fmt(s.media)} lx</td><td>${fmt(s.minimo)}</td><td>${rec} lx <small>${obs}</small></td></tr>`;
    }).join('');
  }
  // legenda do mapa de lux
  const leg = $('luz-legenda');
  if (leg) leg.innerHTML = ESCALA_FALSA.map(([l, c]) => `<span style="background:${c}"><b>${l}${l === 1000 ? '+' : ''}</b></span>`).join('');
  let objetos = null, salvarCb = () => {};
  const salvar = () => salvarCb();
  function alternarPainel(v = painel.classList.contains('oculto')) {
    painel.classList.toggle('oculto', !v); $('bt-luz').classList.toggle('ativo', v);
    $('medidor').classList.toggle('oculto', !v);
    if (v) { $('ajuda').classList.add('oculto'); $('painel-objetos')?.classList.add('oculto'); $('bt-objetos')?.classList.remove('ativo'); listar(); atualizarEditor(); atualizarTabela(); }
  }
  if (painel) {
    $('luz-fechar').onclick = () => alternarPainel(false);
    $('luz-auto').onchange = (e) => { cfg.auto = e.target.checked; };
    $('luz-ev').oninput = (e) => { cfg.ev = Number(e.target.value); $('luz-ev-txt').textContent = `${cfg.ev > 0 ? '+' : ''}${fmt(cfg.ev, 1)}`; };
    $('luz-falsa').onchange = (e) => definirFalsa(e.target.checked);
    $('luz-dedia').onchange = (e) => { cfg.deDia = e.target.checked; lampadas.forEach(aplicarEstado); distribuirSombras(); };
    $('luz-todas-on').onclick = () => { lampadas.forEach((lp) => { lp.estado.ligada = true; aplicarEstado(lp); }); salvar(); listar(); atualizarEditor(); };
    $('luz-todas-off').onclick = () => { lampadas.forEach((lp) => { lp.estado.ligada = false; aplicarEstado(lp); }); salvar(); listar(); atualizarEditor(); };
  }
  function definirFalsa(v) {
    cfg.falsa = v; U.hswFalsa.value = v ? 1 : 0; $('luz-legenda')?.classList.toggle('oculto', !v);
    if ($('luz-falsa')) $('luz-falsa').checked = v;
  }

  // ---------------------------------------------------------------- laço (chamado pelo app a cada quadro)
  let tMedir = 0, tVerif = 0, tVarrer = 0, salaCam = null;
  function atualizar(dt) {
    tVerif += dt; tMedir += dt; tVarrer += dt;
    if (tVarrer > 1) { tVarrer = 0; scene.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => prepararMaterial(m)); }); }
    if (tVerif > 0.2) { tVerif = 0; verificarMudancas(); }
    if (sujo) calcular();
    const sc = salaMaisPerto(camera.position.x, camera.position.z);
    if (sc !== salaCam || redistribuir) { salaCam = sc; redistribuir = false; distribuirSombras(); }
    // exposição: o olho leva ~1 s para se adaptar
    const alvoE = exposicaoAlvo();
    exposicao = Math.exp(Math.log(exposicao) + (Math.log(alvoE) - Math.log(exposicao)) * Math.min(1, dt * 2.5));
    renderer.toneMappingExposure = exposicao;
    // lâmpadas acesas brilham (o brilho acompanha a exposição para a lâmpada sempre parecer acesa)
    for (const lp of lampadas) {
      const on = acesa(lp) ? lp.estado.dimmer : 0;
      for (const m of lp.emissores) m.emissiveIntensity = on * (m.userData.fatorBrilho ?? 1) * (3 / exposicao) * (0.4 + 0.6 * Math.min(1, lp.estado.lumens / 800));
    }
    if (sombrasSujas) { renderer.shadowMap.needsUpdate = true; sombrasSujas = false; }
    if (!painel.classList.contains('oculto') && tMedir > 0.35) {
      tMedir = 0; medir();
      const el = $('medidor-txt');
      if (medida) {
        el.innerHTML = `<b>${fmt(medida.lux)} lux</b> ${noite ? '' : '<small>(só a luz das lâmpadas; o sol e o céu não entram na conta)</small>'}<small>${medida.horizontal ? 'superfície horizontal' : 'parede / superfície vertical'} a ${fmt(medida.altura, 2)} m · direta ${fmt(medida.direta)} + rebatida ${fmt(medida.rebatida)}</small>`;
      } else el.textContent = '—';
    }
  }
  function definirNoite(v) {
    noite = v; lampadas.forEach(aplicarEstado); distribuirSombras(); listar();
    $('luz-dedia-linha')?.classList.toggle('oculto', noite);
  }

  listar(); atualizarTabela(); definirFalsa(false);
  return {
    lampadas, salas, vaos, calcular, catalogo: LUMINARIAS, aoAdicionar, aoRemover, dados, arranjoExtra, aplicarExtra, atualizar, marcarSombras, definirNoite,
    alternarPainel, definirFalsa, medir: () => { medir(); return medida; }, cfg,
    conectar(o) {
      objetos = o; salvarCb = () => o.salvar();
      const box = $('luz-novos'); if (!box) return;
      box.innerHTML = '';
      for (const it of LUMINARIAS) {
        const b = document.createElement('button'); b.className = 'luz-novo';
        const lm = it.luz.reduce((a, x) => a + x.lumens, 0);
        b.title = `${it.nome}: ${lm} lm, ${it.luz[0].kelvin} K`;
        b.innerHTML = `<b>${it.icone}</b><span>${it.nome}</span><small>${lm} lm</small>`;
        b.onclick = async () => {
          b.disabled = true;
          const c = await o.colocarNovo(it.id);
          b.disabled = false;
          if (c?.lampada) { sel = c.lampada; listar(); atualizarEditor(); }
        };
        box.appendChild(b);
      }
    },
    get exposicao() { return exposicao; },
    get falsa() { return cfg.falsa; },
  };
}
