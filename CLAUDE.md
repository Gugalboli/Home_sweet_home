# Home Sweet Home — planta do apartamento (Jardim Botânico, RJ)

## Objetivo
Produzir uma **planta baixa o mais fiel possível** do apartamento quarto e sala que o Gustavo vai alugar, para servir de insumo para **renderizar o apartamento em 3D** (SketchUp / Blender) e planejar a mobília.

## Site no ar
**https://home-sweet-home.gustavo-albuquerque-oliveira-44.workers.dev**. É um Worker do Cloudflare (projeto `home-sweet-home`, com a URL *Production* `workers.dev` ligada no painel), que serve a pasta `site/`.

## Como publicar (fluxo de deploy)
1. Trabalhe numa branch `claude/...`, regenere os arquivos e teste localmente: `python -m http.server -d site` e Playwright, ou `npx wrangler dev`. Não pode haver 404 nem erro no console.
2. Abra um PR para a `main` e **faça você mesmo o merge** (autorização do Gustavo em 16/12/2026, para tudo: ele não revisa os PRs). Use a API: `gh api -X PUT repos/Gugalboli/home_sweet_home/pulls/<n>/merge -f merge_method=merge`. Só faça o merge depois de testar (passo 1) e avise o Gustavo do que foi ao ar.
3. O merge na `main` publica sozinho, com o deploy command `npx wrangler deploy` e sem etapa de build. O Cloudflare **não** reporta status no GitHub. Se algo quebrar no ar, reverta com um novo PR.
   - **Conferir e destravar pela API:** o ambiente da sessão tem um token da API do Cloudflare, que o proxy injeta em `api.cloudflare.com` (nunca peça a chave no chat nem a grave no repositório). Depois de um merge, confira os builds em `GET /accounts/{conta}/builds/workers/{tag do script}/builds`. Se o aviso do GitHub se perdeu e não houver build para o commit (aconteceu no merge do PR 2), dispare um com `POST /accounts/{conta}/builds/triggers/{uuid do gatilho}/builds` e o corpo `{"branch":"main"}`. Depois confira o site no ar (o `versao` de `modelo/planta_geometria.json`). A conta vem de `GET /accounts`, a tag de `GET /accounts/{conta}/workers/services/home-sweet-home` e o gatilho de `GET .../builds/workers/{tag}/triggers`.
4. Depois que um PR é mergeado, recomece a branch a partir da `main` atualizada.

## Como trabalhar aqui
- Responda em **português do Brasil**, de forma concisa, direta e acionável.
- O Gustavo **não é desenvolvedor**: explique termos técnicos (PR, merge, branch, deploy) em linguagem simples e dê o passo a passo de cliques quando ele precisar agir no GitHub ou no Cloudflare.
- **Fonte única da geometria:** `scripts/gerar_planta.py`. Toda mudança de medida, porta, móvel ou ponto elétrico é feita nesse script, e depois você regenera os arquivos:
  `pip install -r scripts/requirements.txt && python scripts/gerar_planta.py`
  Depois **regenere o 3D** (Blender como módulo, Python 3.13):
  `pip install -r scripts/requirements-3d.txt && python scripts/gerar_modelo_3d.py`. Isso atualiza `modelo3d/` e `site/modelo/`. A compressão meshopt usa `npx @gltf-transform/cli` (requer Node.js).
  O script gera `blueprints/atual/planta_apartamento.{svg,png,dxf}`, a folha `planta_acabamentos.{svg,png}` e `planta_materiais.json` (materiais e cores para o Blender), e copia as duas folhas SVG para `site/planta/` (botão *Planta* do site).
- Antes de sobrescrever `blueprints/atual/`, copie a versão anterior para `blueprints/historico/vN_AAAA-MM-DD/` e registre a mudança em `docs/historico.md`.
- Depois de gerar, **abra o PNG e confira** se há rótulos sobrepostos.
- Não invente medida. Toda medida nova entra em `docs/medidas.md` com a **fonte** e a **confiança** (alta / média / baixa).
- Não há como voltar ao apartamento por enquanto. Os insumos são só as fotos, o vídeo e o que o Gustavo lembra.

