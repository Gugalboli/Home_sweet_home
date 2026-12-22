// Visualizador 3D do apartamento — anda em primeira pessoa ou vê como maquete.
// O modelo (modelo/apartamento.glb) e os JSONs vêm de scripts/gerar_modelo_3d.py.
// Eixos: three.js x = leste, z = sul (= y da planta), y = altura.
import * as THREE from 'three';
import { pedirQuadro, precisaDesenhar } from './quadro.js';  // desenho sob demanda (primeiro: instala os gatilhos)
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { iniciarObjetos } from './objetos.js';
import { iniciarDesign } from './design.js';
import { iniciarLuzes, prepararMaterial, ESCALA_DIA } from './luzes.js';
import { iniciarVisual, ambienteSuave } from './visual.js';
import { iniciarPintura } from './pintura.js';
import { iniciarFoto } from './foto.js';
import { iniciarVento } from './vento.js';
import { iniciarTrena } from './trena.js';

const ALTURA_OLHO = 1.60, RAIO = 0.22, VEL = 1.6, VEL_CORRER = 3.2;
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- cena
const canvas = $('cena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;  // preserva o branco das paredes
renderer.toneMappingExposure = 1.05 / ESCALA_DIA;  // a cena está em lux (ver luzes.js); a exposição faz o papel do olho

const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe3f3');
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 100);
camera.rotation.order = 'YXZ';

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;  // no three r187 o PCF já é suave (o PCFSoft foi removido)
// Iluminação:
//  - luz indireta (céu de dia / lâmpadas à noite) "assada" no Blender em cada vértice (COLOR_0 e _noite),
//    aplicada só à parcela indireta pelo shader de luzAssada() -> cantos e fundo do apartamento mais escuros;
//  - sol em tempo real, com sombras, posicionado pela hora e pela estação (Rio de Janeiro);
//  - luz difusa do dia em degradê (claro de cima, greige rebatido do piso por baixo), multiplicada pela luz assada;
//  - reflexos suaves (metais, vidro, azulejo) por um ambiente de estúdio difuso (visual.js), que ilumina igual
//    as paredes viradas para lados diferentes: o branco não muda de tom de uma parede para a outra;
//  - acabamento da imagem (oclusão de ambiente, brilho nas janelas, antisserrilhado, revelação): visual.js;
//  - luminárias com luz física (lúmens, cor, sombras) e luz rebatida por cômodo: site/luzes.js.
// O sol e o céu foram ajustados no olho; ESCALA_DIA os põe em lux, na mesma escala das lâmpadas.
scene.environment = ambienteSuave(renderer);
const AMB = { env: 0.30, luz: 2.45 };  // intensidades do dia (× ESCALA_DIA)
scene.environmentIntensity = AMB.env * ESCALA_DIA;
// céu (em cima) e piso greige (embaixo): o teto fica um pouco mais cinza que as paredes, como nas fotos
const ambiente = new THREE.HemisphereLight('#ffffff', '#e4e0d9', AMB.luz * ESCALA_DIA);
const sol = new THREE.DirectionalLight('#fff1dc', 3.0 * ESCALA_DIA);
sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
Object.assign(sol.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 40 });
sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.02;
sol.target.position.set(1.4, 0, 5.3);
scene.add(ambiente, sol, sol.target);
let noite = false, luzes = null, visual = null, ceuVaranda = null, vento = null, trena = null;
// a varanda aponta para ~125° (entre leste e sudeste): prédio na curva da praça, virado para o parquinho
// (OpenStreetMap + Gustavo, 15/12/2026). No modelo, o "norte" da planta é a direção da fachada.
const LAT = -22.97, FACHADA_AZ = 125;
const CEU_VARANDA_CD = 55;  // claridade da varanda (candelas ÷ ESCALA_DIA)
const solCfg = { hora: 9, estacao: 'verao' };
function posicionarSol() {
  const r = Math.PI / 180, dec = (solCfg.estacao === 'verao' ? -23.3 : 23.3) * r, lat = LAT * r, H = 15 * (solCfg.hora - 12) * r;
  const sinE = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), e = Math.asin(sinE);
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H)) - FACHADA_AZ * r;
  const d = new THREE.Vector3(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e));
  sol.position.copy(sol.target.position).addScaledVector(d, 20);
  sol.intensity = noite ? 0 : 3.0 * ESCALA_DIA * Math.max(0, Math.min(1, sinE * 4));
  if (ceuVaranda) ceuVaranda.intensity = noite ? 0 : CEU_VARANDA_CD * ESCALA_DIA * (0.55 + 0.45 * Math.max(0, Math.min(1, sinE * 2)));
  sol.shadow.camera.updateProjectionMatrix();
  luzes?.marcarSombras();
}
posicionarSol();

