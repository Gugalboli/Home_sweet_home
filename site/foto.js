// Botão Foto: tira uma foto em alta qualidade da vista atual, para baixar, copiar ou mandar para alguém.
// A foto é um único quadro desenhado num tamanho maior que a tela (Full HD, 2K ou 4K, no formato da tela),
// sempre com o acabamento "Alta" de visual.js (oclusão, brilho, revelação), mesmo que o site esteja em
// Equilibrada ou Leve. Logo depois, o tamanho e a qualidade voltam ao que eram: o computador fraco só
// sente aquele quadro. A interface (botões, painéis, cotas) é HTML e não sai na foto; a caixa laranja
// de seleção dos objetos (Box3Helper) é escondida durante a foto.
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const TAMANHOS = [
  { id: 'fhd', nome: 'Full HD', lado: 1920 },
  { id: '2k', nome: '2K', lado: 2560 },
  { id: '4k', nome: '4K', lado: 3840 },
];
const CHAVE = 'hsw-foto-tamanho';
const QUALIDADE_JPEG = 0.92;

const doisQuadros = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
const doCanvas = (c, tipo, q) => new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('toBlob vazio'))), tipo, q));

/** getVisual: () => o pós-processamento (ou null); getLocal: () => nome do cômodo ('sala', 'maquete'...);
 *  redesenhar: pede um quadro novo depois de restaurar o tamanho (laço que só desenha quando algo muda);
 *  fecharDepois: fecha, pelos próprios módulos, os painéis que ficam no mesmo lugar da tela que este (Trena;
 *  Vento no celular). É chamado depois do quadro, para o mapa do vento e as medidas da trena saírem na foto. */