## Estrutura do repositório
| Pasta | Conteúdo |
|---|---|
| `blueprints/atual/` | Planta vigente (SVG editável, PNG, DXF em metros com camadas) |
| `blueprints/historico/` | Versões anteriores |
| `referencias/fotos/` | Fotos da visita (iPhone, câmera 0,5×; algumas com medições do app Medida) |
| `referencias/video/` | Vídeo do tour (15/12/2026) |
| `referencias/frames_video/` | Folhas de quadros extraídos do vídeo |
| `docs/contexto.md` | Descrição do apartamento e decisões/correções do Gustavo |
| `docs/metodologia.md` | Como as medidas foram extraídas e normalizadas |
| `docs/medidas.md` | Tabela de medidas brutas → normalizadas, com fonte e confiança |
| `docs/pendencias.md` | Dúvidas em aberto e próximos passos |
| `docs/acabamentos.md` | Pisos, paredes, marcenaria e cores (com hex, fonte e confiança) |
| `docs/historico.md` | Log de versões da planta |
| `scripts/` | Gerador da planta, gerador do modelo 3D (Blender), texturas procedurais, vista da varanda (`paisagem.py`) e requirements |
| `modelo3d/` | `apartamento.blend` (editável) e `apartamento.glb`, gerados; não edite à mão |
| `modelo3d/objetos/` | Biblioteca de objetos: os do Gustavo (cama, mesa, cadeira, quadros, remos, placas) e genéricos sem foto (eletrodomésticos, plantas, luminárias, quadros; `scripts/objetos_genericos.py`): um `.glb` por item, `objetos.blend` e previews. Gerada por `scripts/gerar_objetos.py`; levada ao site por `scripts/publicar_objetos.py` (menu Objetos, arranjo em `site/objetos/layout.json`). Ver `docs/objetos.md` |
| `referencias/objetos/` | Fotos dos objetos do Gustavo |
| `site/` | Site estático (three.js), sem build, para andar pelo apartamento. Publicado pelo Cloudflare Workers (`wrangler.jsonc` → `assets.directory: ./site`) a cada push na `main` |
| `wrangler.jsonc` | Config do deploy. **Não mude `"name": "home-sweet-home"`** |
| `worker/index.js` | Worker que responde em `/api/arranjo`: salva na nuvem (Durable Object) o arranjo do menu Objetos. O resto do site são os arquivos de `site/` |
| `docs/modelo_3d.md` | Fluxo do 3D, visualizador e como publicar |
| `docs/design_interiores.md` | Propostas de design (menu *Disposição* e botão *Design* do site): `scripts/gerar_propostas.py` → `site/propostas/propostas.json` |

## Resumo do estado atual (v12.3, 22/12/2026; site publicado)
Retângulo de **3,15 m de largura interna**, com as paredes laterais contínuas (medidas de trena e do app Medida, dez/2026, e correção do Gustavo; ver `docs/medidas.md`). Da fachada ("norte" da planta, com árvores; na real ela aponta para ~125°, leste-sudeste) para a entrada ("sul"):

1. **Banheiro** (1,40 × 2,12, à esquerda, com forro a ~2,40; porta a 0,52 da parede oeste, pia e vaso à esquerda de quem entra) + **varanda / área de serviço** (1,65 × 2,12, à direita)
2. **Quarto**, 3,15 × 3,54
3. **Parede de 25 cm** com vão aberto de 1,25 m, a 0,75 m da parede oeste
4. **Sala**, 3,15 × 2,62
5. **Hall** (corredor de 0,85, colado na parede oeste) + **cozinha** (2,10 × 1,33; bancada colada na parede oeste, espaço livre do lado da janela, aéreo na parede sul inteira), com o **vão técnico do prédio** (~0,35) do outro lado da janela da cozinha

Coordenadas antigas (v11) de propostas ou arranjos vão para a planta atual com `scripts/remapear_coords.py`.

Acabamentos: piso vinílico amadeirado greige (PV1) em todo o apartamento, menos o banheiro (na cozinha, réguas L-O); cerâmica branca no banheiro. Paredes brancas, com azulejo branco no banheiro e na cozinha (nas paredes norte e sul; a da janela é pintada). Ver `docs/acabamentos.md`.

Varanda (v10): porta de 3 folhas (2 dobráveis à esquerda + 1 à direita), mureta com painel de cobogó 12 × 5 (sem a tela de proteção, a pedido) e vista com árvores pintadas (`scripts/paisagem.py`). No site, as portas abrem e fecham. A varanda aponta para ~125° (`FACHADA_AZ`; o endereço não entra no repositório). Pé-direito: 2,57 m (app Medida). Porta de entrada com dobradiça a oeste. Estante do quarto embutida na parede oeste, virada para o centro do quarto. O 3D tem luz do céu calculada no Blender (cerca de 2,5 min para gerar), sol em tempo real e iluminação física no site (`site/luzes.js`: lâmpadas em lúmens e kelvin, sombras, luz rebatida, medidor e mapa de lux; botão *Luz*). A imagem tem acabamento de visualização de arquitetura (`site/visual.js`: luz difusa em degradê, ambiente de estúdio, sombra de contato GTAO, brilho nas janelas, revelação; qualidade em *Luz → Qualidade da imagem*). Modelo 3D e site em `docs/modelo_3d.md`. Portas de entrada e cozinha com 2,06 m; banheiro 0,70 × 2,06 sem bandeira; varanda 1,94 + bandeira. Detalhes em `docs/contexto.md`.

## Convenções
- Medidas **internas**, em **metros**, com vírgula decimal nos textos.
- Coordenadas no script: `x` = leste (0 na face interna da parede oeste); `y` = sul (0 na face interna da fachada).
- Paredes: externas com 0,15 m e internas com 0,10 m (estimadas). A parede entre sala e quarto tem 0,33 m (medida).
- Camadas do DXF: PAREDES, PORTAS, JANELAS, MOBILIARIO, ELETRICA, HIDRAULICA, TEXTO, COMODOS, ACABAMENTOS.