// ---------------------------------------------------------------- dados
const [geo, mats] = await Promise.all([
  fetch('modelo/planta_geometria.json').then((r) => r.json()),
  fetch('modelo/planta_materiais.json').then((r) => r.json()),
]);
// claridade da varanda: o céu inteiro visto pela fachada aberta entra pela porta da varanda e lava o piso e as
// paredes do quarto (fotos de 19/12/2026). Um spot largo e muito suave, com sombra (não atravessa paredes),
// do alto da varanda para dentro; some à noite e enfraquece com o sol baixo.
const pv = geo.aberturas.porta_varanda?.box ?? [1.0, 2.1, 2.4, 2.25];
ceuVaranda = new THREE.SpotLight('#f4f8ff', 0, 0, 55 * Math.PI / 180, 1, 2);
ceuVaranda.position.set((pv[0] + pv[2]) / 2, 2.6, -2.2);  // fora da fachada: a luz cai devagar, como a do céu
ceuVaranda.target.position.set((pv[0] + pv[2]) / 2 - 0.2, 0.2, pv[3] + 3.0);
ceuVaranda.castShadow = true;
ceuVaranda.shadow.mapSize.set(1024, 1024); ceuVaranda.shadow.radius = 6;
ceuVaranda.shadow.bias = -0.0005; ceuVaranda.shadow.normalBias = 0.03;
Object.assign(ceuVaranda.shadow.camera, { near: 0.1, far: 14 });

scene.add(ceuVaranda, ceuVaranda.target);
posicionarSol();
const NOMES = { quarto: 'Quarto', sala: 'Sala', hall: 'Hall', cozinha: 'Cozinha', banheiro: 'Banheiro', varanda: 'Varanda' };
const fmt = (v) => v.toFixed(2).replace('.', ',');
function comodoEm(x, z) {
  for (const [k, [x0, y0, x1, y1]] of Object.entries(geo.comodos)) if (x >= x0 && x <= x1 && z >= y0 && z <= y1) return k;
  return null;
}
// pontos de partida: [x, z, direção (rad; 0 = norte, -π/2 = leste), inclinação]
// (calculados a partir dos cômodos de planta_geometria.json, para acompanhar mudanças de medida)
const C = geo.comodos, PB = geo.aberturas.porta_banheiro.box;
const PONTOS = {
  hall: [(C.hall[0] + C.hall[2]) / 2, C.hall[3] - 0.28, 0, -0.05],
  sala: [C.sala[0] + 0.56 * (C.sala[2] - C.sala[0]), C.sala[3] - 0.23, 0.15, -0.05],
  quarto: [C.quarto[0] + 0.49 * (C.quarto[2] - C.quarto[0]), C.quarto[3] - 0.35, 0, -0.05],
  varanda: [(C.varanda[0] + C.varanda[2]) / 2 + 0.03, C.varanda[3] - 0.2, 0, -0.1],
  banheiro: [(PB[0] + PB[2]) / 2, C.banheiro[3] - 0.15, 0.2, -0.2],
  cozinha: [C.cozinha[0] - 0.40, C.cozinha[1] + 0.40, -Math.PI / 2 - 0.3, -0.3],  // cozinha: vista da porta, como a foto 09
};

