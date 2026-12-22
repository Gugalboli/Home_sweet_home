// Arrumação do topo da tela: a fileira de botões (#ferramentas) cresce a cada função nova e, em notebook
// (1280–1366 px) ou no celular, quebra em mais de uma linha. Este módulo mede onde cada faixa do topo
// termina e passa isso ao CSS (variáveis em :root), para que nada fique por baixo dos botões:
//   --titulo-larg  largura do título (a fileira de botões nunca entra nele)
//   --barra-fim    onde termina a fileira de botões
//   --sol-fim      onde termina a barra da hora do sol (ou a de botões, quando ela some à noite)
//   --topo-fim     onde termina o bloco do título e do nome do cômodo
//   --rodape-alt   altura ocupada embaixo pelos botões dos cômodos (os painéis param antes dela)
// Os painéis da direita começam embaixo do sol; o minimapa e o painel Vento, embaixo do título.
const $ = (id) => document.getElementById(id);
const raiz = document.documentElement.style;
const barra = $('ferramentas'), sol = $('painel-sol'), topo = $('topo'), titulo = topo?.querySelector('.titulo'), rodape = $('comodos');

function medir() {
  const visivel = (el) => el && getComputedStyle(el).display !== 'none';
  if (titulo) raiz.setProperty('--titulo-larg', `${visivel(titulo) ? Math.ceil(titulo.getBoundingClientRect().width) : 0}px`);
  const fimBarra = Math.ceil(barra.getBoundingClientRect().bottom);
  raiz.setProperty('--barra-fim', `${fimBarra}px`);
  raiz.setProperty('--sol-fim', `${visivel(sol) ? Math.ceil(sol.getBoundingClientRect().bottom) : fimBarra}px`);
  if (topo) raiz.setProperty('--topo-fim', `${Math.ceil(topo.getBoundingClientRect().bottom)}px`);
  if (rodape) raiz.setProperty('--rodape-alt', `${visivel(rodape) ? Math.ceil(innerHeight - rodape.getBoundingClientRect().top) : 0}px`);
}
let pedido = 0;
const agendar = () => { if (!pedido) pedido = requestAnimationFrame(() => { pedido = 0; medir(); medir(); }); };  // 2×: cada faixa depende da anterior

if (barra) {
  const ro = new ResizeObserver(agendar);
  for (const el of [barra, sol, topo, titulo, rodape]) if (el) ro.observe(el);
  if (sol) new MutationObserver(agendar).observe(sol, { attributes: true, attributeFilter: ['class'] });  // some à noite
  addEventListener('resize', agendar);
  document.fonts?.ready.then(agendar);
  medir(); medir();
}
