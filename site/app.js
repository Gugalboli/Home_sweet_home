// Visualizador 3D do apartamento — anda em primeira pessoa ou vê como maquete.
// O modelo (modelo/apartamento.glb) e os JSONs vêm de scripts/gerar_modelo_3d.py.
// Eixos: three.js x = leste, z = sul (= y da planta), y = altura.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const ALTURA_OLHO = 1.60, RAIO = 0.22, VEL = 1.6, VEL_CORRER = 3.2;
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- cena
const canvas = $('cena');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;  // preserva o branco das paredes
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfe3f3');
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 100);
camera.rotation.order = 'YXZ';

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Iluminação:
//  - luz indireta (céu de dia / lâmpadas à noite) "assada" no Blender em cada vértice (COLOR_0 e _noite),
//    aplicada só à parcela indireta pelo shader de luzAssada() -> cantos e fundo do apartamento mais escuros;
//  - sol em tempo real, com sombras, posicionado pela hora e pela estação (Rio de Janeiro);
//  - reflexos suaves (metais, vidro, azulejo) pelo mapa de ambiente.
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const ambiente = new THREE.AmbientLight('#ffffff', 1.9);
const sol = new THREE.DirectionalLight('#fff1dc', 3.0);
sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
Object.assign(sol.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 40 });
sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.02;
sol.target.position.set(1.4, 0, 5.3);
scene.add(ambiente, sol, sol.target);
let noite = false;
const LAT = -22.97, FACHADA_AZ = 0;  // fachada (árvores) suposta para o norte — a confirmar
const solCfg = { hora: 10, estacao: 'inverno' };
function posicionarSol() {
  const r = Math.PI / 180, dec = (solCfg.estacao === 'verao' ? -23.3 : 23.3) * r, lat = LAT * r, H = 15 * (solCfg.hora - 12) * r;
  const sinE = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), e = Math.asin(sinE);
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H)) - FACHADA_AZ * r;
  const d = new THREE.Vector3(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e));
  sol.position.copy(sol.target.position).addScaledVector(d, 20);
  sol.intensity = noite ? 0 : 3.0 * Math.max(0, Math.min(1, sinE * 4));
  sol.shadow.camera.updateProjectionMatrix();
}
posicionarSol();

// ---------------------------------------------------------------- dados
const [geo, mats] = await Promise.all([
  fetch('modelo/planta_geometria.json').then((r) => r.json()),
  fetch('modelo/planta_materiais.json').then((r) => r.json()),
]);
const NOMES = { quarto: 'Quarto', sala: 'Sala', hall: 'Hall', cozinha: 'Cozinha', banheiro: 'Banheiro', varanda: 'Varanda' };
const fmt = (v) => v.toFixed(2).replace('.', ',');
function comodoEm(x, z) {
  for (const [k, [x0, y0, x1, y1]] of Object.entries(geo.comodos)) if (x >= x0 && x <= x1 && z >= y0 && z <= y1) return k;
  return null;
}
// pontos de partida: [x, z, direção (rad; 0 = norte, -π/2 = leste), inclinação]
const PONTOS = {
  hall: [0.42, 10.25, 0, -0.05], sala: [1.6, 8.9, 0.15, -0.05], quarto: [1.4, 5.55, 0, -0.05], varanda: [2.1, 2.1, 0, -0.1],
  banheiro: [0.75, 2.15, 0.2, -0.2], cozinha: [0.55, 9.63, -Math.PI / 2 - 0.3, -0.3],  // cozinha: vista da porta, como a foto 09
};

