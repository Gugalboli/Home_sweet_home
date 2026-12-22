// Vento: simulação aproximada do ar do split e dos ventiladores (botão "Vento").
//
// O que mostra:
//  - um mapa no piso com a velocidade do ar na altura das pessoas (0,1 a 1,8 m): de "ar parado" a "vento forte";
//  - riscos animados que andam com o ar, na velocidade calculada;
//  - um resumo por cômodo (quanto da área recebe vento) e sobre a cama, se ela estiver no arranjo;
//  - as pás girando e a cabeça do ventilador de coluna oscilando (só com o painel aberto, para não pesar).
//
// Como calcula (modelo de jato livre, não é CFD): cada aparelho solta ~700 partículas. A velocidade de cada uma
// cai com a distância percorrida, como num jato de ar (u = u0 · s0 / s depois do núcleo do jato, s0 ≈ 5 √área da
// saída); o ar frio do split desce devagar; a turbulência espalha o jato (~12°). Paredes, teto, piso e móveis de
// piso do arranjo desviam o ar (ele escorre pela superfície e perde força); portas fechadas bloqueiam; pela
// fachada da varanda (acima da mureta) o ar sai do apartamento. O mapa guarda, em cada ponto, a maior velocidade
// que passou ali (a soma de dois aparelhos é pela raiz da soma dos quadrados).
//
// Aparelhos: itens do catálogo com o campo "vento" (split_9000, ventilador_teto, ventilador_coluna; gerados por
// scripts/objetos_genericos.py) e o ventilador de teto que já existe no quarto (do modelo do apartamento).
// O estado de cada aparelho (ligado, velocidade, aleta, direção, oscilar) vai salvo no arranjo: no objeto, campo
// "vento"; o do ventilador do apartamento, em "vento.fixos".
import * as THREE from 'three';
import { animar, pedirQuadro } from './quadro.js';

const $ = (id) => document.getElementById(id);
const fmt = (v, n = 1) => v.toFixed(n).replace('.', ',');
const VELOC = { baixa: 0.55, media: 0.78, alta: 1.0 };
const NOME_VELOC = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };
const ALETA = { cima: 8, meio: 28, baixo: 50 };  // graus abaixo da horizontal
const NOME_ALETA = { cima: 'Para cima (reto)', meio: 'Meio', baixo: 'Para baixo' };
const LADO = { esquerda: -28, centro: 0, direita: 28, abrir: 0 };
const NOME_LADO = { esquerda: 'Esquerda', centro: 'Centro', direita: 'Direita', abrir: 'Abrir (espalhar)' };
const OSCILA = 40 * Math.PI / 180;  // ventilador de coluna: ±40°
const CEL = 0.1;  // tamanho da célula do mapa (m)
const ZONA = [0.1, 1.8];  // altura das pessoas (deitado, sentado e em pé)
const ZONA_CAMA = [0.45, 1.1];  // quem está deitado ou sentado na cama
// escala de cores (m/s): o vento que se sente começa por volta de 0,2 m/s; acima de ~0,8 m/s já incomoda para dormir
const FAIXAS = [
  [0.1, 'brisa leve', [0.55, 0.80, 1.0]],
  [0.3, 'vento agradável', [0.20, 0.62, 0.95]],
  [0.8, 'vento forte', [0.98, 0.62, 0.15]],
  [1.5, 'muito forte', [0.90, 0.25, 0.20]],
];
const NOMES_COMODO = { quarto: 'Quarto', sala: 'Sala', hall: 'Hall', cozinha: 'Cozinha', banheiro: 'Banheiro', varanda: 'Varanda' };

function corDe(u) {
  if (u < FAIXAS[0][0]) return [0, 0, 0, 0];
  let i = 0; while (i + 1 < FAIXAS.length && u >= FAIXAS[i + 1][0]) i++;
  const a = FAIXAS[i], b = FAIXAS[Math.min(i + 1, FAIXAS.length - 1)];
  const k = b === a ? 0 : Math.min(1, (u - a[0]) / (b[0] - a[0]));
  const c = a[2].map((v, j) => v + (b[2][j] - v) * k);
  return [...c, Math.min(0.78, 0.35 + 0.5 * Math.min(1, u / 0.6))];
}

// gerador pseudoaleatório com semente (a mesma configuração dá sempre o mesmo desenho)
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(2 * Math.PI * r());

