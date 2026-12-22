// Rede de dormir com física própria (menu Objetos do site).
// O Gustavo escolhe os dois pontos onde a rede fica presa (ganchos na parede, num pilar ou no teto) e a rede se
// acomoda sozinha: o tecido, os punhos (leque de cordinhas) e as cordas são simulados como um pano (integração de
// Verlet com restrições de distância), sob a gravidade. Dá para mudar a altura dos ganchos, o comprimento das
// cordas, o tamanho do tecido e a cor, simular alguém deitado e balançar.
//
// Eixos (os mesmos de app.js): three.js x = leste, y = altura, z = sul. No arranjo salvo: x = leste, y = sul, altura.
// Dados de uma rede no arranjo:
//   { id: 'rede', x, y, altura (meio entre os ganchos), ganchos: [[x, y, altura, nx, ny, naltura], [...]],
//     corda: [m, m], tecido: m, largura: m, cor: '#rrggbb', carga: bool }
// Medidas-padrão: rede de casal comum, tecido de ~2,0 × 1,4 m, punhos de ~0,6 m e franja de ~16 cm (baixa confiança;
// não há rede medida, só a foto de referência).
import * as THREE from 'three';
import { pedirQuadro } from './quadro.js';

export const ITEM_REDE = {
  id: 'rede', nome: 'Rede de dormir (com física)', tipo: 'rede', miniatura: 'rede.webp',
  largura: 1.4, altura: 1.0, profundidade: 3.2,
};
const PADRAO = { tecido: 2.0, largura: 1.4, punho: 0.6, corda: 0.45, cor: '#a34a2a', carga: false };
const ALTURA_GANCHO = 1.75, ALVO_FUNDO = 0.55;  // altura dos ganchos e do fundo da rede vazia (com alguém deitado, desce para ~40 cm)
const NU = 25, NB = 13, NF = 2, NV = NB + 2 * NF, FRANJA = 0.16;  // malha: ao longo × atravessado (tecido + franjas)
const G = 9.8, PASSO = 1 / 60, ITER = 30, AMORT = 0.985, CHAO = 0.015;
const RAD = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const fmtCm = (m) => `${Math.round(m * 100)} cm`;

// ---------------------------------------------------------------- contexto (preenchido por configurarRedes)
let ctx = null;
const redes = new Set();
const raio = new THREE.Raycaster();
export function configurarRedes(c) { ctx = c; }

