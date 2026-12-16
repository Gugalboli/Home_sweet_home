// Física do menu Objetos (site/objetos.js): os objetos não atravessam paredes, móveis fixos nem uns aos outros,
// encostam (ímã) nas paredes e nos móveis, se alinham com os vizinhos e mostram as distâncias (cotas).
//
// Como funciona (tudo em 2D, no plano do piso, com a faixa de altura de cada peça):
//  - obstáculos fixos: paredes (polígonos de planta_geometria.json quebrados em retângulos) e as caixas das
//    malhas do modelo (móveis embutidos, mureta, box, vergas e peitoris); portas ficam de fora (abrem e fecham);
//  - cada objeto colocado vira um conjunto de caixas, uma por peça (tampo, pé, encosto...), então a cadeira entra
//    embaixo do tampo da mesa e um quadro passa por cima da cabeceira da cama;
//  - colisão por eixos separadores (SAT) entre caixas giradas; ao arrastar, o objeto anda em passos de 4 cm e é
//    empurrado para fora do que tocar: desliza rente à parede em vez de atravessá-la;
//  - objetos de parede andam pela superfície da parede (giram sozinhos ao trocar de parede); os de teto ficam
//    presos ao teto; os "apoiáveis" (micro-ondas, luminária de mesa) pousam na superfície sob o cursor;
//  - Alt (ou a caixa "Física" desligada) solta o objeto: sem colisão nem ímã.
import * as THREE from 'three';

const EPS = 0.0015;         // folga mínima para considerar que duas caixas se tocam (m)
const FOLGA_V = 0.006;      // sobreposição vertical mínima para haver choque (pousar em cima não é choque)
const PASSO = 0.04;         // passo do arraste (m): menor que meia parede, para não atravessar
const IMA = 0.05;           // encosta sozinho quando chega a 5 cm de uma parede ou móvel
const IMA_ALINHAR = 0.03;   // alinha bordas e centros com outros objetos a menos de 3 cm
const IMA_ALTURA = 0.04;    // quadros: centro a 1,50 m e alinhamento com vizinhos
const CENTRO_QUADRO = 1.5;  // altura usual do centro de um quadro (galerias: 1,45 a 1,55 m)
const TOL_PEN = 0.004;      // penetração tolerada depois de resolver (m)

const fmtCm = (d) => (d >= 1 ? `${d.toFixed(2).replace('.', ',')} m` : `${Math.round(d * 100)} cm`);

// polígono retilíneo (lista de pontos [x, y]) -> retângulos {x0, x1, z0, z1}
export function retangulos(poli) {
  const xs = [...new Set(poli.map((p) => p[0]))].sort((a, b) => a - b), zs = [...new Set(poli.map((p) => p[1]))].sort((a, b) => a - b);
  const dentro = (x, z) => {
    let d = false;
    for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
      const [xi, zi] = poli[i], [xj, zj] = poli[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) d = !d;
    }
    return d;
  };
  let abertos = new Map(); const out = [];
  for (let j = 0; j < zs.length - 1; j++) {  // faixas contínuas em x em cada linha; linhas iguais viram um retângulo só
    const zm = (zs[j] + zs[j + 1]) / 2, faixas = [];
    for (let i = 0; i < xs.length - 1; i++) {
      if (!dentro((xs[i] + xs[i + 1]) / 2, zm)) continue;
      const f = faixas[faixas.length - 1];
      if (f && f[1] === xs[i]) f[1] = xs[i + 1]; else faixas.push([xs[i], xs[i + 1]]);
    }
    const novos = new Map();
    for (const [a, b] of faixas) {
      const k = `${a},${b}`, r = abertos.get(k);
      if (r) { r.z1 = zs[j + 1]; novos.set(k, r); } else { const n = { x0: a, x1: b, z0: zs[j], z1: zs[j + 1] }; out.push(n); novos.set(k, n); }
    }
    abertos = novos;
  }
  return out;
}