export function iniciarFoto({ renderer, scene, camera, getVisual = () => null, getLocal = () => '', redesenhar = () => {}, fecharDepois = () => {} }) {
  const painel = $('painel-foto'), bt = $('bt-foto');
  const celular = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
  let tamanho = localStorage.getItem(CHAVE);
  if (!TAMANHOS.some((t) => t.id === tamanho)) tamanho = celular ? 'fhd' : '2k';
  let ultima = null, ocupado = false;  // { blob, url, nome, w, h }

  // limite da placa de vídeo: textura, renderbuffer e viewport (celulares e placas antigas param em 4096)
  const gl = renderer.getContext();
  const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const LIMITE = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), vp[0], vp[1]);

  function medidas(lado) {
    const asp = innerWidth / innerHeight;  // mesmo enquadramento da tela
    let w = asp >= 1 ? lado : Math.round(lado * asp), h = asp >= 1 ? Math.round(lado / asp) : lado;
    const k = Math.min(1, LIMITE / Math.max(w, h));
    w = Math.max(2, Math.floor(w * k)); h = Math.max(2, Math.floor(h * k));
    return [w, h];
  }

  /** Desenha um quadro em w × h e devolve uma cópia num canvas 2D; restaura tudo, mesmo se der erro. */
  function desenhar(w, h) {
    const pr = renderer.getPixelRatio(), aspecto = camera.aspect;
    const tela = new THREE.Vector2(); renderer.getSize(tela);
    const ajudas = [];
    scene.traverse((o) => { if (o.visible && (o.isBox3Helper || o.userData?.foraDaFoto)) { ajudas.push(o); o.visible = false; } });
    const visual = getVisual();
    const copia = document.createElement('canvas'); copia.width = w; copia.height = h;
    try {
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);  // false: o canvas continua do tamanho da tela (sem pulo na página)
      visual?.setSize(w, h);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      if (visual?.renderFoto) visual.renderFoto(); else renderer.render(scene, camera);
      // na mesma tarefa do desenho: o quadro do WebGL ainda está lá (preserveDrawingBuffer = false)
      copia.getContext('2d').drawImage(renderer.domElement, 0, 0);
      rotulosNaFoto(copia.getContext('2d'), w / innerWidth);
    } finally {
      ajudas.forEach((o) => { o.visible = true; });
      renderer.setPixelRatio(pr);
      renderer.setSize(tela.x, tela.y);
      visual?.setSize(tela.x, tela.y);
      camera.aspect = aspecto; camera.updateProjectionMatrix();
      redesenhar();
    }
    return copia;
  }

  // os números da trena são HTML (#trena-rotulos), por cima da cena: na foto, eles são desenhados de novo,
  // no mesmo lugar (a foto tem o enquadramento da tela) e na escala do tamanho escolhido
  function rotulosNaFoto(ctx, k) {
    const caixa = document.getElementById('trena-rotulos'); if (!caixa) return;
    for (const el of caixa.children) {
      if (el.style.display === 'none' || !el.textContent) continue;
      const r = el.getBoundingClientRect(); if (!r.width || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
      const cs = getComputedStyle(el);
      ctx.save();
      ctx.fillStyle = cs.backgroundColor;
      ctx.beginPath(); ctx.roundRect(r.left * k, r.top * k, r.width * k, r.height * k, 5 * k); ctx.fill();
      ctx.fillStyle = cs.color; ctx.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(el.textContent, (r.left + r.width / 2) * k, (r.top + r.height / 2) * k);
      ctx.restore();
    }
  }

  function nomeArquivo() {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    const local = String(getLocal() || 'apartamento').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return `home-sweet-home_${local}_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}.jpg`;
  }

  function aviso(t, erro = false) { const el = $('foto-aviso'); el.textContent = t; el.classList.toggle('erro', erro); el.classList.toggle('oculto', !t); }

  async function tirar() {
    if (ocupado) return;
    ocupado = true; bt.disabled = true; abrir(true);
    $('foto-tirar').disabled = true;
    aviso('Gerando a foto… a tela pode parar por um instante.');
    try {
      await doisQuadros();  // deixa o aviso aparecer antes do quadro pesado
      const t = TAMANHOS.find((x) => x.id === tamanho);
      const [w, h] = medidas(t.lado);
      const copia = desenhar(w, h);
      const blob = await doCanvas(copia, 'image/jpeg', QUALIDADE_JPEG);
      if (ultima) URL.revokeObjectURL(ultima.url);
      ultima = { blob, url: URL.createObjectURL(blob), nome: nomeArquivo(), w, h, copia };
      $('foto-img').src = ultima.url;
      $('foto-previa').classList.remove('oculto');
      $('foto-info').textContent = `${w} × ${h} px · ${(blob.size / 1048576).toFixed(1).replace('.', ',')} MB${Math.max(w, h) < t.lado ? ' (o máximo desta placa de vídeo)' : ''}`;
      const baixar = $('foto-baixar'); baixar.href = ultima.url; baixar.download = ultima.nome;
      aviso('');
    } catch (e) {
      console.warn('Foto falhou:', e);
      aviso('Não deu para gerar a foto neste tamanho. Tente um tamanho menor.', true);
    } finally {
      ocupado = false; bt.disabled = false; $('foto-tirar').disabled = false;
      fecharDepois();
    }
  }

  // compartilhar (celular, Windows, Mac): menu do sistema com WhatsApp, e-mail etc.
  const podeCompartilhar = () => !!(ultima && navigator.canShare?.({ files: [new File([ultima.blob], ultima.nome, { type: 'image/jpeg' })] }));
  async function compartilhar() {
    if (!ultima) return;
    try {
      await navigator.share({ files: [new File([ultima.blob], ultima.nome, { type: 'image/jpeg' })], title: 'Home Sweet Home' });
    } catch (e) { if (e.name !== 'AbortError') aviso('Não deu para compartilhar daqui. Use Baixar.', true); }
  }
  // copiar: a área de transferência só aceita PNG; dá para colar direto no WhatsApp Web ou no e-mail
  async function copiar() {
    if (!ultima) return;
    try {
      const png = doCanvas(ultima.copia, 'image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      aviso('Foto copiada. É só colar (Ctrl+V) na conversa ou no e-mail.');
    } catch (e) { console.warn(e); aviso('Este navegador não deixou copiar a imagem. Use Baixar.', true); }
  }

  function abrir(v = painel.classList.contains('oculto')) {
    painel.classList.toggle('oculto', !v); bt.classList.toggle('ativo', v);
    if (v) {
      for (const [p, b] of [['painel-objetos', 'bt-objetos'], ['painel-luz', 'bt-luz'], ['painel-design', 'bt-design'], ['painel-pintura', 'bt-pintura']]) { $(p)?.classList.add('oculto'); $(b)?.classList.remove('ativo'); }
      $('ajuda')?.classList.add('oculto');
      $('foto-compartilhar').classList.toggle('oculto', !podeCompartilhar());
      $('foto-copiar').classList.toggle('oculto', !(window.ClipboardItem && navigator.clipboard?.write));
    }
  }

  // tamanhos
  const caixa = $('foto-tamanhos');
  caixa.innerHTML = TAMANHOS.map((t) => {
    const [w, h] = medidas(t.lado);
    return `<button data-t="${t.id}" title="${w} × ${h} px">${t.nome}</button>`;
  }).join('');
  const marcar = () => caixa.querySelectorAll('button').forEach((b) => b.classList.toggle('ativo', b.dataset.t === tamanho));
  marcar();
  caixa.onclick = (e) => {
    const id = e.target.closest('button')?.dataset.t; if (!id) return;
    tamanho = id; localStorage.setItem(CHAVE, id); marcar();
  };

  bt.onclick = () => tirar();  // um clique: já tira a foto e abre a prévia
  $('foto-tirar').onclick = () => tirar();
  $('foto-fechar').onclick = () => abrir(false);
  $('foto-compartilhar').onclick = compartilhar;
  $('foto-copiar').onclick = copiar;
  $('foto-img').onclick = () => { if (ultima) open(ultima.url, '_blank', 'noopener'); };
  // as outras abas fecham este painel
  for (const id of ['bt-objetos', 'bt-luz', 'bt-design', 'bt-pintura', 'bt-vento', 'bt-ajuda']) $(id)?.addEventListener('click', () => abrir(false));
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyF' && document.getElementById('pint-comp')?.classList.contains('oculto') !== false) tirar();
  });

  return { tirar, abrir, get ultima() { return ultima; }, medidas, LIMITE };
}