function visivel(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
// ponto numa superfície do apartamento (parede, pilar, teto, porta...), com a normal virada para quem olha
function superficie(r) {
  const hs = r.intersectObject(ctx.modelo, true);
  for (const h of hs) {
    if (!h.face || h.distance > 30 || !visivel(h.object)) continue;
    let fundo = false; for (let p = h.object; p; p = p.parent) if (p.name.startsWith('Fundo')) fundo = true;
    if (fundo) continue;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize();
    if (n.dot(r.ray.direction) > 0) n.negate();
    const q = h.point.clone().addScaledVector(n, 0.12);  // o gancho tem que ficar do lado de dentro do apartamento
    if (!Object.values(ctx.geo.comodos).some(([x0, y0, x1, y1]) => q.x > x0 && q.x < x1 && q.z > y0 && q.z < y1)) continue;
    return { ponto: h.point.clone(), normal: n };
  }
  return null;
}
export function superficieNaTela(ndc) { raio.setFromCamera(ndc, ctx.camera); raio.far = 60; return superficie(raio); }

// dois ganchos para uma rede nova: paredes dos lados de quem olha (ou na frente e atrás); senão, a largura da sala
export function ganchosIniciais() {
  const { camera, orbita, getModo, geo } = ctx;
  const andar = getModo() === 'andar';
  const o = andar ? new THREE.Vector3(camera.position.x, ALTURA_GANCHO, camera.position.z) : new THREE.Vector3(orbita.target.x, ALTURA_GANCHO, orbita.target.z);
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0;
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
  const lado = new THREE.Vector3(-fwd.z, 0, fwd.x);
  if (andar) {  // um pouco à frente de quem olha (não em cima da pessoa), sem atravessar a parede da frente
    raio.set(o, fwd); raio.far = 3; const f = superficie(raio);
    o.addScaledVector(fwd, f ? Math.max(0, Math.min(1.3, f.ponto.distanceTo(o) - 0.9)) : 1.3);
  }
  for (const d of [lado, fwd]) {
    const ps = [d, d.clone().negate()].map((v) => { raio.set(o, v); raio.far = 4.5; return superficie(raio); });
    if (ps.every((p) => p && Math.abs(p.normal.y) < 0.5)) {
      const D = ps[0].ponto.distanceTo(ps[1].ponto);
      if (D > 2.0 && D < 4.6) return ps.map((p) => ({ ponto: p.ponto.addScaledVector(p.normal, 0.03), normal: p.normal }));
    }
  }
  const [x0, y0, x1, y1] = geo.comodos.sala, z = (y0 + y1) / 2 - 0.4;
  return [{ ponto: new THREE.Vector3(x0 + 0.03, ALTURA_GANCHO, z), normal: new THREE.Vector3(1, 0, 0) },
    { ponto: new THREE.Vector3(x1 - 0.03, ALTURA_GANCHO, z), normal: new THREE.Vector3(-1, 0, 0) }];
}

// ---------------------------------------------------------------- textura do tecido (tons de cinza × cor escolhida)
let texturaCache = null;
function textura() {
  if (texturaCache) return texturaCache;
  const W = 2048, H = 544, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const fy = (NF / (NV - 1)) * H, y0 = fy, y1 = H - fy;  // franja: [0, y0] e [y1, H]; tecido no meio
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // tecido: base, fios atravessados e ao longo, listras perto das bordas
  g.fillStyle = '#d6d6d6'; g.fillRect(0, y0, W, y1 - y0);
  for (let x = 0; x < W; x += 3) { g.fillStyle = `rgba(0,0,0,${0.03 + 0.06 * rnd()})`; g.fillRect(x, y0, 1.6, y1 - y0); }
  for (let y = y0; y < y1; y += 4) { g.fillStyle = `rgba(255,255,255,${0.05 + 0.07 * rnd()})`; g.fillRect(0, y, W, 1.4); }
  const corpo = y1 - y0;
  for (const [f, h, a] of [[0.06, 0.012, 0.22], [0.085, 0.006, 0.18], [0.5 - 0.003, 0.006, 0.06]]) {
    g.fillStyle = `rgba(0,0,0,${a})`;
    g.fillRect(0, y0 + corpo * f, W, corpo * h); g.fillRect(0, y1 - corpo * f - corpo * h, W, corpo * h);
  }
  // varanda de crochê (renda) junto da franja: faixa mais clara com furinhos em losango
  const renda = corpo * 0.045;
  for (const [ya, sent] of [[y0, 1], [y1, -1]]) {
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, sent > 0 ? ya : ya - renda, W, renda);
    for (let x = 6; x < W; x += 16) {
      const cy = ya + sent * renda * 0.5;
      g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath();
      g.moveTo(x, cy - 4); g.lineTo(x + 4, cy); g.lineTo(x, cy + 4); g.lineTo(x - 4, cy); g.closePath(); g.fill(); g.restore();
    }
  }
  // franja: treliça de macramê em losangos e, depois, as borlas com fios soltos que terminam em pontas (como na foto)
  function franja(borda, sent) {  // sent = -1: a franja cresce para cima no canvas; +1: para baixo
    const alt = fy, trel = alt * 0.42, P = 22;
    g.strokeStyle = '#cfcfcf'; g.lineWidth = 3; g.lineCap = 'round';
    for (let x = -alt; x < W + alt; x += P) {  // diagonais cruzadas
      for (const dx of [P, -P]) {
        g.beginPath(); g.moveTo(x, borda);
        g.lineTo(x + dx * (trel / P) * 0.9, borda + sent * trel); g.stroke();
      }
    }
    const periodo = 132;
    for (let x = 4; x < W; x += P) {  // nó + borla
      const yb = borda + sent * trel;
      g.fillStyle = '#c4c4c4'; g.beginPath(); g.arc(x, yb, 4.2, 0, 7); g.fill();
      const t = ((x % periodo) / periodo), tri = 1 - Math.abs(2 * t - 1);  // pontas (dentes de serra suaves)
      const L = (alt - trel) * (0.45 + 0.53 * tri);
      g.strokeStyle = '#c9c9c9'; g.lineWidth = 1.7;
      for (let k = -3; k <= 3; k++) {
        g.beginPath(); g.moveTo(x + k * 0.8, yb); g.lineTo(x + k * 1.6, yb + sent * L * (0.92 + 0.08 * rnd())); g.stroke();
      }
    }
  }
  franja(y0, -1); franja(y1, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  texturaCache = t;
  return t;
}

// ---------------------------------------------------------------- simulação
class Sim {
  constructor(p) { this.montar(p); }
  montar(p) {
    this.p = p;
    const [A, B] = p.ganchos.map((g) => g.ponto);
    const dir = B.clone().sub(A), D = dir.length(); dir.normalize();
    let lado = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (lado.lengthSq() < 1e-4) lado.set(1, 0, 0); lado.normalize();
    const meio = A.clone().add(B).multiplyScalar(0.5);
    const total = p.tecido + 2 * p.punho;
    const queda = Math.max(0.2, Math.sqrt(Math.max(0, (total + p.corda[0] + p.corda[1]) ** 2 - D * D)) * 0.35);
    const pos = [], inv = [], extra = [];
    const add = (v, w = 1) => { pos.push(v.x, v.y, v.z); inv.push(w); extra.push(0); return inv.length - 1; };
    // tecido + franjas (malha NU × NV), deitado entre os ganchos, um pouco abaixo deles
    const fx = (i) => -p.tecido / 2 + (p.tecido * i) / (NU - 1);
    const fv = (j) => {
      if (j < NF) return -p.largura / 2 - (FRANJA * (NF - j)) / NF;
      if (j >= NF + NB) return p.largura / 2 + (FRANJA * (j - NF - NB + 1)) / NF;
      return -p.largura / 2 + (p.largura * (j - NF)) / (NB - 1);
    };
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const u = fx(i), v = fv(j), curva = 1 - (2 * u / p.tecido) ** 2;
      const q = meio.clone().addScaledVector(dir, u).addScaledVector(lado, v * 0.6);
      q.y -= queda * (0.6 + 0.4 * curva) + 0.15 * (v / p.largura) ** 2;
      add(q);
    }
    const idx = (i, j) => i * NV + j;
    const ca = [], cb = [], rest = [], rig = [];
    const liga = (a, b, k = 1, L = null) => {
      ca.push(a); cb.push(b); rig.push(k);
      rest.push(L ?? Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]));
    };
    const du = p.tecido / (NU - 1), dist = (j1, j2) => Math.abs(fv(j1) - fv(j2));
    const corpo = (j) => j >= NF && j < NF + NB;
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      // franja: só presa ao tecido e, de leve, às vizinhas; cai solta pela gravidade
      if (i + 1 < NU) liga(idx(i, j), idx(i + 1, j), corpo(j) ? 1 : 0.15, du);
      if (j + 1 < NV) liga(idx(i, j), idx(i, j + 1), 1, dist(j, j + 1));
      if (!corpo(j)) continue;
      if (j + 2 < NF + NB) liga(idx(i, j), idx(i, j + 2), 0.12, dist(j, j + 2));  // dobra suave na largura (bolsa)
      if (i + 1 < NU && j + 1 < NF + NB) {
        const d = Math.hypot(du, dist(j, j + 1)) * 1.06;  // cisalhamento um pouco frouxo: o pano se deforma em bolsa
        liga(idx(i, j), idx(i + 1, j + 1), 0.5, d); liga(idx(i + 1, j), idx(i, j + 1), 0.5, d);
      }
      if (i + 2 < NU) liga(idx(i, j), idx(i + 2, j), 0.25, 2 * du);
    }
    // ganchos (fixos), cordas e punhos (leque de cordinhas do fim do tecido até o nó da corda)
    this.fios = [];  // [a, b, raio] para desenhar
    this.cordaCons = [[], []];  // restrições de cada corda (para mudar o comprimento sem refazer tudo)
    this.ganchos = [];
    const pontas = [0, NU - 1];
    for (let k = 0; k < 2; k++) {
      const gA = add(p.ganchos[k].ponto, 0); this.ganchos.push(gA);
      const sinal = k === 0 ? -1 : 1;
      const no = meio.clone().addScaledVector(dir, sinal * (p.tecido / 2 + p.punho * 0.9)); no.y -= queda * 0.4;
      const nSeg = Math.max(1, Math.ceil(p.corda[k] / 0.1)), Ls = Math.max(0.005, p.corda[k]) / nSeg;
      let ant = gA; this.cordaCons[k] = [];
      for (let s = 1; s <= nSeg; s++) {
        const q = p.ganchos[k].ponto.clone().lerp(no, s / nSeg);
        const atual = add(q, 1.5); this.cordaCons[k].push(ca.length); liga(ant, atual, 1, Ls); this.fios.push([ant, atual, 0.0055]); ant = atual;
      }
      this[`no${k}`] = ant;
      for (let j = NF; j < NF + NB; j++) {
        const t = (j - NF) / (NB - 1) - 0.5;
        liga(ant, idx(pontas[k], j), 1, p.punho * (1 + 0.06 * t * t)); this.fios.push([ant, idx(pontas[k], j), 0.0028]);
      }
    }
    // alguém deitado (~70 kg): peso extra no meio do tecido
    this.carregados = [];
    for (let i = 0; i < NU; i++) for (let j = NF; j < NF + NB; j++) {
      const u = (i / (NU - 1)) * 2 - 1, v = ((j - NF) / (NB - 1)) * 2 - 1;
      if (Math.abs(u) < 0.62 && Math.abs(v) < 0.55) this.carregados.push(idx(i, j));
    }
    this.n = inv.length;
    this.pos = new Float32Array(pos); this.ant = new Float32Array(pos);
    this.inv = new Float32Array(inv); this.extra = new Float32Array(this.n);
    this.ca = new Int32Array(ca); this.cb = new Int32Array(cb); this.rest = new Float32Array(rest); this.rig = new Float32Array(rig);
    this.D = D; this.alcance = p.tecido + 2 * p.punho + p.corda[0] + p.corda[1];
    this.aplicarCarga(p.carga);
    this.parado = 0;
  }
  mudarCorda(k, c) {
    const L = Math.max(0.005, c) / this.cordaCons[k].length;
    for (const i of this.cordaCons[k]) this.rest[i] = L;
    this.alcance = this.p.tecido + 2 * this.p.punho + this.p.corda[0] + this.p.corda[1];
    this.parado = 0;
  }
  aplicarCarga(sim) {
    for (const i of this.carregados) { this.extra[i] = sim ? 1.3 : 0; this.inv[i] = sim ? 0.5 : 1; }
    this.parado = 0;
  }
  moverGancho(k, v) {
    const i = this.ganchos[k];
    this.pos[3 * i] = this.ant[3 * i] = v.x; this.pos[3 * i + 1] = this.ant[3 * i + 1] = v.y; this.pos[3 * i + 2] = this.ant[3 * i + 2] = v.z;
    this.parado = 0;
  }
  passo(dt = PASSO, iter = ITER) {
    const { pos, ant, inv, extra, ca, cb, rest, rig } = this, n = this.n, dt2 = dt * dt;
    let mov = 0;
    for (let i = 0; i < n; i++) {
      if (!inv[i]) continue;
      const o = 3 * i;
      for (let e = 0; e < 3; e++) {
        const v = (pos[o + e] - ant[o + e]) * AMORT; ant[o + e] = pos[o + e]; pos[o + e] += v;
      }
      pos[o + 1] -= G * (1 + extra[i]) * dt2;
    }
    const m = ca.length;
    for (let it = 0; it < iter; it++) {
      for (let c = 0; c < m; c++) {
        const a = 3 * ca[c], b = 3 * cb[c], wa = inv[ca[c]], wb = inv[cb[c]], w = wa + wb;
        if (!w) continue;
        const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        const f = ((L - rest[c]) / (L * w)) * rig[c];
        pos[a] += dx * f * wa; pos[a + 1] += dy * f * wa; pos[a + 2] += dz * f * wa;
        pos[b] -= dx * f * wb; pos[b + 1] -= dy * f * wb; pos[b + 2] -= dz * f * wb;
      }
      for (let i = 0; i < n; i++) if (pos[3 * i + 1] < CHAO) pos[3 * i + 1] = CHAO;
    }
    for (let i = 0; i < n; i++) {
      const o = 3 * i; mov = Math.max(mov, Math.abs(pos[o] - ant[o]) + Math.abs(pos[o + 1] - ant[o + 1]) + Math.abs(pos[o + 2] - ant[o + 2]));
    }
    this.parado = mov < 2e-5 ? this.parado + 1 : 0;
  }
  assentar(max = 900) { for (let s = 0; s < max && this.parado < 30; s++) this.passo(); }
  balancar(forca = 0.035) {
    const [A, B] = [this.ganchos[0], this.ganchos[1]].map((i) => new THREE.Vector3().fromArray(this.pos, 3 * i));
    const dir = B.sub(A).normalize(), lado = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    for (let i = 0; i < this.n; i++) {
      if (!this.inv[i]) continue;
      const o = 3 * i, h = Math.max(0, Math.min(1, (Math.max(...[this.ganchos[0], this.ganchos[1]].map((g) => this.pos[3 * g + 1])) - this.pos[o + 1]) / 1.2));
      this.ant[o] -= lado.x * forca * h; this.ant[o + 2] -= lado.z * forca * h;
    }
    this.parado = 0;
  }
  medidas() {  // para o painel
    let fundo = Infinity;
    for (let i = 0; i < NU; i++) for (let j = NF; j < NF + NB; j++) fundo = Math.min(fundo, this.pos[3 * (i * NV + j) + 1]);
    const ang = [0, 1].map((k) => {
      const g = this.ganchos[k], q = g + 1;  // 1º elo da corda
      const dx = this.pos[3 * q] - this.pos[3 * g], dy = this.pos[3 * q + 1] - this.pos[3 * g + 1], dz = this.pos[3 * q + 2] - this.pos[3 * g + 2];
      return Math.atan2(-dy, Math.hypot(dx, dz)) / RAD;
    });
    return { fundo, ang, D: this.D, alcance: this.alcance, curta: this.alcance < this.D * 1.01 };
  }
}