// caixa: centro (cx, cz), meias medidas (hx, hz) nos eixos u e v, faixa de altura (y0, y1) e envelope (x0..x1, z0..z1)
function caixaAlinhada(x0, x1, z0, z1, y0, y1, extra = {}) {
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, ux: 1, uz: 0, vx: 0, vz: 1, y0, y1, x0, x1, z0, z1, ...extra };
}
// separação por eixos: null se não se tocam; senão a menor sobreposição e a direção para empurrar a para fora de b
function sat(a, b) {
  let min = Infinity, ax = 0, az = 0;
  const eixos = [a.ux, a.uz, a.vx, a.vz, b.ux, b.uz, b.vx, b.vz];
  for (let i = 0; i < 8; i += 2) {
    const lx = eixos[i], lz = eixos[i + 1];
    const ra = a.hx * Math.abs(a.ux * lx + a.uz * lz) + a.hz * Math.abs(a.vx * lx + a.vz * lz);
    const rb = b.hx * Math.abs(b.ux * lx + b.uz * lz) + b.hz * Math.abs(b.vx * lx + b.vz * lz);
    const d = (a.cx - b.cx) * lx + (a.cz - b.cz) * lz, o = ra + rb - Math.abs(d);
    if (o <= EPS) return null;
    if (o < min) { min = o; const s = d < 0 ? -1 : 1; ax = lx * s; az = lz * s; }
  }
  return { o: min, x: ax, z: az };
}
const vSobre = (a, b) => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > FOLGA_V;
const envSobre = (a, b, e = EPS) => a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.z0 < b.z1 - e && b.z0 < a.z1 - e;
const dentroCaixa = (b, x, z) => {
  const dx = x - b.cx, dz = z - b.cz;
  return Math.abs(dx * b.ux + dz * b.uz) <= b.hx + 1e-4 && Math.abs(dx * b.vx + dz * b.vz) <= b.hz + 1e-4;
};