// ---------------------------------------------------------------- modelo
// a revelação (visual.js) escurece um pouco os meios-tons: as árvores pintadas compensam, para a vista seguir clara
const BRILHO_ARVORES = 1.15;
const colisores = [], tetos = [], fundo = [], geomNoite = [], matsArvores = [];
// a cor por vértice é irradiância (luz), não cor: multiplica só a luz indireta, não a textura nem o sol
// (o shader fica em luzes.js, junto com a luz rebatida das lâmpadas e o mapa de lux)
function luzAssada(m, g) {
  if (g.attributes._noite) geomNoite.push(g);
  prepararMaterial(m, true);
}
const raiz = (o, pref) => { for (let p = o; p; p = p.parent) if (pref.some((s) => p.name.startsWith(s))) return true; return false; };
const carregador = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await carregador.loadAsync(`modelo/apartamento.glb?v=${geo.versao}`, (e) => {
  if (e.total) $('progresso').style.width = `${(100 * e.loaded) / e.total}%`;
});
scene.add(gltf.scene);
gltf.scene.traverse((o) => {
  if (o.isMesh) {
    const m = o.material;
    if (raiz(o, ['Fundo_arvores'])) {  // árvores pintadas: cor como na pintura, sem luz da cena
      o.material = new THREE.MeshBasicMaterial({ map: m.map, alphaTest: 0.5, side: THREE.DoubleSide });
      o.material.color.setScalar(BRILHO_ARVORES * ESCALA_DIA);
      matsArvores.push(o.material); fundo.push(o); return;
    }
    if (m.transparent) m.depthWrite = false;
    o.receiveShadow = true;
    o.castShadow = !m.transparent && !raiz(o, ['Fundo']);
    m.shadowSide = THREE.DoubleSide;  // teto e pisos têm uma face só: precisam bloquear o sol dos dois lados
    if (m.vertexColors) luzAssada(m, o.geometry); else prepararMaterial(m);
    if (m.map) m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (raiz(o, ['Teto', 'Entorno_corredor_teto'])) tetos.push(o);
    if (raiz(o, ['Fundo', 'Entorno_corredor_parede'])) fundo.push(o);
    if (raiz(o, ['Parede', 'Movel', 'Porta', 'Parapeito', 'Box', 'Entorno_corredor_parede'])) colisores.push(o);
  }
});
$('carregando').classList.add('oculto');