// ---------------------------------------------------------------- modelo
const colisores = [], tetos = [], fundo = [], geomNoite = [];
// a cor por vértice é irradiância (luz), não cor: multiplica só a luz indireta, não a textura nem o sol
function luzAssada(m, g) {
  if (g.attributes._noite) geomNoite.push(g);
  if (m.userData.luzAssada) return;
  m.userData.luzAssada = true;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', '')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.indirectDiffuse *= vColor.rgb;\n\treflectedLight.indirectSpecular *= vColor.rgb;');
  };
}
const raiz = (o, pref) => { for (let p = o; p; p = p.parent) if (pref.some((s) => p.name.startsWith(s))) return true; return false; };
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`modelo/apartamento.glb?v=${geo.versao}`, (e) => {
  if (e.total) $('progresso').style.width = `${(100 * e.loaded) / e.total}%`;
});
scene.add(gltf.scene);
gltf.scene.traverse((o) => {
  if (o.isMesh) {
    const m = o.material;
    if (m.transparent) m.depthWrite = false;
    o.receiveShadow = true;
    o.castShadow = !m.transparent && !raiz(o, ['Fundo']);
    m.shadowSide = THREE.DoubleSide;  // teto e pisos têm uma face só: precisam bloquear o sol dos dois lados
    if (m.vertexColors) luzAssada(m, o.geometry);
    if (m.map) m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (raiz(o, ['Teto', 'Entorno_corredor_teto'])) tetos.push(o);
    if (raiz(o, ['Fundo', 'Entorno_corredor_parede'])) fundo.push(o);
    if (raiz(o, ['Parede', 'Movel', 'Porta', 'Parapeito', 'Box', 'Entorno_corredor_parede'])) colisores.push(o);
  }
});
$('carregando').classList.add('oculto');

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
canvas.addEventListener('mousedown', () => { arrastando = true; });
addEventListener('mouseup', () => { arrastando = false; });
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
    } else toques.set(t.identifier, [t.clientX, t.clientY]);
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
      const [x, y] = toques.get(t.identifier); olhar(t.clientX - x, t.clientY - y, 0.006); toques.set(t.identifier, [t.clientX, t.clientY]);
    }
  }
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { Object.assign(joy, { id: null, f: 0, r: 0 }); $('manete').style.transform = ''; $('joystick').classList.add('oculto'); }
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
  ambiente.intensity = noite ? 1.6 : 1.9;
  scene.environmentIntensity = noite ? 0.06 : 0.35;
  for (const g of geomNoite) {  // troca a luz assada: dia (COLOR_0) <-> noite (_noite)
    if (!g.userData.dia) g.userData.dia = g.attributes.color;
    g.setAttribute('color', noite ? g.attributes._noite : g.userData.dia);
  }
  posicionarSol(); $('painel-sol').classList.toggle('oculto', noite);
  scene.background.set(noite ? '#0d1522' : '#cfe3f3');
  $('bt-luz').textContent = noite ? 'Dia' : 'Noite';
}

// ---------------------------------------------------------------- interface
const nav = $('comodos');
Object.keys(PONTOS).forEach((k, i) => {
  const b = document.createElement('button'); b.textContent = `${i + 1} · ${NOMES[k]}`; b.onclick = () => irPara(k); nav.appendChild(b);
});
$('bt-modo').onclick = alternarModo;
$('bt-teto').onclick = () => mostrarTeto(!tetoVisivel);
$('bt-luz').onclick = alternarLuz;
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
$('bt-ajuda').onclick = () => $('ajuda').classList.toggle('oculto');
$('bt-fechar').onclick = () => $('ajuda').classList.add('oculto');
addEventListener('keydown', (e) => {
  teclas.add(e.code);
  if (e.code === 'KeyM') alternarModo();
  if (e.code === 'KeyT') mostrarTeto(!tetoVisivel);
  if (e.code === 'KeyL') alternarLuz();
  if (e.code === 'KeyH') $('ajuda').classList.toggle('oculto');
  const n = Number(e.key); if (n >= 1 && n <= 6) irPara(Object.keys(PONTOS)[n - 1]);
});
addEventListener('keyup', (e) => teclas.delete(e.code));
addEventListener('blur', () => teclas.clear());
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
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
const relogio = new THREE.Timer();
let ultimo = '';
renderer.setAnimationLoop((t) => {
  relogio.update(t); const dt = Math.min(0.1, relogio.getDelta());
  if (modo === 'andar') { mover(dt); camera.rotation.set(pitch, yaw, 0); } else orbita.update();
  const k = comodoEm(camera.position.x, camera.position.z);
  const txt = modo === 'maquete' ? 'Maquete' : k ? `${NOMES[k]} · ${fmt(geo.comodos[k][2] - geo.comodos[k][0])} × ${fmt(geo.comodos[k][3] - geo.comodos[k][1])} m` : '—';
  if (txt !== ultimo) { $('comodo').textContent = txt; ultimo = txt; }
  desenharMapa();
  renderer.render(scene, camera);
});
// depuração / testes automatizados
window.__app = {
  camera, irPara, alternarModo, alternarLuz, mostrarTeto, teclas, get modo() { return modo; },
  setVista(y, p) { yaw = y; pitch = p; },
  acertos(x, y, z, dx, dz, far = 2) {
    ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, 0, dz).normalize()); ray.far = far;
    return ray.intersectObjects(colisores, false).map((h) => `${h.object.name}@${h.distance.toFixed(2)}`);
  },
};