export function criarFisica({ scene, camera, geo, colisores, porId, colocados, caixa }) {
  const PE = geo.pe_direito ?? 2.6;
  const [ex0, ey0, ex1, ey1] = geo.externo;
  const V = new THREE.Vector3();
  let ativa = true;
  try { ativa = localStorage.getItem('hsh.fisica') !== '0'; } catch { /* modo anônimo */ }

  // ---------------------------------------------------------------- obstáculos fixos
  scene.updateMatrixWorld(true);
  const fixos = [];
  for (const p of geo.paredes) for (const r of retangulos(p.externo)) fixos.push(caixaAlinhada(r.x0, r.x1, r.z0, r.z1, -1, PE + 1, { nome: 'parede' }));
  const ehPorta = (o) => { for (let p = o; p; p = p.parent) if (/^(Porta|PortaPivo|Vidro_porta)/.test(p.name)) return true; return false; };
  const superficies = [], vidro = (m) => /vidro|Vidro|Box_/.test(m.name) || m.material?.transparent;  // malhas fixas onde dá para pendurar (paredes, laterais de armário) ou apoiar (bancada)
  const bx = new THREE.Box3();
  for (const m of colisores) {
    if (m.userData.objeto || ehPorta(m)) continue;
    superficies.push(m);
    if (/^Parede_\d+(_\d+)?$/.test(m.name) || /tomada|fresta|puxador/.test(m.name)) continue;  // paredes já vieram do polígono
    bx.setFromObject(m);
    if (bx.isEmpty()) continue;
    fixos.push(caixaAlinhada(bx.min.x, bx.max.x, bx.min.z, bx.max.z, bx.min.y, bx.max.y, { nome: m.name }));
  }

  // ---------------------------------------------------------------- caixas dos objetos colocados
  const locais = new Map();  // id do catálogo -> { caixas: [...], uniao } em coordenadas do objeto, sem escala
  function caixasLocais(c) {
    if (locais.has(c.id)) return locais.get(c.id);
    const o = c.obj; o.updateMatrixWorld(true);
    const inv = o.matrixWorld.clone().invert(), M = new THREE.Matrix4(), lista = [];
    for (const m of c.malhas) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      M.multiplyMatrices(inv, m.matrixWorld);
      const b = m.geometry.boundingBox.clone().applyMatrix4(M);
      const t = b.getSize(V);
      if (Math.max(t.x, t.y, t.z) < 0.012) continue;  // parafusos, botões: não contam
      lista.push(b);
    }
    // tira caixas contidas em outras (detalhes sobre uma peça maior)
    const caixas = lista.filter((b, i) => !lista.some((o2, j) => j !== i && o2.containsBox(b) && !(b.equals(o2) && j > i)));
    const uniao = new THREE.Box3(); caixas.forEach((b) => uniao.union(b));
    const r = { caixas, uniao }; locais.set(c.id, r); return r;
  }
  const chaveDe = (o) => `${o.position.x},${o.position.y},${o.position.z},${o.rotation.y},${o.scale.x},${o.scale.y},${o.scale.z}`;
  function paraMundo(o, b) {  // Box3 local -> caixa girada no mundo
    const th = o.rotation.y, cs = Math.cos(th), sn = Math.sin(th), s = o.scale, p = o.position;
    const lx = ((b.min.x + b.max.x) / 2) * s.x, lz = ((b.min.z + b.max.z) / 2) * s.z;
    const hx = ((b.max.x - b.min.x) / 2) * s.x, hz = ((b.max.z - b.min.z) / 2) * s.z;
    const cx = p.x + lx * cs + lz * sn, cz = p.z - lx * sn + lz * cs;
    const exx = hx * Math.abs(cs) + hz * Math.abs(sn), ezz = hx * Math.abs(sn) + hz * Math.abs(cs);
    return { cx, cz, hx, hz, ux: cs, uz: -sn, vx: sn, vz: cs, y0: p.y + b.min.y * s.y, y1: p.y + b.max.y * s.y, x0: cx - exx, x1: cx + exx, z0: cz - ezz, z1: cz + ezz };
  }
  function mundo(c) {  // caixas no mundo (refeitas só quando o objeto muda)
    const k = chaveDe(c.obj);
    if (c._fis?.k !== k) {
      const L = caixasLocais(c), cx = L.caixas.map((b) => paraMundo(c.obj, b)), u = paraMundo(c.obj, L.uniao);
      c._fis = { k, caixas: cx, uniao: u };
    }
    return c._fis;
  }
  const tipoDe = (c) => porId[c.id]?.tipo ?? 'piso';
  // a rede (rede.js) tem física própria, de pano, e o tapete fica no chão, por baixo dos móveis: os dois ficam fora da colisão
  const tapete = (c) => !!porId[c.id]?.tapete;
  const solidos = () => colocados.filter((o) => !o.rede && !tapete(o));
  function apoiavel(c) {
    const it = porId[c.id]; if (!it) return false;
    if (it.apoiavel !== undefined) return !!it.apoiavel;
    if (it.tipo === 'parede' || it.tipo === 'teto') return false;
    const s = c.obj.scale;
    return it.altura * s.y <= 0.7 && Math.max(it.largura * s.x, it.profundidade * s.z) <= 0.7;
  }

  // ---------------------------------------------------------------- colisão
  function obstaculos(c, ignorar) {  // [{caixas, uniao}] de tudo que pode bater em c
    const out = [{ caixas: fixos, uniao: null }];
    if (tapete(c)) return out;  // o tapete só bate nas paredes e nos móveis fixos
    for (const o of solidos()) if (o !== c && !ignorar?.includes(o)) out.push(mundo(o));
    return out;
  }
  function piorChoque(c, ignorar) {  // o choque mais fundo de c com qualquer coisa (ou null)
    const eu = mundo(c); let pior = null;
    for (const grupo of obstaculos(c, ignorar)) {
      if (grupo.uniao && !(envSobre(eu.uniao, grupo.uniao) && vSobre(eu.uniao, grupo.uniao))) continue;
      for (const b of grupo.caixas) {
        if (!envSobre(eu.uniao, b) || !vSobre(eu.uniao, b)) continue;
        for (const a of eu.caixas) {
          if (!envSobre(a, b) || !vSobre(a, b)) continue;
          const r = sat(a, b);
          if (r && (!pior || r.o > pior.o)) { pior = r; pior.b = b; }
        }
      }
    }
    return pior;
  }
  const penetracao = (c, ignorar) => piorChoque(c, ignorar)?.o ?? 0;
  // empurra c para fora do que estiver tocando; noPlano = normal da parede (quadros só deslizam na parede)
  function resolver(c, ignorar, noPlano = null) {
    const o = c.obj;
    for (let i = 0; i < 10; i++) {
      const r = piorChoque(c, ignorar); if (!r) return 0;
      let x = r.x * (r.o + 0.0005), z = r.z * (r.o + 0.0005);
      if (noPlano) {
        const dn = x * noPlano.x + z * noPlano.z; x -= dn * noPlano.x; z -= dn * noPlano.z;
        if (Math.hypot(x, z) < 0.3 * r.o) return r.o;  // o choque é de frente para a parede: não dá para resolver deslizando
      }
      o.position.x += x; o.position.z += z;
    }
    return penetracao(c, ignorar);
  }

  // ---------------------------------------------------------------- folgas (cotas e ímã)
  // distância livre de c até o obstáculo mais próximo em cada direção (x-, x+, z-, z+) e para baixo
  function folgas(c, ignorar) {
    const eu = mundo(c), r = { xm: null, xp: null, zm: null, zp: null, baixo: null };
    const guarda = (k, d, a, b, eixo) => { if (d >= -0.003 && (!r[k] || d < r[k].d)) r[k] = { d: Math.max(0, d), a, b, eixo }; };
    const testar = (a, b) => {
      const yo = vSobre(a, b), zo = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.005, xo = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.005;
      if (yo && zo) { if (b.x0 >= a.x1 - 0.003) guarda('xp', b.x0 - a.x1, a, b, 'x'); if (b.x1 <= a.x0 + 0.003) guarda('xm', a.x0 - b.x1, a, b, 'x'); }
      if (yo && xo) { if (b.z0 >= a.z1 - 0.003) guarda('zp', b.z0 - a.z1, a, b, 'z'); if (b.z1 <= a.z0 + 0.003) guarda('zm', a.z0 - b.z1, a, b, 'z'); }
      if (xo && zo && b.y1 <= a.y0 + 0.003) guarda('baixo', a.y0 - b.y1, a, b, 'y');
    };
    for (const grupo of obstaculos(c, ignorar)) for (const b of grupo.caixas) for (const a of eu.caixas) testar(a, b);
    const chao = eu.uniao.y0;  // o piso também conta, para baixo
    if (!r.baixo || chao < r.baixo.d) r.baixo = { d: Math.max(0, chao), a: eu.uniao, b: null, eixo: 'y' };
    return r;
  }

  // ---------------------------------------------------------------- guias, cotas e pegada (visual)
  const matGuia = new THREE.LineBasicMaterial({ color: 0xd81b60, depthTest: false, transparent: true });
  const matCota = new THREE.LineBasicMaterial({ color: 0x1565c0, depthTest: false, transparent: true });
  const linhas = (mat) => { const l = new THREE.LineSegments(new THREE.BufferGeometry(), mat); l.renderOrder = 999; l.frustumCulled = false; scene.add(l); return l; };
  const guias = linhas(matGuia), cotas = linhas(matCota);
  const pegada = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe67e22, transparent: true, opacity: 0.28, depthWrite: false }));
  pegada.renderOrder = 998; pegada.visible = false; scene.add(pegada);
  const rotulos = document.createElement('div'); rotulos.id = 'cotas'; document.body.appendChild(rotulos);
  let ancoras = [];  // [{el, p: Vector3}]
  const setSeg = (l, segs) => {
    const arr = new Float32Array(segs.flat(2));
    l.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3)); l.geometry.computeBoundingSphere(); l.visible = segs.length > 0;
  };
  let guiasAtuais = [], tGuias = null;
  function mostrarGuias(g) { guiasAtuais = g; setSeg(guias, g); clearTimeout(tGuias); if (g.length) tGuias = setTimeout(() => setSeg(guias, []), 1500); }

  function desenharCotas(c, visivel) {
    const segs = []; ancoras.forEach((a) => a.el.remove()); ancoras = [];
    pegada.visible = false;
    if (!c || !visivel || !ativa) { setSeg(cotas, []); return; }
    const tipo = tipoDe(c), f = folgas(c), eu = mundo(c);
    const rotulo = (p, txt, cls = '') => { const el = document.createElement('span'); el.textContent = txt; el.className = cls; rotulos.appendChild(el); ancoras.push({ el, p }); };
    const cota = (k) => {
      const g = f[k]; if (!g || g.d > 4 || g.d < 0.005) return;
      const { a, b } = g;
      let p0, p1;
      if (g.eixo === 'x') {
        const z = (Math.max(a.z0, b.z0) + Math.min(a.z1, b.z1)) / 2, y = Math.max(a.y0, b.y0, 0) + Math.min(0.5, (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0, 0)) / 2);
        p0 = [k === 'xp' ? a.x1 : a.x0, y, z]; p1 = [k === 'xp' ? b.x0 : b.x1, y, z];
      } else if (g.eixo === 'z') {
        const x = (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2, y = Math.max(a.y0, b.y0, 0) + Math.min(0.5, (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0, 0)) / 2);
        p0 = [x, y, k === 'zp' ? a.z1 : a.z0]; p1 = [x, y, k === 'zp' ? b.z0 : b.z1];
      } else {
        const x = b ? (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2 : (a.x0 + a.x1) / 2, z = b ? (Math.max(a.z0, b.z0) + Math.min(a.z1, b.z1)) / 2 : (a.z0 + a.z1) / 2;
        p0 = [x, a.y0, z]; p1 = [x, b ? b.y1 : 0, z];
      }
      segs.push([p0, p1]);
      const t = 0.03;  // tracinhos nas pontas
      if (g.eixo === 'y') segs.push([[p0[0] - t, p0[1], p0[2]], [p0[0] + t, p0[1], p0[2]]], [[p1[0] - t, p1[1], p1[2]], [p1[0] + t, p1[1], p1[2]]]);
      else for (const p of [p0, p1]) segs.push([[p[0], p[1] - t, p[2]], [p[0], p[1] + t, p[2]]]);
      const txt = g.eixo === 'y' ? `${fmtCm(g.d)} ${b ? 'até o móvel' : 'do chão'}` : fmtCm(g.d);
      rotulo(new THREE.Vector3((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), txt);
    };
    if (tipo === 'parede') {
      const lado = Math.abs(Math.sin(c.obj.rotation.y)) < 0.5 ? ['xm', 'xp'] : ['zm', 'zp'];  // ao longo da parede
      lado.forEach(cota); cota('baixo');
      rotulo(new THREE.Vector3(c.obj.position.x, eu.uniao.y1 + 0.06, c.obj.position.z), `centro a ${fmtCm(c.obj.position.y)} do chão`, 'leve');
    } else {
      ['xm', 'xp', 'zm', 'zp'].forEach(cota);
      if (eu.uniao.y0 > 0.02 && tipo !== 'teto') cota('baixo');
      // pegada no piso (ou na superfície de apoio)
      const u = eu.uniao;
      pegada.position.set(u.cx, Math.max(0, u.y0) + 0.004, u.cz); pegada.rotation.y = c.obj.rotation.y;
      pegada.scale.set(u.hx * 2, 1, u.hz * 2); pegada.visible = tipo !== 'teto';
    }
    setSeg(cotas, segs);
  }
  function posicionarRotulos() {
    for (const a of ancoras) {
      V.copy(a.p).project(camera);
      const fora = V.z > 1 || Math.abs(V.x) > 1.1 || Math.abs(V.y) > 1.1;
      a.el.style.display = fora ? 'none' : '';
      if (!fora) a.el.style.transform = `translate(${((V.x + 1) / 2) * innerWidth}px, ${((1 - V.y) / 2) * innerHeight}px) translate(-50%, -50%)`;
    }
    requestAnimationFrame(posicionarRotulos);
  }
  requestAnimationFrame(posicionarRotulos);

  // ---------------------------------------------------------------- ímã: encostar e alinhar
  function imantar(c, ignorar) {
    const o = c.obj, g = [], f = folgas(c, ignorar), antes = o.position.clone();
    let tx = false, tz = false;
    for (const [m, p, eixo] of [['xm', 'xp', 'x'], ['zm', 'zp', 'z']]) {
      const a = f[m], b = f[p];
      const d = a && a.d > 0.0005 && a.d < IMA && (!b || a.d <= b.d) ? -a.d : b && b.d > 0.0005 && b.d < IMA ? b.d : 0;
      if (!d) continue;
      if (eixo === 'x') o.position.x += d; else o.position.z += d;
      if (penetracao(c, ignorar) > TOL_PEN) { if (eixo === 'x') o.position.x -= d; else o.position.z -= d; } else if (eixo === 'x') tx = true; else tz = true;
    }
    // alinhar bordas e centros com outros objetos (o que não estiver encostado)
    const eu = mundo(c).uniao;
    for (const eixo of ['x', 'z']) {
      if ((eixo === 'x' && tx) || (eixo === 'z' && tz)) continue;
      const k0 = `${eixo}0`, k1 = `${eixo}1`, kc = `c${eixo}`;
      let melhor = null;
      for (const ob of solidos()) {
        if (ob === c || ignorar?.includes(ob) || tipoDe(ob) === 'parede') continue;
        const u = mundo(ob).uniao;
        for (const [mk, ok] of [[k0, k0], [k1, k1], [k0, k1], [k1, k0], [kc, kc]]) {
          const d = u[ok] - eu[mk];
          if (Math.abs(d) < IMA_ALINHAR && (!melhor || Math.abs(d) < Math.abs(melhor.d))) melhor = { d, u, v: u[ok] };
        }
      }
      if (!melhor || Math.abs(melhor.d) < 1e-4) continue;
      if (eixo === 'x') o.position.x += melhor.d; else o.position.z += melhor.d;
      if (penetracao(c, ignorar) > TOL_PEN) { if (eixo === 'x') o.position.x -= melhor.d; else o.position.z -= melhor.d; continue; }
      const e2 = mundo(c).uniao, u = melhor.u, y = 0.01;
      g.push(eixo === 'x'
        ? [[melhor.v, y, Math.min(e2.z0, u.z0) - 0.15], [melhor.v, y, Math.max(e2.z1, u.z1) + 0.15]]
        : [[Math.min(e2.x0, u.x0) - 0.15, y, melhor.v], [Math.max(e2.x1, u.x1) + 0.15, y, melhor.v]]);
    }
    // guias rosas onde encostou
    const e3 = mundo(c).uniao;
    if (tx) { const x = f.xm && Math.abs(o.position.x - antes.x + f.xm.d) < 1e-3 ? e3.x0 : e3.x1; g.push([[x, 0.01, e3.z0 - 0.2], [x, 0.01, e3.z1 + 0.2]]); }
    if (tz) { const z = f.zm && Math.abs(o.position.z - antes.z + f.zm.d) < 1e-3 ? e3.z0 : e3.z1; g.push([[e3.x0 - 0.2, 0.01, z], [e3.x1 + 0.2, 0.01, z]]); }
    return g;
  }
  // quadros: centro a 1,50 m, alinhados com os vizinhos da mesma parede e centralizados sobre o móvel de baixo
  function imantarParede(c) {
    const o = c.obj, g = [], th = o.rotation.y, n = { x: Math.sin(th), z: Math.cos(th) }, t = { x: Math.cos(th), z: -Math.sin(th) };
    const eu = mundo(c).uniao, h = eu.y1 - eu.y0, larg = eu.hx * 2;
    const tan = (p) => p.x * t.x + p.z * t.z, nor = (p) => p.x * n.x + p.z * n.z;
    const meu = tan(o.position);
    // altura
    let dy = null, yGuia = null;
    const prop = (d, y) => { if (Math.abs(d) < IMA_ALTURA && (dy === null || Math.abs(d) < Math.abs(dy))) { dy = d; yGuia = y; } };
    prop(CENTRO_QUADRO - o.position.y, CENTRO_QUADRO);
    const vizinhos = solidos().filter((ob) => ob !== c && tipoDe(ob) === 'parede' && Math.abs(Math.cos(ob.obj.rotation.y - th) - 1) < 1e-3 && Math.abs(nor(ob.obj.position) - nor(o.position)) < 0.06);
    for (const ob of vizinhos) {
      const u = mundo(ob).uniao;
      prop(ob.obj.position.y - o.position.y, ob.obj.position.y); prop(u.y1 - eu.y1, u.y1); prop(u.y0 - eu.y0, u.y0);
    }
    if (dy !== null) {
      o.position.y += dy;
      if (penetracao(c) > TOL_PEN) o.position.y -= dy;
      else {
        const a = meu - larg / 2 - 0.4, b = meu + larg / 2 + 0.4, nn = nor(o.position) + 0.005;
        g.push([[t.x * a + n.x * nn, yGuia, t.z * a + n.z * nn], [t.x * b + n.x * nn, yGuia, t.z * b + n.z * nn]]);
      }
    }
    // ao longo da parede: centro sobre um móvel na frente (cama, mesa) ou alinhado com um quadro vizinho
    let dt = null, alvo = null;
    for (const ob of solidos()) {
      if (ob === c || (tipoDe(ob) === 'parede' && !vizinhos.includes(ob))) continue;
      const u = mundo(ob).uniao, centro = tan({ x: u.cx, z: u.cz }), dist = nor({ x: u.cx, z: u.cz }) - nor(o.position);
      if (tipoDe(ob) !== 'parede' && (dist < -0.05 || dist > 1.5 || u.y1 > eu.y0 + 0.05)) continue;
      const d = centro - meu;
      if (Math.abs(d) < IMA_ALINHAR + 0.01 && (dt === null || Math.abs(d) < Math.abs(dt))) { dt = d; alvo = u; }
    }
    if (dt !== null) {
      o.position.x += t.x * dt; o.position.z += t.z * dt;
      if (penetracao(c) > TOL_PEN) { o.position.x -= t.x * dt; o.position.z -= t.z * dt; } else {
        const x = o.position.x + n.x * 0.005, z = o.position.z + n.z * 0.005;
        g.push([[x, Math.min(alvo.y1, eu.y0) , z], [x, Math.max(alvo.y1, mundo(c).uniao.y1) + 0.1, z]]);
      }
    }
    return g;
  }

  // ---------------------------------------------------------------- arrastar
  const ray = new THREE.Raycaster();
  function alturaTeto(c) { const L = caixasLocais(c); return PE - L.uniao.max.y * c.obj.scale.y; }
  // objetos em cima de c (luminária na mesa) andam junto com ele
  function passageiros(c) {
    if (tipoDe(c) === 'parede') return [];
    const eu = mundo(c);
    return solidos().filter((o) => {
      if (o === c || tipoDe(o) === 'parede' || tipoDe(o) === 'teto') return false;
      const u = mundo(o).uniao;
      if (u.y0 < 0.03) return false;
      return eu.caixas.some((b) => dentroCaixa(b, u.cx, u.cz) && Math.abs(b.y1 - u.y0) < 0.02);
    });
  }
  function inicio(c, hit, plano) {
    const o = c.obj, a = { inicio: o.position.clone(), rot: o.rotation.y, carga: passageiros(c), plano };
    a.desl = o.position.clone().sub(hit.point);
    if (tipoDe(c) === 'parede') {
      const t = { x: Math.cos(o.rotation.y), z: -Math.sin(o.rotation.y) };
      a.offT = a.desl.x * t.x + a.desl.z * t.z; a.offY = a.desl.y;
    }
    a.cargaPos = a.carga.map((p) => p.obj.position.clone());
    return a;
  }
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  // anda até (x, z) em passos curtos, desviando do que tocar
  function varrer(c, x, z, ignorar) {
    const o = c.obj;
    const valido0 = resolver(c, ignorar) <= TOL_PEN;
    const n = Math.ceil(Math.hypot(x - o.position.x, z - o.position.z) / PASSO) + 4;
    let ok = o.position.clone();
    for (let i = 0; i < n; i++) {  // passos de no máximo 4 cm; depois de cada um, sai de dentro do que tocou
      const dx = x - o.position.x, dz = z - o.position.z, L = Math.hypot(dx, dz);
      if (L < 1e-4) break;
      const k = Math.min(1, PASSO / L);
      o.position.x += dx * k; o.position.z += dz * k;
      const pen = resolver(c, ignorar);
      if (pen > TOL_PEN && valido0) { o.position.copy(ok); break; }
      if (o.position.distanceTo(ok) < 1e-4) break;  // travou (encostado): não adianta insistir
      ok = o.position.clone();
    }
  }
  // superfície horizontal sob o cursor (piso, bancada, tampo de mesa, prateleira)
  function superficieSob(raio, c, ignorar) {
    const alvos = superficies.slice();
    for (const o of solidos()) if (o !== c && !ignorar.includes(o) && tipoDe(o) !== 'parede') alvos.push(...o.malhas);
    for (const h of raio.intersectObjects(alvos, false)) {
      if (!h.face) continue;
      const nn = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (nn.y > 0.7) return h.point;
      if (Math.abs(nn.y) < 0.3) break;  // bateu numa lateral: cai para o piso
    }
    const p = new THREE.Vector3();
    return raio.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null;
  }
  function arrastar(c, raio, a, solto) {
    const o = c.obj, tipo = tipoDe(c), antes = o.position.clone(), ign = a.carga;
    let g = [];
    if (tipo === 'parede') {
      const h = raio.intersectObjects(superficies, false).find((x) => x.face && !vidro(x.object) && Math.abs(x.face.normal.clone().transformDirection(x.object.matrixWorld).y) < 0.35);
      if (!h) return false;
      const nn = h.face.normal.clone().transformDirection(h.object.matrixWorld); nn.y = 0; nn.normalize();
      const th = Math.atan2(nn.x, nn.z), t = { x: Math.cos(th), z: -Math.sin(th) };
      const L = caixasLocais(c), s = o.scale;
      o.rotation.y = th;
      o.position.set(h.point.x + nn.x * 0.002 + t.x * a.offT, 0, h.point.z + nn.z * 0.002 + t.z * a.offT);
      o.position.y = lim(h.point.y + a.offY, 0.02 - L.uniao.min.y * s.y, PE - 0.01 - L.uniao.max.y * s.y);
      if (!solto) {
        const pen = resolver(c, [], nn);
        if (pen > TOL_PEN) { o.position.copy(antes); o.rotation.y = a.ultRot ?? o.rotation.y; return true; }
        g = imantarParede(c);
      }
      a.ultRot = o.rotation.y;
    } else {
      let alvo = null, y = o.position.y;
      if (apoiavel(c) && !solto) {
        const p = superficieSob(raio, c, ign); if (!p) return false;
        alvo = p.add(V.set(a.desl.x, 0, a.desl.z)); y = p.y;
      } else {
        const p = new THREE.Vector3(); if (!raio.ray.intersectPlane(a.plano, p)) return false;
        alvo = p.add(a.desl);
      }
      if (tipo === 'teto') y = alturaTeto(c);
      alvo.x = lim(alvo.x, ex0, ex1); alvo.z = lim(alvo.z, ey0, ey1);
      if (solto) { o.position.x = alvo.x; o.position.z = alvo.z; }
      else {
        if (Math.abs(y - o.position.y) > 1e-4) {  // subiu ou desceu de superfície: troca a altura antes de andar
          const y0 = o.position.y; o.position.y = y;
          if (resolver(c, ign) > TOL_PEN) o.position.y = y0;
        }
        varrer(c, alvo.x, alvo.z, ign);
        g = imantar(c, ign);
      }
    }
    // a carga (o que está em cima) acompanha
    const d = o.position.clone().sub(antes);
    for (const p of a.carga) p.obj.position.add(d);
    mostrarGuias(g);
    return true;
  }

  // ---------------------------------------------------------------- ações do painel
  // depois de mudar posição, giro ou tamanho pelos campos: sai de dentro das coisas e pousa no lugar certo
  function acomodar(c, campo) {
    if (!ativa || !c) return;
    const o = c.obj, tipo = tipoDe(c);
    if (campo === 'rotacao' && tipo !== 'parede') {  // ímã de ângulo: perto de 0/90/180/270 vira exato
      const g = o.rotation.y / (Math.PI / 2), r = Math.round(g);
      if (Math.abs(g - r) * 90 < 4) o.rotation.y = r * (Math.PI / 2);
    }
    if (tipo === 'teto') o.position.y = alturaTeto(c);
    if (tipo === 'parede') { resolver(c, [], { x: Math.sin(o.rotation.y), z: Math.cos(o.rotation.y) }); return; }
    if (campo === 'altura') return;  // a altura digitada é respeitada (ex.: prateleira suspensa)
    resolver(c, passageiros(c));
  }
  // encosta o objeto (anda até tocar) para trás, para a esquerda ou para a direita (vistos de frente para o objeto)
  function encostar(c, lado = 'tras') {
    const o = c.obj, tipo = tipoDe(c);
    if (tipo !== 'parede') {  // alinha o giro com as paredes se estiver quase reto
      const g = o.rotation.y / (Math.PI / 2), r = Math.round(g);
      if (Math.abs(g - r) * 90 < 20) o.rotation.y = r * (Math.PI / 2);
    }
    const th = o.rotation.y, f = { x: Math.sin(th), z: Math.cos(th) }, dx = { x: Math.cos(th), z: -Math.sin(th) };
    const dir = lado === 'tras' ? { x: -f.x, z: -f.z } : lado === 'esq' ? { x: -dx.x, z: -dx.z } : lado === 'dir' ? dx : f;
    const carga = passageiros(c), cargaPos = carga.map((p) => p.obj.position.clone()), ini = o.position.clone();
    const plano = tipo === 'parede' ? f : null;
    if (resolver(c, carga, plano) > TOL_PEN) { o.position.copy(ini); return false; }
    const base = o.position.clone(), passo = 0.02, max = 3.5;
    let k = 0;
    const em = (s) => { o.position.set(base.x + dir.x * s, base.y, base.z + dir.z * s); return penetracao(c, carga) > 0; };
    while (k * passo < max && !em((k + 1) * passo)) k++;
    if (k * passo >= max) { o.position.copy(ini); return false; }
    let lo = k * passo, hi = (k + 1) * passo;  // refina até o milímetro
    for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (em(m)) hi = m; else lo = m; }
    em(lo);
    const d = o.position.clone().sub(ini);
    carga.forEach((p, i) => p.obj.position.copy(cargaPos[i]).add(d));
    return true;
  }
  // tira da parede e de dentro dos outros todos os objetos (e põe os de teto no teto)
  function ajeitarTodos() {
    let n = 0;
    for (const c of solidos()) {
      const p = c.obj.position.clone();
      if (tipoDe(c) === 'teto') c.obj.position.y = alturaTeto(c);
      if (tipoDe(c) === 'parede') resolver(c, [], { x: Math.sin(c.obj.rotation.y), z: Math.cos(c.obj.rotation.y) }); else resolver(c, passageiros(c));
      if (p.distanceTo(c.obj.position) > 1e-4) n++;
    }
    return n;
  }
  // posição livre para um objeto novo (se nasceu dentro de algo, é empurrado para fora)
  function soltarNovo(c) {
    if (!ativa) return;
    if (tipoDe(c) === 'teto') c.obj.position.y = alturaTeto(c);
    if (tipoDe(c) === 'parede') return;
    if (resolver(c) > TOL_PEN) {  // tenta em volta, em anéis de 20 cm
      const p0 = c.obj.position.clone();
      for (let r = 0.2; r <= 1.6; r += 0.2) for (let a = 0; a < 8; a++) {
        c.obj.position.set(p0.x + r * Math.cos(a * Math.PI / 4), p0.y, p0.z + r * Math.sin(a * Math.PI / 4));
        if (penetracao(c) <= TOL_PEN) return;
      }
      c.obj.position.copy(p0);
    }
  }
  function mostrar(c, visivel) {  // chamado a cada mudança: cor da caixa (vermelha = encostando dentro de algo) e cotas
    const pen = c && ativa ? penetracao(c) : 0;
    caixa?.material.color.set(pen > 0.01 ? 0xd32f2f : 0xe67e22);
    desenharCotas(c, visivel);
    return pen;
  }
  return {
    get ativa() { return ativa; },
    set ativa(v) { ativa = !!v; try { localStorage.setItem('hsh.fisica', v ? '1' : '0'); } catch { /* ignora */ } if (!v) { setSeg(guias, []); } },
    inicio, arrastar, acomodar, encostar, ajeitarTodos, soltarNovo, mostrar, penetracao, folgas, fixos, mundo, apoiavel,
    limparGuias: () => setSeg(guias, []),
  };
}