// céu: cúpula com degradê (azul forte no alto, claro no horizonte, verde-escuro embaixo das copas) e nuvens de tempo bom
const ceuMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, toneMapped: false,
  uniforms: { noite: { value: 0 }, escala: { value: 1 } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float noite, escala; varying vec3 vP;
    float hswHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float hswRuido(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hswHash(i), hswHash(i + vec2(1, 0)), f.x), mix(hswHash(i + vec2(0, 1)), hswHash(i + vec2(1, 1)), f.x), f.y);
    }
    void main(){
      float h = vP.y;
      vec3 alto = vec3(0.22, 0.50, 0.86), hor = vec3(0.68, 0.82, 0.94), chao = vec3(0.16, 0.26, 0.15);
      vec3 c = h > 0.0 ? mix(hor, alto, pow(h, 0.55)) : mix(hor * 0.7, chao, clamp(-h * 6.0, 0.0, 1.0));
      // nuvens de tempo bom (cúmulos brancos, como nas fotos da varanda): ruído em camadas projetado no céu
      if (h > 0.0) {
        vec2 q = vP.xz / (h + 0.25) * 1.6;
        float n = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { n += a * hswRuido(q); q = q * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
        float nuvem = smoothstep(0.55, 0.78, n) * smoothstep(0.02, 0.18, h) * (1.0 - smoothstep(0.75, 0.98, h));
        c = mix(c, vec3(0.97, 0.98, 1.0) * (0.85 + 0.15 * n), nuvem * 0.9);
      }
      c = mix(c, vec3(0.03, 0.05, 0.09) + c * 0.06, noite);
      gl_FragColor = vec4(c * escala, 1.0);  // escala: no quadro HDR do pós-processamento, 1 / exposição
    }`,
});
const ceu = new THREE.Mesh(new THREE.SphereGeometry(85, 32, 16), ceuMat);
ceu.position.set(1.4, 0, 5.3); ceu.renderOrder = -1; scene.add(ceu); fundo.push(ceu);

// ---------------------------------------------------------------- portas (abrir e fechar)
// Cada porta gira no pivô da dobradiça (PortaPivo_<nome>, vindo do Blender). Começam abertas, como na planta.
// A porta sanfonada da varanda (folhas = 2) dobra a 2ª folha sobre a 1ª (pivô _b).
const RAD = Math.PI / 180, EIXO_Y = new THREE.Vector3(0, 1, 0), SANFONA = 170;
const portas = [];
for (const p of geo.portas) {
  const a = gltf.scene.getObjectByName(`PortaPivo_${p.nome}`); if (!a) continue;
  const d = ((((p.ang_fechada - p.ang_aberta) % 360) + 540) % 360) - 180;  // caminho mais curto, em graus da planta
  portas.push({ nome: p.nome, a, b: gltf.scene.getObjectByName(`PortaPivo_${p.nome}_b`), aberta: -p.ang_aberta * RAD, giro: -d * RAD, t: 1, alvo: 1 });
}
function posePorta(q) {
  const e = q.t * q.t * (3 - 2 * q.t);  // suaviza início e fim
  q.a.quaternion.setFromAxisAngle(EIXO_Y, q.aberta + (1 - e) * q.giro);
  if (q.b) q.b.quaternion.setFromAxisAngle(EIXO_Y, -SANFONA * RAD * e);
}
portas.forEach(posePorta);
function animarPortas(dt) {
  let mexeu = false;
  for (const q of portas) {
    if (q.t === q.alvo) continue;
    q.t = q.alvo > q.t ? Math.min(q.alvo, q.t + dt / 0.9) : Math.max(q.alvo, q.t - dt / 0.9);
    posePorta(q); mexeu = true;
  }
  if (mexeu) { pedirQuadro(0.1); luzes?.marcarSombras(); }  // porta girando: novos quadros e sombra refeita
  return mexeu;
}
const portaDe = (o) => { for (let p = o; p; p = p.parent) { const q = portas.find((x) => x.a === p); if (q) return q; } return null; };
// a porta da varanda é uma só (sanfonada + folha direita): clicar numa folha mexe nela só
function portaNaMira(ndcX, ndcY) {
  const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera); r.far = 4;
  const h = r.intersectObjects(colisores, false)[0];
  return h ? portaDe(h.object) : null;
}
function alternarPorta(q) { if (q) q.alvo = q.alvo > 0.5 ? 0 : 1; return !!q; }
function alternarTodas() {
  const abrir = portas.every((q) => q.alvo < 0.5);
  portas.forEach((q) => { q.alvo = abrir ? 1 : 0; });
}

// ---------------------------------------------------------------- andar (primeira pessoa)
const teclas = new Set();
let yaw = 0, pitch = 0, modo = 'andar';
function irPara(k) {
  const [x, z, d, inc] = PONTOS[k];
  camera.position.set(x, ALTURA_OLHO, z); yaw = d; pitch = inc;
  if (modo !== 'andar') alternarModo();
}
irPara('hall');

const ray = new THREE.Raycaster();
function livre(origem, dir, dist) {
  for (const h of [0.35, 1.1]) {
    ray.set(new THREE.Vector3(origem.x, h, origem.z), dir); ray.far = dist + RAIO;
    if (ray.intersectObjects(colisores, false).length) return false;
  }
  return true;
}
function mover(dt) {
  let f = 0, r = 0;
  if (teclas.has('KeyW') || teclas.has('ArrowUp')) f += 1;
  if (teclas.has('KeyS') || teclas.has('ArrowDown')) f -= 1;
  if (teclas.has('KeyD') || teclas.has('ArrowRight')) r += 1;
  if (teclas.has('KeyA') || teclas.has('ArrowLeft')) r -= 1;
  f += joy.f; r += joy.r;
  if (!f && !r) return;
  const v = (teclas.has('ShiftLeft') || teclas.has('ShiftRight') ? VEL_CORRER : VEL) * dt;
  const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const delta = fwd.multiplyScalar(f).add(dir.multiplyScalar(r));
  if (delta.length() > 1) delta.normalize();
  delta.multiplyScalar(v);
  const p = camera.position;
  // tenta o movimento inteiro; se bater, desliza ao longo da parede (eixo x ou z)
  for (const d of [delta, new THREE.Vector3(delta.x, 0, 0), new THREE.Vector3(0, 0, delta.z)]) {
    const L = d.length(); if (L < 1e-5) continue;
    if (livre(p, d.clone().normalize(), L)) { p.add(d); break; }
  }
}

// olhar: arrastar (mouse/toque) ou mouse travado (modo imersivo)
let arrastando = false;
const olhar = (dx, dy, k = 0.0042) => {
  yaw -= dx * k; pitch = Math.max(-1.3, Math.min(1.3, pitch - dy * k));
};
let clique = null;
canvas.addEventListener('mousedown', (e) => { arrastando = true; clique = [e.clientX, e.clientY]; });
addEventListener('mouseup', (e) => {
  arrastando = false;
  // com o painel Pintura aberto, o clique escolhe a parede (site/pintura.js) e não mexe na porta;
  // com a Trena aberta, o clique marca o ponto da medida (site/trena.js)
  const pintando = !$('painel-pintura').classList.contains('oculto') || trena?.ativa;
  if (clique && !pintando && e.target === canvas && Math.hypot(e.clientX - clique[0], e.clientY - clique[1]) < 5) {  // clique (sem arrastar)
    if (document.pointerLockElement === canvas) alternarPorta(portaNaMira(0, 0));
    else alternarPorta(portaNaMira((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
  }
  clique = null;
});
addEventListener('mousemove', (e) => {
  if (modo !== 'andar') return;
  if (document.pointerLockElement === canvas || arrastando) olhar(e.movementX, e.movementY);
});
$('bt-imersivo').onclick = () => { canvas.requestPointerLock(); $('ajuda').classList.add('oculto'); };

// toque: metade esquerda = joystick (andar), metade direita = olhar
const joy = { f: 0, r: 0, id: null, x0: 0, y0: 0 }, toques = new Map();
canvas.addEventListener('touchstart', (e) => {
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth / 2 && joy.id === null) {
      Object.assign(joy, { id: t.identifier, x0: t.clientX, y0: t.clientY });
      const j = $('joystick'); j.classList.remove('oculto');
      j.style.left = `${t.clientX - 60}px`; j.style.top = `${t.clientY - 60}px`; j.style.bottom = 'auto';
    } else toques.set(t.identifier, [t.clientX, t.clientY, t.clientX, t.clientY]);
  }
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  if (modo !== 'andar') return;
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      const dx = t.clientX - joy.x0, dy = t.clientY - joy.y0, L = Math.min(50, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      joy.r = (L / 50) * Math.cos(a); joy.f = -(L / 50) * Math.sin(a);
      $('manete').style.transform = `translate(${L * Math.cos(a)}px, ${L * Math.sin(a)}px)`;
    } else if (toques.has(t.identifier)) {
      const [x, y, x0, y0] = toques.get(t.identifier); olhar(t.clientX - x, t.clientY - y, 0.006); toques.set(t.identifier, [t.clientX, t.clientY, x0, y0]);
    }
  }
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { Object.assign(joy, { id: null, f: 0, r: 0 }); $('manete').style.transform = ''; $('joystick').classList.add('oculto'); }
    const tq = toques.get(t.identifier);
    if (tq && modo === 'andar' && $('painel-pintura').classList.contains('oculto') && !trena?.ativa && Math.hypot(t.clientX - tq[2], t.clientY - tq[3]) < 10)  // toque rápido numa porta
      alternarPorta(portaNaMira((t.clientX / innerWidth) * 2 - 1, -(t.clientY / innerHeight) * 2 + 1));
    toques.delete(t.identifier);
  }
});

// ---------------------------------------------------------------- maquete (órbita, sem teto)
const orbita = new OrbitControls(camera, canvas);
orbita.enabled = false; orbita.target.set(1.43, 0, 5.3); orbita.maxPolarAngle = Math.PI / 2.05;
let posAndar = null;
function alternarModo() {
  if (modo === 'andar') {
    modo = 'maquete'; posAndar = [camera.position.clone(), yaw, pitch];
    camera.position.set(8.5, 10.5, 8.5); orbita.enabled = true; orbita.update();
    mostrarTeto(false); fundo.forEach((m) => { m.visible = false; }); $('bt-modo').textContent = 'Andar'; $('bt-modo').classList.add('ativo');
    if (document.pointerLockElement) document.exitPointerLock();
  } else {
    modo = 'andar'; orbita.enabled = false;
    if (posAndar) { camera.position.copy(posAndar[0]); [, yaw, pitch] = posAndar; }
    mostrarTeto(true); fundo.forEach((m) => { m.visible = true; }); $('bt-modo').textContent = 'Maquete'; $('bt-modo').classList.remove('ativo');
  }
}
let tetoVisivel = true;
function mostrarTeto(v) {
  tetoVisivel = v; tetos.forEach((m) => { m.visible = v; });
  $('bt-teto').textContent = v ? 'Esconder teto' : 'Mostrar teto';
}

// ---------------------------------------------------------------- dia / noite
function alternarLuz() {
  noite = !noite;
  // noite: só o brilho da cidade entra pelas janelas (~3 lux, com a forma da luz do céu calculada no Blender);
  // o resto é das luminárias, em tempo real (luzes.js). A antiga luz da noite "assada" (_noite) não é mais usada.
  ambiente.intensity = (noite ? 0.02 : AMB.luz) * ESCALA_DIA;
  scene.environmentIntensity = (noite ? 0.004 : AMB.env) * ESCALA_DIA;
  luzes?.definirNoite(noite);
  posicionarSol(); $('painel-sol').classList.toggle('oculto', noite);
  scene.background.set(noite ? '#0d1522' : '#cfe3f3');
  ceuMat.uniforms.noite.value = noite ? 1 : 0;
  matsArvores.forEach((m) => m.color.setScalar((noite ? 0.03 : BRILHO_ARVORES) * ESCALA_DIA));
  document.querySelectorAll('[data-periodo]').forEach((b) => b.classList.toggle('ativo', (b.dataset.periodo === 'noite') === noite));
}

// ---------------------------------------------------------------- interface
const nav = $('comodos');
Object.keys(PONTOS).forEach((k, i) => {
  const b = document.createElement('button'); b.textContent = `${i + 1} · ${NOMES[k]}`; b.onclick = () => irPara(k); nav.appendChild(b);
});
$('bt-modo').onclick = alternarModo;
$('bt-teto').onclick = () => mostrarTeto(!tetoVisivel);
$('bt-luz').onclick = () => luzes?.alternarPainel();
document.querySelectorAll('[data-periodo]').forEach((b) => { b.onclick = () => { if ((b.dataset.periodo === 'noite') !== noite) alternarLuz(); }; });
$('bt-portas').onclick = alternarTodas;
// painel do sol: hora do dia e estação (o sol do Rio muda muito entre verão e inverno)
const fmtHora = (h) => `${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
$('hora').value = solCfg.hora; $('hora-txt').textContent = fmtHora(solCfg.hora);
$('hora').oninput = (e) => { solCfg.hora = Number(e.target.value); $('hora-txt').textContent = fmtHora(solCfg.hora); posicionarSol(); };
for (const b of document.querySelectorAll('[data-estacao]')) {
  b.classList.toggle('ativo', b.dataset.estacao === solCfg.estacao);
  b.onclick = () => {
    solCfg.estacao = b.dataset.estacao; posicionarSol();
    document.querySelectorAll('[data-estacao]').forEach((x) => x.classList.toggle('ativo', x === b));
  };
}
$('bt-ajuda').onclick = () => { $('ajuda').classList.toggle('oculto'); $('painel-objetos').classList.add('oculto'); $('bt-objetos').classList.remove('ativo'); };
$('bt-fechar').onclick = () => $('ajuda').classList.add('oculto');
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select')) return;  // digitar num campo não anda nem troca de cômodo
  teclas.add(e.code);
  if (e.code === 'KeyM') alternarModo();
  if (e.code === 'KeyT') mostrarTeto(!tetoVisivel);
  if (e.code === 'KeyL') alternarLuz();
  if (e.code === 'KeyI') luzes?.alternarPainel();
  if (e.code === 'KeyE' && modo === 'andar') alternarPorta(portaNaMira(0, 0));
  if (e.code === 'KeyP') alternarTodas();
  if (e.code === 'KeyH') $('ajuda').classList.toggle('oculto');
  const n = Number(e.key); if (n >= 1 && n <= 6) irPara(Object.keys(PONTOS)[n - 1]);
});
addEventListener('keyup', (e) => teclas.delete(e.code));
addEventListener('blur', () => teclas.clear());
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
  visual?.setSize(innerWidth, innerHeight);
});