// ---------------------------------------------------------------- objeto 3D
const geoFio = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
const matGancho = new THREE.MeshStandardMaterial({ color: '#8d9399', metalness: 0.85, roughness: 0.35 });
const matAlca = new THREE.MeshBasicMaterial({ color: '#e67e22', transparent: true, opacity: 0.55, depthTest: false });

function criarGancho() {
  const g = new THREE.Group();
  const placa = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 16), matGancho);
  placa.rotation.x = Math.PI / 2; placa.position.z = -0.027;
  const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 8), matGancho);
  haste.rotation.x = Math.PI / 2; haste.position.z = -0.012;
  const olhal = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0045, 8, 20, Math.PI * 1.5), matGancho);
  olhal.rotation.z = Math.PI * 0.75; olhal.position.set(0, -0.012, 0.0);
  g.add(placa, haste, olhal);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.objeto = true; } });
  const alca = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), matAlca);
  alca.renderOrder = 10; alca.visible = false; alca.userData.objeto = true;
  g.add(alca);
  return { g, alca };
}

export function criarRede(d, aoMudar) {
  const p = { ...PADRAO, corda: [PADRAO.corda, PADRAO.corda] };
  if (d.tecido) p.tecido = d.tecido; if (d.largura) p.largura = d.largura; if (d.cor) p.cor = d.cor;
  if (Array.isArray(d.corda)) p.corda = d.corda.slice(0, 2).map(Number);
  p.carga = !!d.carga;
  if (Array.isArray(d.ganchos) && d.ganchos.length === 2) {
    p.ganchos = d.ganchos.map((a) => ({ ponto: new THREE.Vector3(a[0], a[2], a[1]), normal: new THREE.Vector3(a[3] ?? 0, a[5] ?? 0, a[4] ?? 0) }));
  } else {
    p.ganchos = ganchosIniciais();
  }
  const sim = new Sim(p);
  const obj = new THREE.Group(); obj.name = 'Objeto_rede';
  const mat = new THREE.MeshStandardMaterial({ map: textura(), color: p.cor, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.96, metalness: 0 });
  const geom = new THREE.BufferGeometry();
  const ind = [], uv = [];
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
    uv.push(i / (NU - 1), j / (NV - 1));
    if (i + 1 < NU && j + 1 < NV) { const a = i * NV + j, b = a + NV; ind.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  geom.setIndex(ind); geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NU * NV * 3), 3));
  const tecido = new THREE.Mesh(geom, mat);
  tecido.name = 'Rede_tecido'; tecido.castShadow = tecido.receiveShadow = true; tecido.userData.objeto = true;
  tecido.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.45 });
  tecido.frustumCulled = false;
  const matFio = new THREE.MeshStandardMaterial({ color: p.cor, roughness: 1 });
  let fios = null;
  const nos = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), matFio));
  nos.forEach((m) => { m.castShadow = true; m.userData.objeto = true; });
  const ganchos = [criarGancho(), criarGancho()];
  ganchos.forEach((g, k) => { g.alca.userData.gancho = k; obj.add(g.g); });
  obj.add(tecido, ...nos);

  function montarFios() {
    if (fios) { obj.remove(fios); fios.dispose(); }
    fios = new THREE.InstancedMesh(geoFio, matFio, sim.fios.length);
    fios.castShadow = true; fios.userData.objeto = true; fios.frustumCulled = false;
    obj.add(fios);
  }
  function posGanchos() {
    p.ganchos.forEach((g, k) => {
      const n = g.normal.lengthSq() > 0.5 ? g.normal : new THREE.Vector3(0, 0, 1);
      ganchos[k].g.position.copy(g.ponto);
      ganchos[k].g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().normalize());
    });
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  function desenhar() {
    geom.attributes.position.array.set(sim.pos.subarray(0, NU * NV * 3));
    geom.attributes.position.needsUpdate = true;
    geom.computeVertexNormals(); geom.computeBoundingSphere(); geom.computeBoundingBox();
    sim.fios.forEach(([a, b, r], k) => {
      _a.fromArray(sim.pos, 3 * a); _b.fromArray(sim.pos, 3 * b);
      const L = _a.distanceTo(_b);
      _q.setFromUnitVectors(Y, _b.clone().sub(_a).normalize()); _s.set(r, L, r);
      _m.compose(_a.add(_b).multiplyScalar(0.5), _q, _s); fios.setMatrixAt(k, _m);
    });
    fios.instanceMatrix.needsUpdate = true; fios.computeBoundingSphere();
    nos[0].position.fromArray(sim.pos, 3 * sim.no0); nos[1].position.fromArray(sim.pos, 3 * sim.no1);
  }
  function remontar(passos = 90) { sim.montar(p); sim.assentar(passos); montarFios(); posGanchos(); desenhar(); }
  const nova = !Array.isArray(d.corda);
  montarFios(); posGanchos(); if (!nova) sim.assentar(); desenhar();

  const r = {
    obj, tecido, malhas: [tecido], params: p, sim,
    dados() {
      const m = p.ganchos[0].ponto.clone().add(p.ganchos[1].ponto).multiplyScalar(0.5), f = (v) => +v.toFixed(3);
      return {
        id: 'rede', x: f(m.x), y: f(m.z), altura: f(m.y), rotacao: 0,
        ganchos: p.ganchos.map(({ ponto: a, normal: n }) => [f(a.x), f(a.z), f(a.y), f(n.x), f(n.z), f(n.y)]),
        corda: p.corda.map(f), tecido: f(p.tecido), largura: f(p.largura), cor: p.cor, carga: p.carga,
      };
    },
    definir(k, v) {  // muda um parâmetro e refaz a simulação
      if (k === 'cor') { p.cor = v; mat.color.set(v); matFio.color.set(v); aoMudar(); return; }
      if (k === 'carga') { p.carga = v; sim.aplicarCarga(v); aoMudar(); return; }
      if (k === 'corda0' || k === 'corda1') {
        const i = +k.at(-1); p.corda[i] = Math.max(0.02, Math.min(2.5, v));
        const nSeg = sim.cordaCons[i].length;  // muda o comprimento ao vivo; refaz só se os elos ficarem desproporcionais
        if (p.corda[i] / nSeg > 0.06 && p.corda[i] / nSeg < 0.16) { sim.mudarCorda(i, p.corda[i]); aoMudar(); return; }
      } else if (k === 'tecido') p.tecido = Math.max(1.4, Math.min(3, v));
      else if (k === 'largura') p.largura = Math.max(0.8, Math.min(2.2, v));
      remontar(); aoMudar();
    },
    moverGancho(k, ponto, normal, refazer = false) {
      p.ganchos[k].ponto.copy(ponto); if (normal) p.ganchos[k].normal.copy(normal);
      posGanchos();
      const D = p.ganchos[0].ponto.distanceTo(p.ganchos[1].ponto);
      if (refazer || Math.abs(D - sim.D) > 0.25) remontar(refazer ? 900 : 90); else { sim.moverGancho(k, ponto); sim.D = D; }
    },
    alturaGancho(k, h) {
      const g = p.ganchos[k]; g.ponto.y = Math.max(0.3, Math.min(3.0, h));
      posGanchos(); sim.moverGancho(k, g.ponto); aoMudar();
    },
    ajustarCordas(alvo = ALVO_FUNDO, avisar = true) {  // acha a corda (igual nos dois lados) que deixa o fundo da rede vazia a ~55 cm
      const guarda = p.carga, fundo = (c) => { p.corda = [c, c]; sim.montar(p); for (let i = 0; i < 300; i++) sim.passo(); return sim.medidas().fundo; };
      p.carga = false;
      let lo = 0.02, hi = 1.6, c = lo;
      if (fundo(lo) > alvo) {  // bisseção: cada tentativa refaz a rede e deixa a gravidade acomodar
        for (let it = 0; it < 8; it++) { c = (lo + hi) / 2; if (fundo(c) > alvo) lo = c; else hi = c; }
        c = (lo + hi) / 2;
      }
      p.carga = guarda; p.corda = [c, c]; remontar(300); if (avisar) aoMudar();  // o resto se acomoda ao vivo
      return c;
    },
    balancar() { sim.balancar(); },
    alcas(v) { ganchos.forEach((g) => { g.alca.visible = v; }); },
    medidas: () => sim.medidas(),
    destruir() { redes.delete(r); },
    desenhar,
  };
  if (nova) r.ajustarCordas(ALVO_FUNDO, false);  // rede nova: cordas no comprimento certo para a distância entre os ganchos
  redes.add(r);
  return r;
}

