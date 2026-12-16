// Menu "Disposição" e painel "Design": troca entre a disposição do Gustavo (a do menu Objetos, salva na nuvem) e as
// propostas de design de interiores (site/propostas/propostas.json, geradas por scripts/gerar_propostas.py).
// As propostas usam o mesmo formato de arranjo do menu Objetos e das versões compartilhadas: dá para abrir, mexer,
// compartilhar como link (Objetos > Compartilhar versão) ou adotar como a sua disposição.
// Abrir uma proposta não muda nada na nuvem; o link ?d=<id> abre o site direto numa proposta.
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function iniciarDesign({ objetos, alternarModo, getModo }) {
  const dados = await fetch('propostas/propostas.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const sel = $('sel-disposicao'), painel = $('painel-design'), corpo = $('design-corpo');
  if (!dados?.propostas?.length || !objetos) { $('disposicao').classList.add('oculto'); $('bt-design').classList.add('oculto'); return null; }
  const porId = Object.fromEntries(dados.propostas.map((p) => [p.id, p]));
  for (const p of dados.propostas) sel.add(new Option(p.nome, p.id));

  let ocupado = false;
  async function escolher(id, { abrir = true } = {}) {
    const p = porId[id] ?? null;
    if (ocupado) return; ocupado = true; sel.disabled = true;
    try { await objetos.mostrarDisposicao(p); } finally { ocupado = false; sel.disabled = false; }
    sel.value = p ? p.id : '';
    if (!new URLSearchParams(location.search).get('v')) history.replaceState(null, '', p ? `?d=${p.id}` : location.pathname);
    document.body.classList.toggle('vendo-proposta', !!p);
    montar();
    if (abrir && p) alternar(true);
  }
  sel.onchange = () => escolher(sel.value);

  // ---------------------------------------------------------------- painel
  const lista = (itens, cls = '') => `<ul class="${cls}">${itens.map((t) => `<li>${t}</li>`).join('')}</ul>`;
  function montar() {
    const p = objetos.proposta;
    const linha = `<details class="ds-linha"${p ? '' : ' open'}><summary>${esc(dados.linha.titulo)}</summary><p>${esc(dados.linha.texto)}</p>${lista(dados.linha.regras.map(esc))}</details>`;
    const paleta = `<div class="ds-paleta">${dados.paleta.map((c) => `<span title="${esc(c.onde)}"><i style="background:${esc(c.hex)}"></i>${esc(c.nome)}</span>`).join('')}</div>`;
    const refs = `<details class="ds-refs"><summary>Referências</summary>${lista(dados.referencias.map((r) => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.titulo)}</a>`))}</details>`;
    if (!p) {
      corpo.innerHTML = `
        <p class="ds-resumo">Você está vendo <b>a sua disposição</b> (a que você monta no menu Objetos). Escolha uma proposta para comparar; nada do que você tem muda até você decidir adotar uma.</p>
        <div class="ds-cartoes">${dados.propostas.map((q) => `<button class="ds-cartao" data-id="${esc(q.id)}"><b>${esc(q.nome)}</b><span>${esc(q.resumo)}</span></button>`).join('')}</div>
        ${linha}<h3>Paleta</h3>${paleta}${refs}`;
      corpo.querySelectorAll('.ds-cartao').forEach((b) => { b.onclick = () => escolher(b.dataset.id); });
      return;
    }
    corpo.innerHTML = `
      <h3 class="ds-nome">${esc(p.nome)}</h3>
      <p class="ds-resumo">${esc(p.resumo)}</p>
      <div class="obj-botoes ds-ver"><button id="ds-noite">☾ Ver à noite</button><button id="ds-dia">☀ Ver de dia</button><button id="ds-maquete">${getModo() === 'maquete' ? 'Andar dentro' : 'Ver de cima'}</button></div>
      <div class="ds-zonas">${p.zonas.map((z) => `<span><small>${esc(z.comodo)}</small>${esc(z.uso)}</span>`).join('')}</div>
      <p>${esc(p.ideia)}</p>
      <div class="ds-pc"><div><h4>A favor</h4>${lista(p.pros.map(esc))}</div><div><h4>Contra</h4>${lista(p.contras.map(esc))}</div></div>
      <h3>Técnicas usadas</h3>
      ${p.tecnicas.map((t) => `<p class="ds-tec"><b>${esc(t.titulo)}.</b> ${esc(t.texto)}</p>`).join('')}
      <h3>Luz à noite</h3><p>${esc(p.luz)}</p>
      <h3>Paleta</h3>${paleta}
      <h3>O que comprar</h3>
      <table class="ds-compras">${p.compras.map((c) => `<tr><td>${esc(c.item)}</td><td>${esc(c.medida)}</td></tr>`).join('')}</table>
      <p class="dica">Medidas de modelos comuns no mercado, para planejar. Os seus objetos (cama, mesa, cadeira, quadros, remos, placas, rede) entram como estão.</p>
      ${linha}${refs}
      <h3>Gostou?</h3>
      <p class="dica">Mexa à vontade no menu Objetos: as mudanças ficam nesta proposta enquanto a página estiver aberta. Para guardar, use <i>Compartilhar versão</i> no menu Objetos, ou adote a proposta.</p>
      <div class="obj-botoes"><button id="ds-adotar">Usar como a minha disposição</button><button id="ds-voltar">Voltar para a minha</button></div>
      <p id="ds-aviso" class="dica"></p>`;
    $('ds-noite').onclick = () => document.querySelector('[data-periodo="noite"]')?.click();
    $('ds-dia').onclick = () => document.querySelector('[data-periodo="dia"]')?.click();
    $('ds-maquete').onclick = () => { alternarModo(); $('ds-maquete').textContent = getModo() === 'maquete' ? 'Andar dentro' : 'Ver de cima'; };
    $('ds-voltar').onclick = () => escolher('');
    let confirmar = false;
    $('ds-adotar').onclick = async () => {
      if (!confirmar) {
        confirmar = true; $('ds-adotar').textContent = 'Confirmar: trocar a minha por esta';
        $('ds-aviso').textContent = 'A sua disposição atual fica guardada num link (Objetos > Versões já compartilhadas), para voltar quando quiser.';
        return;
      }
      $('ds-adotar').disabled = true;
      const r = await objetos.adotarProposta();
      sel.value = ''; document.body.classList.remove('vendo-proposta');
      if (!new URLSearchParams(location.search).get('v')) history.replaceState(null, '', location.pathname);
      montar();
      corpo.insertAdjacentHTML('afterbegin', `<p class="ds-ok">Pronto: “${esc(p.nome)}” agora é a sua disposição.${r?.link ? ` A anterior ficou guardada em <a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(r.link)}</a>.` : ''}</p>`);
    };
  }
  function alternar(v = painel.classList.contains('oculto')) {
    painel.classList.toggle('oculto', !v); $('bt-design').classList.toggle('ativo', v);
    if (v) {
      for (const id of ['ajuda', 'painel-objetos', 'painel-luz', 'medidor']) $(id)?.classList.add('oculto');
      for (const id of ['bt-objetos', 'bt-luz']) $(id)?.classList.remove('ativo');
      if (document.pointerLockElement) document.exitPointerLock();
      montar();
    }
  }
  $('bt-design').onclick = () => alternar();
  $('design-fechar').onclick = () => alternar(false);
  // os outros painéis fecham este
  for (const id of ['bt-objetos', 'bt-luz', 'bt-ajuda']) $(id)?.addEventListener('click', () => alternar(false));
  addEventListener('keydown', (e) => { if (!e.target.closest?.('input, textarea, select') && ['KeyO', 'KeyI', 'KeyH'].includes(e.code)) alternar(false); });

  montar();
  const inicial = new URLSearchParams(location.search).get('d');
  if (inicial && porId[inicial]) await escolher(inicial);
  return { escolher, alternar, propostas: dados.propostas };
}