export function iniciarVento({ scene, geo, modelo, portas, coresDeTela = [] }) {
  const painel = $('painel-vento');
  let objetos = null, aberto = false, sujo = true, mudou = false, assinatura = '', tChecar = 0, tempo = 0;
  const fixos = [];   // aparelhos do apartamento
  const aparelhos = () => [...fixos, ...(objetos?.colocados ?? []).filter((c) => c.ventoCfg).map((c) => c.ventoDev)];

  // ---------------------------------------------------------------- ventilador de teto do quarto (modelo)
  const fan = geo.luzes.find((l) => l.tipo === 'fan');
  if (fan) {
    const pas = [];
    modelo.traverse((o) => { if (o.isMesh && /^Teto_ventilador_pa_/.test(o.name)) pas.push(o); });
    const rotor = new THREE.Group(); rotor.name = 'Rotor_ventilador_quarto';
    rotor.position.set(fan.x, 2.275, fan.y); rotor.rotation.x = Math.PI;  // eixo (y local) para baixo, como nos itens do catálogo
    scene.add(rotor); rotor.updateMatrixWorld(true);
    pas.forEach((p) => rotor.attach(p));
    const cfg = { ligado: true, velocidade: 'media' };
    fixos.push({ chave: 'quarto', nome: 'Ventilador de teto do quarto (já existe)', spec: { tipo: 'teto', vazao_m3h: 7000, velocidade_saida: 2.2, diametro: 1.24 }, cfg, rotor, obj: rotor, fixo: true });
  }

  // ---------------------------------------------------------------- itens do menu Objetos
  function aoAdicionar(c, item, dados) {
    if (!item?.vento) return;
    const base = { ligado: true, velocidade: 'media' };
    if (item.vento.tipo === 'split') Object.assign(base, { aleta: 'meio', lado: 'centro' });
    if (item.vento.oscila) base.oscila = true;
    c.ventoCfg = { ...base, ...(dados ?? {}) };
    const no = (pref) => { let r = null; c.obj.traverse((o) => { if (!r && o.name.startsWith(pref)) r = o; }); return r; };
    c.ventoDev = { chave: `obj${c.uid}`, c, nome: item.nome, spec: item.vento, cfg: c.ventoCfg, obj: c.obj, rotor: no('Rotor_'), cabeca: no('Cabeca_'), aleta: no('Aleta_'), saida: no('Vento_') };
    posarAleta(c.ventoDev);
    sujo = true; if (aberto) listar();
  }
  function aoRemover(c) { if (c.ventoDev) { sujo = true; if (aberto) listar(); } }
  const dados = (c) => (c.ventoCfg ? { ...c.ventoCfg } : null);
  const arranjoExtra = () => ({ fixos: Object.fromEntries(fixos.map((d) => [d.chave, { ...d.cfg }])) });
  function aplicarExtra(v) {
    for (const d of fixos) if (v?.fixos?.[d.chave]) Object.assign(d.cfg, v.fixos[d.chave]);
    sujo = true; if (aberto) listar();
  }
  const salvar = () => objetos?.salvar();

  function posarAleta(d) {
    if (!d.aleta) return;
    d.aleta.rotation.x = ALETA[d.cfg.aleta ?? 'meio'] * Math.PI / 180;
    pedirQuadro(0.2);
  }

  // ---------------------------------------------------------------- espaço livre (cômodos, vãos, portas)
  const salas = Object.entries(geo.comodos).map(([k, [x0, z0, x1, z1]]) => ({ k, x0, x1, z0, z1, h: k === 'banheiro' ? (geo.forro_banheiro ?? geo.pe_direito) : geo.pe_direito }));
  const vaos = Object.entries(geo.aberturas).filter(([, a]) => a.tipo === 'porta' || a.tipo === 'vao')
    .map(([k, a]) => ({ k, x0: a.box[0], z0: a.box[1], x1: a.box[2], z1: a.box[3], h: a.topo ?? 2.1, porta: a.tipo === 'porta' }));
  const fachada = geo.aberturas.varanda_parapeito;
  const mureta = geo.parapeito?.altura ?? 1.0;
  let abertas = {}, obstaculos = [];
  function lerPortas() {
    abertas = {};
    for (const q of portas) {
      const k = q.nome.startsWith('porta_varanda') ? 'porta_varanda' : q.nome;
      abertas[k] = (abertas[k] ?? false) || q.alvo > 0.5;
    }
  }
  function lerObstaculos() {
    obstaculos = [];
    const bancada = geo.moveis.find((m) => /bancada/.test(m.rotulo)), pia = geo.moveis.find((m) => m.rotulo === 'pia');
    for (const [m, h] of [[bancada, 0.92], [pia, 0.88]]) if (m) obstaculos.push({ x0: m.box[0], z0: m.box[1], x1: m.box[2], z1: m.box[3], y0: 0, y1: h });
    const cat = objetos?.catalogo ?? {};
    for (const c of objetos?.colocados ?? []) {
      const it = cat[c.id]; if (!it || c.rede || c.ventoCfg || it.tapete || it.tipo === 'parede' || it.tipo === 'teto') continue;
      const b = new THREE.Box3().setFromObject(c.obj);
      if (b.isEmpty()) continue;
      obstaculos.push({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, y0: b.min.y, y1: b.max.y, id: c.id });
    }
  }
  const dentro = (b, x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
  // grade de 5 cm em planta: até que altura cada ponto é livre (teto ou topo do vão) e o móvel que ocupa a coluna
  const G = 0.05, gx0 = geo.externo[0], gz0 = geo.externo[1];
  const gnx = Math.ceil((geo.externo[2] - gx0) / G), gnz = Math.ceil((geo.externo[3] - gz0) / G);
  const gTopo = new Float32Array(gnx * gnz), gOb0 = new Float32Array(gnx * gnz), gOb1 = new Float32Array(gnx * gnz);
  function montarGrade() {
    gTopo.fill(0); gOb0.fill(1e9); gOb1.fill(-1e9);
    for (let j = 0; j < gnz; j++) for (let i = 0; i < gnx; i++) {
      const x = gx0 + (i + 0.5) * G, z = gz0 + (j + 0.5) * G, c = j * gnx + i;
      let h = 0;
      for (const s of salas) if (dentro(s, x, z)) h = Math.max(h, s.h - 0.01);
      if (!h) for (const v of vaos) if (dentro(v, x, z) && (!v.porta || abertas[v.k])) h = Math.max(h, v.h);
      gTopo[c] = h;
      for (const o of obstaculos) if (dentro(o, x, z)) { gOb0[c] = Math.min(gOb0[c], o.y0); gOb1[c] = Math.max(gOb1[c], o.y1); }
    }
  }
  function livre(x, y, z) {
    if (y <= 0.01) return false;
    const i = Math.floor((x - gx0) / G), j = Math.floor((z - gz0) / G);
    if (i < 0 || j < 0 || i >= gnx || j >= gnz) return false;
    const c = j * gnx + i;
    return y < gTopo[c] && !(y >= gOb0[c] && y <= gOb1[c]);
  }
  // saiu pela fachada da varanda (acima da mureta)
  const saiu = (x, y, z) => fachada && z < 0.005 && x > fachada.box[0] && x < fachada.box[2] && y > mureta;
  const salaDe = (x, z) => salas.find((s) => dentro(s, x, z))?.k ?? null;

  // ---------------------------------------------------------------- partículas
  const V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion();
  function fontes(d) {
    const s = d.spec, f = VELOC[d.cfg.velocidade] ?? 0.78, sc = d.obj.getWorldScale(new THREE.Vector3()).x;
    if (s.tipo === 'split') {
      const o = (d.saida ?? d.obj).getWorldPosition(new THREE.Vector3());
      const frente = new THREE.Vector3(0, 0, 1).transformDirection(d.obj.matrixWorld); frente.y = 0; frente.normalize();
      const lado = new THREE.Vector3(-frente.z, 0, frente.x);  // direita de quem olha o aparelho de frente? (para o aparelho, +x local)
      const a = ALETA[d.cfg.aleta ?? 'meio'] * Math.PI / 180, g = LADO[d.cfg.lado ?? 'centro'] * Math.PI / 180;
      const larg = (s.largura_saida ?? 0.6) * sc, area = larg * 0.05;
      return { tipo: s.tipo, o, frente, lado, a, g, abrir: d.cfg.lado === 'abrir', larg, u0: s.velocidade_saida * f, s0: 5 * Math.sqrt(area), frio: true };
    }
    const rotor = d.rotor ?? d.obj;
    const o = rotor.getWorldPosition(new THREE.Vector3());
    let eixo = new THREE.Vector3(0, 1, 0).transformDirection(rotor.matrixWorld);
    if (s.tipo === 'coluna') { eixo = new THREE.Vector3(0, 0, 1).transformDirection(d.obj.matrixWorld); eixo.y = 0; eixo.normalize(); }
    const R = (s.diametro / 2) * sc;
    return { tipo: s.tipo, o, eixo, R, u0: s.velocidade_saida * f, s0: s.tipo === 'teto' ? 2 * R : 5 * Math.sqrt(Math.PI * R * R) * 0.5, oscila: s.tipo === 'coluna' && d.cfg.oscila };
  }
  function partida(F, r) {
    // posição e direção iniciais, e o peso (centro do jato mais forte que a borda)
    const p = F.o.clone(), dir = new THREE.Vector3();
    let peso = 1;
    if (F.tipo === 'split') {
      p.addScaledVector(F.lado, (r() - 0.5) * F.larg).addScaledVector(F.frente, 0.03);
      const ga = F.abrir ? (r() - 0.5) * 1.1 : F.g + gauss(r) * 0.12, aa = F.a + gauss(r) * 0.10;
      peso = Math.exp(-(((F.abrir ? 0 : ga - F.g) / 0.17) ** 2) - ((aa - F.a) / 0.15) ** 2);
      dir.copy(F.frente).applyAxisAngle(new THREE.Vector3(0, 1, 0), -ga);
      const lado = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      dir.applyAxisAngle(lado, -aa);
      if (F.abrir) peso *= 0.8;
    } else if (F.tipo === 'teto') {
      const ang = r() * Math.PI * 2, rr = F.R * Math.sqrt(0.08 + 0.92 * r());
      const u = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), t = new THREE.Vector3(-u.z, 0, u.x);
      p.addScaledVector(u, rr).addScaledVector(F.eixo, 0.05);
      dir.copy(F.eixo).addScaledVector(u, 0.18 * rr / F.R).addScaledVector(t, 0.22).normalize();
      peso = 0.55 + 0.45 * (rr / F.R);  // perto do cubo do ventilador o ar quase não anda
    } else {  // coluna
      let eixo = F.eixo.clone();
      if (F.oscila) eixo.applyAxisAngle(new THREE.Vector3(0, 1, 0), (r() * 2 - 1) * OSCILA);
      const ang = r() * Math.PI * 2, rr = F.R * Math.sqrt(0.1 + 0.9 * r());
      const lado = new THREE.Vector3().crossVectors(eixo, new THREE.Vector3(0, 1, 0)).normalize(), cima = new THREE.Vector3().crossVectors(lado, eixo);
      p.addScaledVector(lado, Math.cos(ang) * rr).addScaledVector(cima, Math.sin(ang) * rr).addScaledVector(eixo, 0.04);
      const th = Math.abs(gauss(r)) * 0.13, ph = r() * Math.PI * 2;
      dir.copy(eixo).addScaledVector(lado, Math.tan(th) * Math.cos(ph)).addScaledVector(cima, Math.tan(th) * Math.sin(ph)).normalize();
      peso = Math.exp(-((th / 0.16) ** 2)) * (F.oscila ? 0.8 : 1);
    }
    return { p, dir, peso };
  }

  const DT = 0.04, PASSOS = 700, N = 700, GUARDAR = 120;  // GUARDAR: trajetórias guardadas para a animação (por aparelho)
  const TURB = 0.09 * Math.sqrt(DT) * 2.45;  // desvio de ~0,09 rad/√s
  const nx = Math.ceil((geo.externo[2] - geo.externo[0]) / CEL), nz = Math.ceil((geo.externo[3] - geo.externo[1]) / CEL);
  const celula = (x, z) => {
    const i = Math.floor((x - geo.externo[0]) / CEL), j = Math.floor((z - geo.externo[1]) / CEL);
    return i >= 0 && j >= 0 && i < nx && j < nz ? j * nx + i : -1;
  };
  function simular(d, seed) {
    const F = fontes(d), r = rng(seed), mapa = new Float32Array(nx * nz), baixo = new Float32Array(nx * nz), trajs = [];
    const P = new THREE.Vector3(), N2 = new THREE.Vector3();
    for (let n = 0; n < N; n++) {
      const { p, dir, peso } = partida(F, r);
      let s = 0.02, perda = 1, guarda = n < GUARDAR ? [] : null;
      for (let k = 0; k < PASSOS; k++) {
        // jato livre (u0 · s0 / s) e o ar que se mistura com o do cômodo e perde força (~6 m)
        const u = F.u0 * peso * perda * Math.min(1, F.s0 / s) * Math.exp(-s / 6);
        if (u < 0.06) break;
        if (F.frio) dir.y -= (0.30 * (u / F.u0)) / Math.max(0.3, u) * DT;  // ar frio desce
        dir.x += (r() + r() - 1) * TURB; dir.y += (r() + r() - 1) * TURB * 0.55; dir.z += (r() + r() - 1) * TURB;  // turbulência (barata: soma de 2 sorteios)
        dir.normalize();
        const passo = u * DT;
        P.copy(p).addScaledVector(dir, passo);
        if (saiu(P.x, P.y, P.z)) break;
        if (!livre(P.x, P.y, P.z)) {
          // bateu: zera a componente que entra na superfície e escorre por ela, perdendo força
          for (const eixo of ['x', 'y', 'z']) {
            N2.copy(p); N2[eixo] += dir[eixo] * passo;
            if (!livre(N2.x, N2.y, N2.z)) dir[eixo] = 0;
          }
          if (dir.lengthSq() < 0.12) {  // bateu de frente: espalha para os lados (no piso, para longe do aparelho)
            const longe = new THREE.Vector3(p.x - F.o.x, 0, p.z - F.o.z);
            if (longe.lengthSq() < 1e-4) longe.set(r() - 0.5, 0, r() - 0.5);
            longe.normalize();
            dir.x += longe.x * 0.7 + (r() - 0.5) * 0.6; dir.z += longe.z * 0.7 + (r() - 0.5) * 0.6;
          }
          if (dir.lengthSq() < 1e-6) break;
          dir.normalize(); perda *= 0.7;
          P.copy(p).addScaledVector(dir, passo);
          if (!livre(P.x, P.y, P.z)) break;
        }
        p.copy(P); s += passo;
        if (p.y >= ZONA[0] && p.y <= ZONA[1]) {
          const c = celula(p.x, p.z);
          if (c >= 0) { if (u > mapa[c]) mapa[c] = u; if (p.y >= ZONA_CAMA[0] && p.y <= ZONA_CAMA[1] && u > baixo[c]) baixo[c] = u; }
        }
        if (guarda && k % 2 === 0) guarda.push(p.x, p.y, p.z, u);
      }
      if (guarda && guarda.length > 16) trajs.push(Float32Array.from(guarda));
    }
    return { mapa, baixo, trajs };
  }

  // ---------------------------------------------------------------- desenho: mapa no piso
  const [ex0, ez0, ex1, ez1] = geo.externo;
  const texDados = new Uint8Array(nx * nz * 4);
  const tex = new THREE.DataTexture(texDados, nx, nz, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.flipY = false; tex.needsUpdate = true;
  const matMapa = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { mapa: { value: tex }, escala: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D mapa; uniform float escala; varying vec2 vUv;
      void main(){ vec4 c = texture2D(mapa, vUv); if (c.a < 0.02) discard; gl_FragColor = vec4(c.rgb * escala, c.a); }`,
  });
  const geoMapa = new THREE.PlaneGeometry(ex1 - ex0, ez1 - ez0);
  geoMapa.rotateX(-Math.PI / 2);
  // uv: u = leste, v = sul (linha j da textura = faixa j de sul)
  const uv = geoMapa.attributes.uv, pos = geoMapa.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + (ex1 - ex0) / 2) / (ex1 - ex0), (pos.getZ(i) + (ez1 - ez0) / 2) / (ez1 - ez0));
  const malhaMapa = new THREE.Mesh(geoMapa, matMapa);
  malhaMapa.position.set((ex0 + ex1) / 2, 0.012, (ez0 + ez1) / 2); malhaMapa.renderOrder = 2;
  malhaMapa.visible = false; malhaMapa.name = 'Vento_mapa';
  malhaMapa.raycast = () => {};
  scene.add(malhaMapa);
  coresDeTela.push(matMapa);

  // ---------------------------------------------------------------- desenho: riscos que andam com o ar
  const MAX_RISCOS = 1400, RASTRO = 1;  // rastro: quantos pontos da trajetória atrás (cada ponto = 2 passos de 0,04 s)
  const geoRiscos = new THREE.BufferGeometry();
  const posR = new Float32Array(MAX_RISCOS * 2 * 3), corR = new Float32Array(MAX_RISCOS * 2 * 4);
  geoRiscos.setAttribute('position', new THREE.BufferAttribute(posR, 3).setUsage(THREE.DynamicDrawUsage));
  geoRiscos.setAttribute('cor', new THREE.BufferAttribute(corR, 4).setUsage(THREE.DynamicDrawUsage));
  const matRiscos = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: { escala: { value: 1 } },
    vertexShader: 'attribute vec4 cor; varying vec4 vC; void main(){ vC = cor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float escala; varying vec4 vC; void main(){ if (vC.a < 0.01) discard; gl_FragColor = vec4(vC.rgb * escala, vC.a); }',
  });
  const riscos = new THREE.LineSegments(geoRiscos, matRiscos);
  riscos.frustumCulled = false; riscos.visible = false; riscos.renderOrder = 3; riscos.name = 'Vento_riscos';
  riscos.raycast = () => {};
  scene.add(riscos);
  coresDeTela.push(matRiscos);
  let todas = [];  // { t (Float32Array x,y,z,u), fase }

  // ---------------------------------------------------------------- calcular tudo
  let resumo = null;
  function calcular() {
    lerPortas(); lerObstaculos(); montarGrade();
    const ligados = aparelhos().filter((d) => d.cfg.ligado);
    const total = new Float32Array(nx * nz), totalBaixo = new Float32Array(nx * nz);
    todas = [];
    ligados.forEach((d, i) => {
      d.obj.updateMatrixWorld(true);
      const { mapa, baixo, trajs } = simular(d, 1234 + i * 7919);
      for (let c = 0; c < total.length; c++) { total[c] += mapa[c] * mapa[c]; totalBaixo[c] += baixo[c] * baixo[c]; }
      for (const t of trajs) todas.push({ t, fase: Math.random() * 20 });
    });
    for (let c = 0; c < total.length; c++) { total[c] = Math.sqrt(total[c]); totalBaixo[c] = Math.sqrt(totalBaixo[c]); }
    // suaviza (3 × 3), só dentro do apartamento
    const liso = new Float32Array(nx * nz), dentroApto = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = ex0 + (i + 0.5) * CEL, z = ez0 + (j + 0.5) * CEL;
      dentroApto[j * nx + i] = salas.some((s) => dentro(s, x, z)) ? 1 : 0;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i; if (!dentroApto[c]) continue;
      let s = 0, n = 0, m = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const cc = jj * nx + ii; if (!dentroApto[cc]) continue;
        const w = di === 0 && dj === 0 ? 2 : 1; s += total[cc] * w; n += w; m = Math.max(m, total[cc]);
      }
      liso[c] = Math.max(s / n, m * 0.6);
    }
    for (let c = 0; c < liso.length; c++) {
      const [r, g, b, a] = dentroApto[c] ? corDe(liso[c]) : [0, 0, 0, 0];
      texDados[c * 4] = r * 255; texDados[c * 4 + 1] = g * 255; texDados[c * 4 + 2] = b * 255; texDados[c * 4 + 3] = a * 255;
    }
    tex.needsUpdate = true;
    // resumo por cômodo e sobre a cama
    const por = {};
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i; if (!dentroApto[c]) continue;
      const k = salaDe(ex0 + (i + 0.5) * CEL, ez0 + (j + 0.5) * CEL); if (!k) continue;
      const e = (por[k] ??= { n: 0, sente: 0, soma: 0, max: 0 });
      e.n++; e.max = Math.max(e.max, liso[c]);
      if (liso[c] >= 0.2) { e.sente++; e.soma += liso[c]; }
    }
    let cama = null;
    const oc = (objetos?.colocados ?? []).find((c) => c.id === 'cama_casal');
    if (oc) {
      const b = new THREE.Box3().setFromObject(oc.obj); let s = 0, n = 0, m = 0;
      for (let z = b.min.z + 0.05; z < b.max.z; z += CEL) for (let x = b.min.x + 0.05; x < b.max.x; x += CEL) {
        const c = celula(x, z); if (c < 0) continue; s += totalBaixo[c]; n++; m = Math.max(m, totalBaixo[c]);
      }
      if (n) cama = { media: s / n, max: m };
    }
    resumo = { por, cama, ligados: ligados.length };
    assinatura = assinar(); mudou = false;
    mostrarResumo();
    sujo = false;
    pedirQuadro(0.3);
  }

  function mostrarResumo() {
    const el = $('vento-resumo'); if (!el || !resumo) return;
    if (!resumo.ligados) { el.innerHTML = '<p class="dica">Nenhum aparelho ligado.</p>'; return; }
    const linhas = ['quarto', 'sala', 'hall', 'cozinha', 'varanda', 'banheiro'].filter((k) => resumo.por[k]).map((k) => {
      const e = resumo.por[k], pct = Math.round((100 * e.sente) / e.n);
      if (pct < 1) return `<li><b>${NOMES_COMODO[k]}</b>: o vento não chega</li>`;
      return `<li><b>${NOMES_COMODO[k]}</b>: vento em ${pct}% da área (média ${fmt(e.soma / e.sente)} m/s)</li>`;
    }).filter((l) => !/não chega/.test(l) || /Quarto|Sala/.test(l));
    let cama = '';
    if (resumo.cama) {
      const m = resumo.cama.media;
      const txt = m < 0.15 ? 'quase sem vento' : m < 0.3 ? 'brisa leve' : m <= 0.8 ? 'vento agradável' : 'vento forte (pode incomodar para dormir)';
      cama = `<p class="vento-cama">Sobre a cama: <b>${fmt(m)} m/s</b>, ${txt}.</p>`;
    }
    const split = aparelhos().some((d) => d.cfg.ligado && d.spec.tipo === 'split');
    const nota = split ? '<p class="dica">O mapa mostra o vento que se sente. O ar frio do split também se espalha devagar para os outros cômodos pelo vão, mesmo onde não há vento.</p>' : '';
    el.innerHTML = `<ul>${linhas.join('')}</ul>${cama}${nota}`;
  }

  // ---------------------------------------------------------------- animação (só com o painel aberto)
  const RPM = { teto: { baixa: 120, media: 170, alta: 220 }, coluna: { baixa: 160, media: 220, alta: 280 } };  // visual: devagar o bastante para não piscar
  function atualizar(dt) {
    if (!aberto) return;
    tempo += dt; tChecar += dt;
    if (tChecar > 0.35) { tChecar = 0; checar(); }
    if (sujo) calcular();
    for (const d of aparelhos()) {
      if (!d.cfg.ligado) continue;
      const tipo = d.spec.tipo;
      if (d.rotor && RPM[tipo]) d.rotor.rotateY(((RPM[tipo][d.cfg.velocidade] ?? 170) / 60) * 2 * Math.PI * dt);
      if (d.cabeca && d.cfg.oscila) d.cabeca.rotation.y = Math.sin(tempo * (2 * Math.PI / 10)) * OSCILA;
    }
    // riscos
    let n = 0;
    for (const { t, fase } of todas) {
      if (n >= MAX_RISCOS) break;
      const len = t.length / 4, dur = len * DT * 2;
      const k = Math.floor((((tempo + fase) % dur) / (DT * 2)));
      const k0 = Math.max(0, k - RASTRO);
      const u = t[k * 4 + 3], cor = corDe(Math.max(0.12, u)), vida = Math.min(1, k / 3, (len - k) / 4);
      for (const [v, kk, a] of [[0, k0, 0], [1, k, 1]]) {
        posR.set([t[kk * 4], t[kk * 4 + 1], t[kk * 4 + 2]], (n * 2 + v) * 3);
        corR.set([Math.min(1, cor[0] + 0.25), Math.min(1, cor[1] + 0.2), Math.min(1, cor[2] + 0.1), a * vida * 0.9], (n * 2 + v) * 4);
      }
      n++;
    }
    geoRiscos.setDrawRange(0, n * 2);
    geoRiscos.attributes.position.needsUpdate = true; geoRiscos.attributes.cor.needsUpdate = true;
  }
  // refaz a conta quando algo muda (aparelho, porta, móvel)
  function assinar() {
    let s = '';
    for (const q of portas) s += q.alvo > 0.5 ? '1' : '0';
    for (const c of objetos?.colocados ?? []) {
      const e = c.obj.matrixWorld.elements;
      s += `|${c.id}:${e[12].toFixed(2)},${e[13].toFixed(2)},${e[14].toFixed(2)},${e[0].toFixed(2)},${e[2].toFixed(2)},${e[5].toFixed(2)}`;
    }
    for (const d of aparelhos()) s += `|${d.chave}:${JSON.stringify(d.cfg)}`;
    return s;
  }
  function checar() {
    const s = assinar();
    // refaz só quando parar de mudar (arrastando um objeto, a conta não roda a cada meio segundo)
    if (s !== assinatura) { assinatura = s; mudou = true; } else if (mudou) { mudou = false; sujo = true; }
  }

  // ---------------------------------------------------------------- painel
  function listar() {
    const box = $('vento-lista'); if (!box) return;
    box.innerHTML = '';
    for (const d of aparelhos()) {
      const div = document.createElement('div'); div.className = 'vento-item';
      const p = d.obj.getWorldPosition(new THREE.Vector3()), onde = NOMES_COMODO[salaDe(p.x, p.z)] ?? 'fora dos cômodos';
      const op = (obj, nomes, atual) => Object.keys(obj).map((k) => `<option value="${k}"${k === atual ? ' selected' : ''}>${nomes[k]}</option>`).join('');
      let extra = `<label>Velocidade <select data-campo="velocidade">${op(VELOC, NOME_VELOC, d.cfg.velocidade)}</select></label>`;
      if (d.spec.tipo === 'split') {
        extra += `<label>Aleta <select data-campo="aleta">${op(ALETA, NOME_ALETA, d.cfg.aleta)}</select></label>`;
        extra += `<label>Direção <select data-campo="lado">${op(LADO, NOME_LADO, d.cfg.lado)}</select></label>`;
      }
      if (d.spec.tipo === 'coluna') extra += `<label class="obj-check"><input type="checkbox" data-campo="oscila"${d.cfg.oscila ? ' checked' : ''}> Oscilar</label>`;
      const info = d.spec.tipo === 'split' ? `${(d.spec.btu ?? 9000).toLocaleString('pt-BR')} BTU · ${d.spec.vazao_m3h} m³/h` : `Ø ${fmt(d.spec.diametro, 2)} m · ${d.spec.vazao_m3h.toLocaleString('pt-BR')} m³/h`;
      div.innerHTML = `<label class="obj-check vento-nome"><input type="checkbox" data-campo="ligado"${d.cfg.ligado ? ' checked' : ''}> <b>${d.nome}</b></label>
        <small>${onde} · ${info}</small><div class="vento-campos">${extra}</div>`;
      div.onchange = (e) => {
        const campo = e.target.dataset.campo; if (!campo) return;
        d.cfg[campo] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
        if (campo === 'aleta') posarAleta(d);
        if (campo === 'oscila' && !d.cfg.oscila && d.cabeca) d.cabeca.rotation.y = 0;
        sujo = true; salvar();
      };
      box.appendChild(div);
    }
  }
  function alternarPainel(v = painel.classList.contains('oculto')) {
    aberto = v;
    painel.classList.toggle('oculto', !v); $('bt-vento')?.classList.toggle('ativo', v);
    malhaMapa.visible = riscos.visible = v;
    animar('vento', v);
    if (v) { sujo = true; listar(); if (document.pointerLockElement) document.exitPointerLock(); }
    pedirQuadro(0.3);
  }
  if (painel) {
    $('vento-fechar').onclick = () => alternarPainel(false);
    $('bt-vento').onclick = () => alternarPainel();
    painel.querySelectorAll('[data-novo]').forEach((b) => {
      b.onclick = async () => {
        if (!objetos) return;
        b.disabled = true;
        try { const c = await objetos.colocarNovo(b.dataset.novo); if (c) { objetos.alternarPainel(true); objetos.selecionar(c); } } finally { b.disabled = false; }
        sujo = true; listar();
      };
    });
    $('vento-legenda').innerHTML = FAIXAS.map(([v, nome, c]) => `<span><i style="background:rgb(${c.map((x) => Math.round(x * 255)).join(',')})"></i>${nome} <small>${fmt(v)}+ m/s</small></span>`).join('');
    addEventListener('keydown', (e) => { if (!e.target.closest?.('input, textarea, select') && e.code === 'KeyV' && !e.ctrlKey && !e.metaKey) alternarPainel(); });
  }

  return {
    aoAdicionar, aoRemover, dados, arranjoExtra, aplicarExtra, atualizar, alternarPainel, calcular,
    conectar(o) { objetos = o; sujo = true; },
    get resumo() { return resumo; }, get aberto() { return aberto; }, aparelhos,
  };
}