// laço próprio da física (as redes paradas não gastam nada)
let ultimo = performance.now();
function laco(t) {
  const dt = Math.min(0.05, (t - ultimo) / 1000); ultimo = t;
  for (const r of redes) {
    if (r.sim.parado > 90) continue;
    const n = Math.max(1, Math.round(dt / PASSO));
    for (let i = 0; i < n; i++) r.sim.passo();
    r.desenhar(); pedirQuadro(0.1);  // rede se mexendo: a cena precisa ser redesenhada (site/quadro.js)
    if (r === painelRede?.rede) painelRede.medir();
  }
  requestAnimationFrame(laco);
}
requestAnimationFrame(laco);

// ---------------------------------------------------------------- painel (dentro do editor do menu Objetos)
let painelRede = null;
export function montarPainelRede(container, { salvar, aviso }) {
  const el = document.createElement('div'); el.id = 'obj-rede'; el.className = 'oculto';
  el.innerHTML = `
    <p class="dica">A rede se acomoda sozinha entre os dois ganchos. Arraste as bolinhas laranja pela parede (ou pelo teto) para mudar onde ela fica presa.</p>
    <div class="obj-botoes">
      <button id="rede-escolher" title="Clique em 2 pontos na cena: parede, pilar ou teto">Escolher os 2 pontos</button>
      <button id="rede-ajustar" title="Calcula a corda para o fundo da rede vazia ficar a ~55 cm do chão (deitado, desce para ~40 cm)">Ajustar cordas</button>
      <button id="rede-balancar">Balançar</button>
    </div>
    <p id="rede-modo" class="rede-modo oculto"></p>
    <div id="rede-dims"></div>
    <label class="obj-check"><input type="checkbox" id="rede-carga"> Com alguém deitado (~70 kg)</label>
    <label class="obj-check">Cor <input type="color" id="rede-cor"></label>
    <div id="rede-info" class="rede-info"></div>`;
  container.appendChild(el);
  const LINHAS = [
    ['g0', 'Altura do gancho 1'], ['g1', 'Altura do gancho 2'], ['corda0', 'Corda do gancho 1'], ['corda1', 'Corda do gancho 2'],
    ['tecido', 'Comprimento do tecido'], ['largura', 'Largura do tecido'],
  ];
  const ent = {};
  const ler = (r, k) => (k === 'g0' || k === 'g1' ? r.params.ganchos[+k[1]].ponto.y : k.startsWith('corda') ? r.params.corda[+k.at(-1)] : r.params[k]);
  const gravar = (r, k, v) => { if (k === 'g0' || k === 'g1') r.alturaGancho(+k[1], v); else r.definir(k, v); };
  for (const [k, rot] of LINHAS) {
    const l = document.createElement('div'); l.className = 'obj-dim';
    l.innerHTML = `<span>${rot}</span><button class="obj-mais" title="−1 cm">−</button><input type="number" min="1" max="400" step="1"><button class="obj-mais" title="+1 cm">+</button><small>cm</small>`;
    const [menos, mais] = l.querySelectorAll('button'), n = l.querySelector('input'); ent[k] = n;
    const passo = (dlt) => () => { const r = painelRede.rede; if (r) { gravar(r, k, ler(r, k) + dlt / 100); atualizar(); } };
    repetir(menos, passo(-1)); repetir(mais, passo(1));
    n.onchange = () => { const r = painelRede.rede, v = Number(n.value); if (r && v > 0) { gravar(r, k, v / 100); atualizar(); } };
    el.querySelector('#rede-dims').appendChild(l);
  }
  function atualizar() {
    const r = painelRede.rede; if (!r) return;
    for (const [k] of LINHAS) if (document.activeElement !== ent[k]) ent[k].value = Math.round(ler(r, k) * 100);
    $('rede-carga').checked = r.params.carga; $('rede-cor').value = r.params.cor;
    medir();
  }
  function medir() {
    const r = painelRede.rede; if (!r) return;
    const m = r.medidas();
    const alerta = m.curta ? '<b class="alerta">A rede não alcança os dois ganchos: aumente as cordas ou aproxime os ganchos.</b><br>' : '';
    const angOk = m.ang.every((a) => a >= 22 && a <= 40);
    $('rede-info').innerHTML = `${alerta}Distância entre os ganchos: <b>${fmtCm(m.D)}</b> · rede inteira, de ponta a ponta: ${fmtCm(m.alcance)}<br>`
      + `Fundo da rede: <b>${fmtCm(Math.max(0, m.fundo))}</b> do chão ${r.params.carga ? '(com alguém deitado)' : '(vazia)'}<br>`
      + `Ângulo das cordas: ${m.ang.map((a) => `${Math.round(a)}°`).join(' e ')} <span class="${angOk ? 'ok' : 'alerta'}">(o ideal é perto de 30°)</span>`;
  }
  $('rede-carga').onchange = (e) => { painelRede.rede?.definir('carga', e.target.checked); atualizar(); };
  $('rede-cor').oninput = (e) => painelRede.rede?.definir('cor', e.target.value);
  $('rede-balancar').onclick = () => painelRede.rede?.balancar();
  $('rede-ajustar').onclick = () => {
    const r = painelRede.rede; if (!r) return;
    aviso('Calculando as cordas…');
    setTimeout(() => {
      const c = r.ajustarCordas();
      atualizar(); aviso(`Cordas de ${fmtCm(c)} de cada lado: o fundo da rede vazia fica a ~${fmtCm(ALVO_FUNDO)} do chão.`);
    }, 30);
  };
  // escolher os dois pontos clicando na cena
  const modo = $('rede-modo');
  $('rede-escolher').onclick = () => {
    if (!painelRede.rede) return;
    painelRede.escolhendo = painelRede.escolhendo ? null : { pontos: [] };
    $('rede-escolher').classList.toggle('ativo', !!painelRede.escolhendo);
    modo.textContent = 'Clique no 1º ponto (parede, pilar ou teto)…'; modo.classList.toggle('oculto', !painelRede.escolhendo);
  };
  painelRede = {
    rede: null, escolhendo: null, el, atualizar, medir,
    mostrar(r) {
      painelRede.rede = r; el.classList.toggle('oculto', !r);
      if (!r) { painelRede.escolhendo = null; modo.classList.add('oculto'); $('rede-escolher').classList.remove('ativo'); }
      atualizar();
    },
    clique(ndc) {  // true = o clique foi usado para escolher um ponto
      const e = painelRede.escolhendo, r = painelRede.rede; if (!e || !r) return false;
      const s = superficieNaTela(ndc);
      if (!s) { aviso('Clique numa parede, num pilar ou no teto.'); return true; }
      if (s.normal.y > 0.6) { aviso('Esse ponto é um piso ou o tampo de um móvel: escolha uma parede, um pilar ou o teto.'); return true; }
      e.pontos.push({ ponto: s.ponto.addScaledVector(s.normal, 0.03), normal: s.normal });
      if (e.pontos.length === 1) { modo.textContent = 'Agora clique no 2º ponto…'; r.moverGancho(0, e.pontos[0].ponto, e.pontos[0].normal); return true; }
      const D = e.pontos[0].ponto.distanceTo(e.pontos[1].ponto);
      if (D < 1.2) { e.pontos.pop(); aviso(`Os pontos estão a ${fmtCm(D)}: para uma rede, escolha pontos a pelo menos 1,20 m um do outro.`); return true; }
      r.moverGancho(1, e.pontos[1].ponto, e.pontos[1].normal, true);
      painelRede.escolhendo = null; modo.classList.add('oculto'); $('rede-escolher').classList.remove('ativo');
      if (D > 4.8) aviso('Os ganchos estão longe: talvez a rede não alcance. Use "Ajustar cordas".');
      atualizar(); salvar();
      return true;
    },
  };
  return painelRede;
}

function repetir(b, fn) {  // clique = 1 passo; segurar = vários (como no editor de tamanho)
  let t1, t2;
  const parar = () => { clearTimeout(t1); clearInterval(t2); };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); t1 = setTimeout(() => { t2 = setInterval(fn, 70); }, 380); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, parar));
}