// minimapa: cômodos na cor do piso, posição e direção; clique = teletransporte
const mapa = $('mapa'), ctx = mapa.getContext('2d');
const [ex0, ey0, ex1, ey1] = geo.externo, ESC = Math.min((mapa.width - 10) / (ex1 - ex0), (mapa.height - 10) / (ey1 - ey0));
const MX = (x) => 5 + (x - ex0) * ESC, MY = (y) => 5 + (y - ey0) * ESC;
function desenharMapa() {
  ctx.clearRect(0, 0, mapa.width, mapa.height);
  ctx.fillStyle = '#2f3a45'; ctx.fillRect(MX(ex0), MY(ey0), (ex1 - ex0) * ESC, (ey1 - ey0) * ESC);
  for (const [k, [x0, y0, x1, y1]] of Object.entries(geo.comodos)) {
    ctx.fillStyle = mats.materiais[mats.piso_por_comodo[k].material].hex;
    ctx.fillRect(MX(x0), MY(y0), (x1 - x0) * ESC, (y1 - y0) * ESC);
  }
  for (const a of Object.values(geo.aberturas)) {
    if (a.tipo === 'vazio' || a.tipo === 'fachada') continue;
    const [x0, y0, x1, y1] = a.box; ctx.fillStyle = '#d9d4c8';
    ctx.fillRect(MX(Math.max(x0, ex0)), MY(Math.max(y0, ey0)), (Math.min(x1, ex1) - Math.max(x0, ex0)) * ESC, (Math.min(y1, ey1) - Math.max(y0, ey0)) * ESC);
  }
  const p = camera.position, cx = MX(p.x), cy = MY(p.z), a = -yaw - Math.PI / 2;
  if (modo === 'andar') {
    ctx.fillStyle = 'rgba(230,126,34,.35)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 26, a - 0.55, a + 0.55); ctx.fill();
  }
  ctx.fillStyle = '#e67e22'; ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 7); ctx.fill();
}
mapa.addEventListener('click', (e) => {
  const r = mapa.getBoundingClientRect(), sx = mapa.width / r.width;
  const x = ex0 + ((e.clientX - r.left) * sx - 5) / ESC, z = ey0 + ((e.clientY - r.top) * sx - 5) / ESC;
  if (!comodoEm(x, z)) return;
  if (modo !== 'andar') alternarModo();
  camera.position.set(x, ALTURA_OLHO, z);
});

