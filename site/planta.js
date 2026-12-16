// Botão "Planta": mostra a planta baixa vigente (site/planta/, copiada por scripts/gerar_planta.py),
// com zoom, arrasto e a marca "você está aqui" tirada da câmera do visualizador 3D.
const $ = (id) => document.getElementById(id);
const painel = $('planta'), vista = $('planta-vista'), folha = $('planta-folha');
let info = null, aba = 'planta_apartamento', svg = null;
let esc = 1, tx = 0, ty = 0;

function aplicar() { folha.style.transform = `translate(${tx}px, ${ty}px) scale(${esc})`; }
function ajustar() {
  if (!svg) return;
  const w = svg.viewBox.baseVal.width, h = svg.viewBox.baseVal.height, r = vista.getBoundingClientRect();
  esc = Math.min(r.width / w, r.height / h) * 0.96;
  tx = (r.width - w * esc) / 2; ty = (r.height - h * esc) / 2; aplicar();
}
function zoom(f, cx, cy) {
  const r = vista.getBoundingClientRect();
  if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
  const novo = Math.max(0.1, Math.min(12, esc * f)); f = novo / esc;
  tx = cx - (cx - tx) * f; ty = cy - (cy - ty) * f; esc = novo; aplicar();
}

// marca da posição atual (só no modo andar): ponto laranja e cone da direção do olhar
function marcarPosicao() {
  if (!svg || !info) return;
  svg.querySelector('#voce-aqui')?.remove();
  const app = window.__app;
  if (!app || app.modo !== 'andar') return;
  const p = app.camera.position, d = app.camera.getWorldDirection(new app.camera.position.constructor());
  const [ox, oy] = info.origem_px, s = info.escala_px_por_m;
  const x = ox + p.x * s, y = oy + p.z * s, a = Math.atan2(d.z, d.x) * 180 / Math.PI;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.id = 'voce-aqui';
  g.innerHTML = `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
    <path transform="rotate(${a.toFixed(1)})" d="M0,0 L60,-32 A68,68 0 0 1 60,32 Z" fill="#e67e22" fill-opacity="0.28"/>
    <circle r="9" fill="#e67e22" stroke="#fff" stroke-width="3"/>
    <text y="-16" font-size="13" font-weight="bold" text-anchor="middle" fill="#b85f12" stroke="#fff" stroke-width="3" paint-order="stroke">você está aqui</text></g>`;
  svg.appendChild(g);
}

async function carregar(nome) {
  aba = nome;
  document.querySelectorAll('#planta [data-folha]').forEach((b) => b.classList.toggle('ativo', b.dataset.folha === nome));
  $('planta-svg').href = `planta/${nome}.svg`;
  // cache curto (5 min, ver _headers); o "?v=" evita pegar uma folha antiga depois de um deploy
  const txt = await fetch(`planta/${nome}.svg?v=${info.versao}`).then((r) => r.text());
  folha.innerHTML = txt; svg = folha.querySelector('svg');
  svg.removeAttribute('width'); svg.removeAttribute('height');
  svg.style.width = svg.viewBox.baseVal.width + 'px'; svg.style.height = svg.viewBox.baseVal.height + 'px';
  marcarPosicao(); ajustar();
}

async function abrir() {
  painel.classList.remove('oculto'); $('bt-planta').classList.add('ativo');
  window.__app?.teclas?.clear();  // para de andar enquanto a planta está aberta
  if (!info) {
    info = await fetch('planta/planta_info.json', { cache: 'no-cache' }).then((r) => r.json());
    $('planta-versao').textContent = `${info.versao} · ${info.data}`;
    await carregar(aba);
  } else { marcarPosicao(); ajustar(); }
}
function fechar() { painel.classList.add('oculto'); $('bt-planta').classList.remove('ativo'); }
const aberto = () => !painel.classList.contains('oculto');

$('bt-planta').onclick = () => (aberto() ? fechar() : abrir());
$('planta-fechar').onclick = fechar;
$('planta-mais').onclick = () => zoom(1.4);
$('planta-menos').onclick = () => zoom(1 / 1.4);
$('planta-ajustar').onclick = ajustar;
document.querySelectorAll('#planta [data-folha]').forEach((b) => { b.onclick = () => carregar(b.dataset.folha); });
addEventListener('resize', () => aberto() && ajustar());

// teclado: B abre/fecha; com a planta aberta, Esc fecha, + e − dão zoom e o 3D não recebe as teclas
addEventListener('keydown', (e) => {
  if (e.code === 'KeyB') { aberto() ? fechar() : abrir(); e.stopImmediatePropagation(); return; }
  if (!aberto()) return;
  if (e.key === 'Escape') fechar();
  if (e.key === '+' || e.key === '=') zoom(1.25);
  if (e.key === '-') zoom(0.8);
  e.stopImmediatePropagation();
}, true);

// roda do mouse = zoom no ponteiro; arrastar = mover; dois dedos = pinça
vista.addEventListener('wheel', (e) => {
  e.preventDefault(); const r = vista.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
const toques = new Map(); let pinca = 0;
vista.addEventListener('pointerdown', (e) => { vista.setPointerCapture(e.pointerId); toques.set(e.pointerId, [e.clientX, e.clientY]); pinca = 0; });
vista.addEventListener('pointermove', (e) => {
  const ant = toques.get(e.pointerId); if (!ant) return;
  toques.set(e.pointerId, [e.clientX, e.clientY]);
  if (toques.size === 1) { tx += e.clientX - ant[0]; ty += e.clientY - ant[1]; aplicar(); return; }
  const [a, b] = [...toques.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = vista.getBoundingClientRect();
  if (pinca) zoom(d / pinca, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
  pinca = d;
});
const soltar = (e) => { toques.delete(e.pointerId); pinca = 0; };
vista.addEventListener('pointerup', soltar);
vista.addEventListener('pointercancel', soltar);