// ---------------------------------------------------------------- laço
// Desenho sob demanda (site/quadro.js): o laço roda sempre, mas só redesenha a cena quando algo mudou
// (gesto, câmera, porta, exposição se adaptando, sombra a refazer, animação). Parado, o site quase não gasta nada.
const relogio = new THREE.Timer();
let ultimo = '', expDesenhada = 0, quadrosDesenhados = 0;
const camAntes = new THREE.Matrix4(), projAntes = new THREE.Matrix4();
renderer.setAnimationLoop((t) => {
  relogio.update(t); const dt = Math.min(0.1, relogio.getDelta());
  animarPortas(dt);
  luzes?.atualizar(dt);
  vento?.atualizar(dt);
  if (modo === 'andar') { mover(dt); camera.rotation.set(pitch, yaw, 0); } else orbita.update();
  camera.updateMatrixWorld();
  const k = comodoEm(camera.position.x, camera.position.z);
  const txt = modo === 'maquete' ? 'Maquete' : k ? `${NOMES[k]} · ${fmt(geo.comodos[k][2] - geo.comodos[k][0])} × ${fmt(geo.comodos[k][3] - geo.comodos[k][1])} m` : '—';
  if (txt !== ultimo) { $('comodo').textContent = txt; ultimo = txt; }
  const exp = renderer.toneMappingExposure;
  const precisa = precisaDesenhar() || !camAntes.equals(camera.matrixWorld) || !projAntes.equals(camera.projectionMatrix)
    || Math.abs(exp / (expDesenhada || 1) - 1) > 0.002 || renderer.shadowMap.needsUpdate;
  if (!precisa) return;
  camAntes.copy(camera.matrixWorld); projAntes.copy(camera.projectionMatrix); expDesenhada = exp; quadrosDesenhados++;
  desenharMapa();
  if (visual) visual.render(dt); else renderer.render(scene, camera);
});
// objetos do Gustavo: menu para colocar, mover, girar e mudar o tamanho (site/objetos.js)
// iluminação: luminárias do apartamento e das que forem colocadas pelo menu Objetos (site/luzes.js)
luzes = iniciarLuzes({ scene, renderer, camera, geo, modelo: gltf.scene, portas, getModo: () => modo });
const coresDeTela = [ceuMat];  // materiais que pintam cor de tela (céu, mapa do vento): ver visual.js
try { visual = iniciarVisual({ renderer, scene, camera, getFalsa: () => luzes.falsa, coresDeTela }); } catch (e) { console.warn('Pós-processamento indisponível:', e); }
// foto: uma imagem em alta qualidade da vista atual, para baixar ou mandar (site/foto.js)
let foto = null;
try {
  foto = iniciarFoto({
    renderer, scene, camera, getVisual: () => visual,
    getLocal: () => (modo === 'maquete' ? 'maquete' : NOMES[comodoEm(camera.position.x, camera.position.z)] ?? ''),
    redesenhar: () => pedirQuadro(0.5),  // o tamanho volta ao da tela: desenha de novo (site/quadro.js)
    fecharDepois: () => {  // painéis no mesmo lugar do painel Foto (pelos próprios módulos: param animação e cursor)
      trena?.alternarPainel(false);
      if (matchMedia('(max-width: 700px)').matches) vento?.alternarPainel(false);  // no computador o Vento fica à esquerda
    },
  });
} catch (e) { console.warn('Foto indisponível:', e); $('bt-foto').classList.add('oculto'); }
// pintura: planejar a cor de cada parede (site/pintura.js); o plano vai salvo junto com o arranjo dos objetos
let pintura = null;
try { pintura = iniciarPintura({ scene, camera, canvas, geo, mats, modelo: gltf.scene, desenhar: () => (visual ? visual.render(0) : renderer.render(scene, camera)) }); } catch (e) { console.warn('Pintura indisponível:', e); $('bt-pintura').classList.add('oculto'); }
// vento: simulação aproximada do split e dos ventiladores (site/vento.js; botão Vento)
try { vento = iniciarVento({ scene, geo, modelo: gltf.scene, portas, coresDeTela }); } catch (e) { console.warn('Vento indisponível:', e); $('bt-vento').classList.add('oculto'); }
let objetos = null;
try {
  objetos = await iniciarObjetos({ scene, camera, canvas, colisores, orbita, geo, loader: carregador, getModo: () => modo, modelo: gltf.scene, luz: luzes, pintura, vento });
  luzes.conectar(objetos); pintura?.conectar(objetos); vento?.conectar(objetos);
} catch (e) { console.warn('Menu de objetos indisponível:', e); $('bt-objetos').classList.add('oculto'); }
// menu Disposição e painel Design: propostas de design de interiores (site/design.js)
let design = null;
try { design = await iniciarDesign({ objetos, alternarModo, getModo: () => modo }); } catch (e) { console.warn('Propostas de design indisponíveis:', e); $('disposicao').classList.add('oculto'); $('bt-design').classList.add('oculto'); }
// trena: clicar em dois pontos e ver a distância (site/trena.js); o céu e a paisagem pintada não contam como superfície
try {
  trena = iniciarTrena({
    scene, camera, canvas, ignorar: fundo.filter((o) => o === ceu || raiz(o, ['Fundo'])),
    fecharOutros: () => {
      const aberto = (id) => !!$(id) && !$(id).classList.contains('oculto');
      if (aberto('painel-objetos')) objetos?.alternarPainel(false);
      if (aberto('painel-pintura')) pintura?.alternarPainel(false);
      if (aberto('painel-luz')) luzes?.alternarPainel(false);
      if (aberto('painel-design')) design?.alternar(false);
      if (matchMedia('(max-width: 700px)').matches && aberto('painel-vento')) vento?.alternarPainel(false);  // no celular os painéis se sobrepõem
    },
  });
} catch (e) { console.warn('Trena indisponível:', e); $('bt-trena').classList.add('oculto'); }

// depuração / testes automatizados
window.__app = {
  camera, objetos, design, luzes, pintura, vento, trena, foto, renderer, get visual() { return visual; }, get quadrosDesenhados() { return quadrosDesenhados; }, redesenhar: pedirQuadro, ambiente, sol, AMB, posicionarSol, get ceuVaranda() { return ceuVaranda; }, scene, irPara, alternarModo, portas, alternarPorta, alternarTodas, alternarLuz, mostrarTeto, teclas, get modo() { return modo; },
  setVista(y, p) { yaw = y; pitch = p; },
  acertos(x, y, z, dx, dz, far = 2) {
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, 0, dz).normalize()); ray.far = far;
    return ray.intersectObjects(colisores, false).map((h) => `${h.object.name}@${h.distance.toFixed(2)}`);
  },
};
