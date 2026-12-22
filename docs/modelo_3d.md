# Modelo 3D e site

## Fluxo
```
scripts/gerar_planta.py   →  blueprints/atual/planta_geometria.json + planta_materiais.json (+ SVG/PNG/DXF)
scripts/gerar_modelo_3d.py →  modelo3d/apartamento.blend (editável) + modelo3d/apartamento.glb
                              e site/modelo/apartamento.glb (malhas meshopt + texturas WebP) e os dois JSONs
site/                     →  site estático (three.js), sem build, publicado pelo Cloudflare
```
A **fonte única** continua sendo `scripts/gerar_planta.py`. Não edite o `.blend` para mudar medidas: ele é regenerado do zero a cada execução. Para estudar decoração no Blender, salve uma cópia com outro nome.

## Como regenerar
```bash
pip install -r scripts/requirements.txt
python scripts/gerar_planta.py
pip install -r scripts/requirements-3d.txt   # bpy exige Python 3.13
python scripts/gerar_modelo_3d.py
```
Para ver o site localmente:
```bash
python -m http.server -d site 8000      # ou: npx wrangler dev
```
e abra <http://localhost:8000>.

## O que o modelo tem
- **Paredes** extrudadas até o pé-direito (2,60, estimado). Cada face recebe o acabamento do cômodo para onde está virada: pintura, textura ou azulejo, conforme `planta_materiais.json`. A parede leste da cozinha é a exceção, pintada.
- **Vãos, vergas e peitoris:**
  - portas até 2,10;
  - banheiro e varanda com bandeira de vidro de 2,10 a 2,45;
  - janelas basculantes altas (banheiro de 1,75 a 2,30, cozinha de 1,70 a 2,25);
  - furo do ar-condicionado.
- **Pisos** com textura em escala real e réguas no sentido certo; **teto** e **rodapés**.
- **Portas que abrem e fecham.** Cada porta gira num pivô na dobradiça (`PortaPivo_<nome>` no glTF); o site lê os ângulos de `planta_geometria.json`. A de entrada é de madeira escura; as internas têm almofadas. A da varanda tem 3 folhas: 2 dobráveis à esquerda (pivô extra `PortaPivo_porta_varanda_esq_b` na junta) e 1 à direita, com vidro em cima e veneziana de palhetas inclinadas embaixo.
- **Marcenaria e louças:**
  - estante embutida do quarto, prateleiras da sala;
  - na cozinha: bancada de granito com pé, cuba inox, armário aéreo e prateleirinha;
  - no banheiro: box de vidro, pia de mármore e vaso;
  - na varanda: aquecedor com duto, mureta com painel de cobogó (furos em geometria real, base inclinada), peitoril e rodapé (a tela de proteção fica de fora, pedido do Gustavo);
  - plafons e ventilador de teto;
  - **elétrica e ferragens (v12.4):** tomadas de sobrepor no rodapé e na cozinha (com eletroduto), ponto de TV e interruptores 4×2, todos numa malha só (`Movel_tomadas_e_interruptores`, fora do cálculo de luz); maçanetas de alavanca, puxador de bola e botões da estante e do aéreo.
- **Batentes** (`Batente_<abertura>`, v12.4): forro na espessura da parede, batedor e guarnição de 2 degraus dos dois lados, na cor da porta. Como o nome contém `porta_<x>`, o botão Pintura pinta o batente junto com a folha. As faces que encostam na parede ou no piso não são criadas (`Malha.caixa(..., sem=...)`): no cálculo de luz elas ficariam pretas e escureceriam as vizinhas. O rodapé termina na guarnição.
- **Entorno simples:** corredor do prédio (paredes amarelas), vão técnico com a condensadora e a **vista da varanda**: 3 planos de árvores pintadas por `scripts/paisagem.py` (6, 16 e 32 m da fachada; flamboyant, araucária, árvore de flor amarela, mata e prédios), desenhados no site sem luz da cena, mais um céu em degradê.

Alturas sem medição (confiança baixa) ficam em `ABERTURAS`, `JANELAS_3D` e `PE_DIREITO` no fim do `gerar_planta.py`. Os móveis estão em `gerar_modelo_3d.py`.

## Objetos do Gustavo (biblioteca)
A cama, a mesa com o computador, a cadeira, os quadros, os remos e as placas ficam em `modelo3d/objetos/`. São gerados por `scripts/gerar_objetos.py`, um `.glb` por item, e ainda não entram no apartamento. Ver `docs/objetos.md`.

### Menu "Objetos" no site
`python scripts/publicar_objetos.py` copia a biblioteca para `site/objetos/` (malhas com meshopt, miniaturas WebP e `catalogo.json`). Rode de novo sempre que o `gerar_objetos.py` mudar um item.

No site, o botão **Objetos** (atalho `O`) abre o menu (`site/objetos.js`):
- escolher um item coloca-o na casa: andando, ele vai para a parede para onde você olha (de costas para ela); na maquete, para o centro da vista;
- para o item selecionado: posição leste (x), posição sul (y), altura do chão e rotação (com a direção da frente em palavras), girar 90°, **encostar na parede**, tamanho (largura, altura e profundidade, com ou sem proporção), duplicar e remover;
- com o menu aberto, clicar num objeto na cena seleciona e arrastar move (no plano horizontal);
- móveis de piso bloqueiam a passagem ao andar; objetos de parede, não.

**Física** (`site/fisica.js`, caixa *Colisão, ímã e cotas* no menu; `Alt` ao arrastar solta tudo):
- obstáculos: paredes (polígonos de `planta_geometria.json` quebrados em retângulos) e caixas das malhas fixas do modelo (móveis embutidos, mureta, box, vergas, peitoris); as portas ficam de fora. Cada objeto colocado vira uma caixa por peça, com a faixa de altura dela: a cadeira entra embaixo do tampo e um quadro passa por cima da cabeceira;
- arrastar anda em passos de 4 cm e empurra o objeto para fora do que tocar (colisão por eixos separadores): ele desliza rente à parede e não atravessa nada; passa por portas e vãos se couber;
- ímã: a menos de 5 cm de uma parede ou móvel, encosta; a menos de 3 cm, alinha bordas e centros com os outros objetos (linha rosa); perto de 0/90/180/270° o giro fica reto;
- objetos de parede (`tipo: "parede"`) andam pela superfície da parede e giram sozinhos ao trocar de parede (vidro não conta); o centro para a 1,50 m, alinha com quadros vizinhos e centraliza sobre o móvel da frente (cama, mesa);
- `tipo: "teto"` fica preso ao teto; itens com `"apoiavel": true` (ou pequenos, até 70 cm) pousam na superfície sob o cursor (bancada, tampo, prateleira) e o que está em cima de um móvel anda junto com ele;
- cotas azuis: distância livre até a parede ou móvel mais próximo em cada direção (quadros: dos lados e até o chão ou o móvel de baixo); pegada laranja no piso; a caixa fica vermelha se o objeto estiver dentro de algo;
- botões *Encostar: Esquerda / Atrás / Direita* (vistos de frente para o objeto; `G` = atrás) e *Ajeitar todos* (tira de dentro das paredes o que estiver encavalado).

**Salvamento contínuo na nuvem:** cada mudança é enviada sozinha (0,8 s depois da última, e também ao fechar a página) para `/api/arranjo`. Quem responde é o `worker/index.js`, que guarda o arranjo num Durable Object do Cloudflare (com SQLite; declarado no `wrangler.jsonc`, não precisa criar nada no painel). Vale para qualquer aparelho e não some ao limpar o navegador. O navegador também guarda uma cópia (`localStorage`): sem internet, a mudança fica nele e sobe sozinha quando a conexão volta. O menu mostra o estado ("✓ Salvo na nuvem às …").
- Histórico: o worker guarda uma cópia do arranjo anterior a cada 10 minutos de mudanças (até 60), em `GET /api/arranjo/historico` e `GET /api/arranjo/historico/<n>`. Para voltar a uma delas, baixe a cópia e abra no menu (*Abrir arquivo*), usando o campo `arranjo`.
- O site é público: qualquer pessoa com o link pode mexer no arranjo. O histórico serve para desfazer.
- **Compartilhar versão:** no menu Objetos, *Criar link* congela a decoração atual (com nome opcional) num link próprio, `…/?v=<id>`, e copia o link. Quem abre vê exatamente aquela versão, com uma faixa laranja avisando, e pode andar e mexer, mas nada é salvo. O botão *Usar esta versão como a principal* a transforma na decoração principal (a anterior fica no histórico). API: `POST /api/versoes` (`{nome, arranjo}`), `GET /api/versoes` (lista) e `GET /api/versoes/<id>`, no mesmo Durable Object (até 500 versões).
- Para testar localmente com a nuvem, use `npx wrangler dev` (o `python -m http.server` não tem a API; o menu avisa e salva só no navegador).

O arranjo também pode ser baixado ou aberto em JSON. O arranjo **oficial do projeto** fica em `site/objetos/layout.json` (vazio por enquanto); é usado quando a nuvem ainda está vazia e pelo botão *Arranjo do projeto*.

### Rede de dormir (com física)
A rede (`site/rede.js`) não é um `.glb`: o site a monta e simula. O tecido (malha de 25 × 17 pontos, com 2 fileiras de franja de cada lado), os punhos (leque de 13 cordinhas por ponta) e as cordas são partículas ligadas por restrições de distância (integração de Verlet, 30 iterações por passo, gravidade de 9,8 m/s²). Os ganchos ficam fixos e o resto se acomoda sozinho, então a rede fica com a forma certa para a distância e a altura dos ganchos. Quando para de mexer, a simulação dorme e não gasta nada.
- **Pontos de fixação:** com a rede selecionada, *Escolher os 2 pontos* e clique em 2 pontos na cena (parede, pilar, porta ou teto; piso e tampo de móvel são recusados; no mínimo 1,20 m entre eles). Ou arraste as bolinhas laranja dos ganchos pela superfície.
- **Ajustes:** altura de cada gancho, corda de cada lado, comprimento e largura do tecido (em cm), cor, *Com alguém deitado* (peso extra no meio, ~70 kg) e *Balançar*. *Ajustar cordas* acha a corda que deixa o fundo da rede vazia a ~55 cm do chão (com alguém deitado, desce para ~40 cm). Uma rede nova já entra com as cordas ajustadas.
- **Painel:** mostra a distância entre os ganchos, o comprimento da rede de ponta a ponta, a altura do fundo e o ângulo das cordas (o ideal é perto de 30°; numa parede de 2,85 m o ângulo fica perto de 50°, porque a distância é curta para uma rede de casal).
- **Medidas-padrão (confiança baixa, sem rede medida; referência visual: foto enviada pelo Gustavo em 16/12/2026):** tecido de 2,00 × 1,40 m, punhos de 0,60 m, franja de 16 cm, ganchos a 1,75 m.
- **No arranjo:** `{"id": "rede", "x", "y", "altura" (meio entre os ganchos), "ganchos": [[x, y, altura, nx, ny, naltura], …], "corda": [m, m], "tecido", "largura", "cor", "carga"}`. A rede entra no catálogo pelo próprio site (não pelo `catalogo.json`); a miniatura é `site/objetos/rede.webp`.

**Tamanho:** régua em % do original com botões − e + (segure para repetir), cada medida em cm com − e + de 1 cm, opção *Manter proporção*, teclas `+`/`−` (5%) e Shift + rodinha do mouse sobre a cena (2%). Formato: `{"versao": 1, "objetos": [{"id", "x", "y", "altura", "rotacao", "escala": [largura, altura, profundidade]}]}`, com `x` = leste, `y` = sul (coordenadas da planta, em metros) e `rotacao` em graus (0 = frente para a entrada/sul, 90 = leste, 180 = varanda, −90 = oeste).

## Luz
- **Luz calculada (bake):** o `gerar_modelo_3d.py` subdivide as malhas (arestas de até 0,12 m) e usa o Cycles para calcular a luz que chega a cada vértice, já com os rebatimentos. São dois cálculos:
  - **dia:** só o céu, entrando pela varanda, pelo cobogó e pelas janelas;
  - **noite:** lâmpadas de 45 W, luz quente, nos plafons e no ventilador.
- Durante o cálculo entram lajes provisórias (contrapiso e laje de cima) para a luz não vazar. Elas são removidas antes da exportação.
- O resultado é suavizado (média com os vizinhos), normalizado com uma curva de "adaptação do olho" e gravado como cor de vértice: `COLOR_0` para o dia e `_NOITE` para a noite.
- Controles por variável de ambiente: `BAKE_AMOSTRAS` (256), `BAKE_PASSO` (0,12) e `BAKE_SUAVIZAR` (6). Leva cerca de 2,5 min numa CPU de 4 núcleos.
- **No site:** a cor de vértice multiplica **só a luz indireta** (shader em `site/luzes.js`, `prepararMaterial()`). Assim a textura e o sol direto não escurecem. A cor do dia (`COLOR_0`) é usada de dia e de noite (à noite, como a forma do brilho da cidade entrando pelas janelas, ~3 lux). A noite assada (`_NOITE`) não é mais usada no site: as lâmpadas agora são luzes em tempo real (abaixo).
- **Sol em tempo real** com sombras (PCF, mapa de 2048 px), posicionado pela hora (6h às 18h) e pela estação. A conta usa o Rio de Janeiro: em dezembro o sol fica perto do zênite ao meio-dia; a varanda aponta para ~125° (leste-sudeste; `FACHADA_AZ` em `site/app.js`), então o sol entra de manhã e a tarde é de sombra.

### Iluminação física (luminárias) — `site/luzes.js`
Feita para **planejar a iluminação**: as lâmpadas se comportam como as reais, e o painel mede a luz em lux.
- **Unidades reais.** A cena está em lux. Cada lâmpada tem potência em **lúmens**, **cor em kelvin** e **dimmer**; o site converte lúmens em candelas pelo ângulo do facho (`ponto` = esfera, `hemisferio` = plafon, só para baixo, `spot` = cone com `angulo` e `penumbra`) e a luz cai com o quadrado da distância (three.js com `decay = 2`, `distance = 0`). O sol e o céu, ajustados no olho, são multiplicados por `ESCALA_DIA` (150) para ficarem na mesma escala; o visual do dia não mudou.
- **Cor da luz:** aproximação do corpo negro (Tanner Helland), com os lúmens mantidos. O "balanço de branco" do olho fica em 3500 K à noite e 6000 K de dia, então 2700 K parece amarelada e 6500 K, azulada.
- **Sombras:** as 6 luzes acesas mais perto de você (primeiro as do seu cômodo) fazem sombra (spots com mapa de 1024 px, pontos/plafons com 512 px). As sombras só são refeitas quando algo muda (porta, objeto, sol ou lâmpada), não a cada quadro.
- **Luz rebatida:** por cômodo, com o método das cavidades. A cada rebatida as superfícies devolvem a refletância média do cômodo (teto 0,85, paredes 0,75, piso vinílico 0,30, cerâmica do banheiro 0,70); a parte que chega aos vãos e às portas **abertas** passa para o cômodo vizinho, e as janelas e a fachada da varanda deixam a luz sair. O resultado é uma iluminância média somada à luz indireta de cada superfície do cômodo (uniforms `hswSala`/`hswSalaE`).
- **Olho (exposição):** à noite a exposição se adapta à luz média do cômodo em ~1 s, mas não por completo (expoente 0,6): um cômodo com pouca luz continua parecendo mais escuro. Dá para desligar a adaptação (exposição fixa, para comparar cômodos) e corrigir em EV.
- **Medidor de lux:** no centro da tela (círculo), soma a luz direta de cada lâmpada (com teste de obstáculo) e a rebatida do cômodo. De dia ele mostra só a parte das lâmpadas.
- **Mapa de lux (cores falsas):** cada superfície pinta a sua iluminância (azul < 50, verde 150, amarelo 300, laranja 500, vermelho 750, branco ≥ 1000 lux). Na maquete, vira um mapa de luz do apartamento.
- **Tabela por cômodo:** média e mínimo no plano de trabalho (0,75 m, grade de 25 cm, só lâmpadas do próprio cômodo, sem obstáculos), comparados com a antiga NBR 5413 para residências (150 lux geral; 300–500 lux em bancada, leitura e espelho; 100 lux em circulação).
- **Luminárias do apartamento:** os 4 plafons e a luz do ventilador (de `planta_geometria.json → luzes`) começam com lâmpadas de 806 lm (LED de 9 W), 3000 K. Ainda não sabemos as lâmpadas reais (confiança baixa).
- **Pontos de luz do site:** spot embutido (450 lm, 40°), plafon LED (1600 lm), pendente (806 lm), arandela (2 × 250 lm, para cima e para baixo), abajur (450 lm) e luminária de chão (1500 lm, para o teto). São desenhados em `LUMINARIAS` (luzes.js) e entram no menu Objetos como qualquer objeto (tipo `teto` = origem no teto, cresce para baixo).
- **Salvamento:** o estado de cada luminária colocada vai no arranjo, no campo `luz` do objeto (`ligada`, `lumens`, `kelvin`, `dimmer`; só o que mudou do original); o das luminárias do apartamento vai em `luzes.fixas` (chaves `Luz_<n>`).

**Como um objeto vira luminária** (contrato com `scripts/gerar_objetos.py`, ver `docs/objetos.md`): no `catalogo.json`, `"categoria": "luminaria"` e `"luz": [{"tipo": "ponto" | "spot" | "hemisferio", "pos": [x, y, z], "dir": [0, -1, 0], "lumens": 806, "kelvin": 2700, "angulo": 60, "penumbra": 0.5, "sombra": true}]`, com `pos`/`dir` no sistema do glTF do objeto, a luz ~2 cm para fora do emissor. Materiais que brilham começam com `Emissor`; malhas de cúpula que deixam a luz passar começam com `Cupula`. A luminária não faz sombra da própria luz.

Limites: a luz rebatida é uma média por cômodo (não faz degradê dentro do cômodo, nem "sangra" cor de uma parede colorida); fitas de LED viram spots.

### Desenho sob demanda — `site/quadro.js` (22/12/2026)
O site travava em computador sem placa de vídeo: a cena inteira, com o pós-processamento, era redesenhada 60 vezes por segundo mesmo parada. Agora o laço do `app.js` só desenha quando algo muda. Parado, não desenha nada (teste: 0 quadros em 4 s).
- Pedem quadro sozinhos: gestos (mouse, toque, teclado, roda, campos), câmera que se mexe, exposição se adaptando, `shadowMap.needsUpdate`, `Object3D.add/remove`, respostas de `fetch` e disparos de `setTimeout`/`setInterval`.
- Um módulo que muda a cena sem gesto chama `pedirQuadro(seg)` (importado de `./quadro.js`, ou `window.__app.redesenhar(seg)`). Para uma animação contínua, use `animar('chave', true)` e depois `animar('chave', false)`. Exemplos: portas (`app.js`), rede (`rede.js`) e destaque da pintura (`pintura.js`).
- `__app.quadrosDesenhados` conta os quadros, para testes.

### Vento do split e dos ventiladores — `site/vento.js` (22/12/2026)
Botão **Vento** (atalho V). Mostra até onde chega o ar do split de 9.000 BTU e dos ventiladores, para planejar o split em cima da cama e um ventilador em cada cômodo.
- **Aparelhos:** os itens do menu Objetos com o campo `vento` (`split_9000`, `ventilador_teto`, `ventilador_coluna`) e o ventilador de teto que já existe no quarto (pás `Teto_ventilador_pa_*` do modelo, que passam a girar). Cada aparelho pode ser ligado ou desligado e tem velocidade baixa, média ou alta. O split também tem aleta e direção, e o ventilador de coluna tem a opção de oscilar. Tudo fica salvo no arranjo: no campo `vento` do objeto e, para o ventilador do quarto, em `vento.fixos`.
- **Conta (aproximada, não é CFD):** cada aparelho solta ~700 partículas. A velocidade de cada uma cai como num jato livre, `u = u0 · s0 / s · e^(−s/6)`, com `s0 ≈ 5 √área da saída`. O ar frio do split desce, e a turbulência espalha o jato. Paredes, teto, piso, a bancada e os móveis de piso desviam o ar e tiram 30% da força a cada batida. Portas fechadas bloqueiam, e o ar sai pela fachada da varanda acima da mureta. O espaço livre é uma grade de 5 cm em planta.
- **Desenho:** o mapa no piso mostra a maior velocidade entre 0,1 e 1,8 m de altura. As faixas são: brisa leve a partir de 0,1 m/s, vento agradável a partir de 0,3, vento forte a partir de 0,8 e muito forte a partir de 1,5 m/s. Os riscos animados andam na velocidade calculada. O resumo mostra a fração de cada cômodo com 0,2 m/s ou mais e o vento sobre a cama, medido entre 0,45 e 1,1 m de altura.
- **Peso:** com o painel fechado, nada roda. Com ele aberto, a cena é animada (`animar('vento')`). A conta leva ~0,25 s e só é refeita quando algo para de mudar: um aparelho, uma porta ou um móvel.
- **Limites:** o mapa não mostra a temperatura. Ele mostra o vento que se sente, e o ar frio também se espalha devagar, sem vento. As vazões são de catálogo, não do aparelho real.

### Luz padrão e acabamento da imagem — `site/visual.js` (22/12/2026)
Pedido do Gustavo: o apartamento deve abrir bem iluminado e com as paredes brancas sem contraste forte de uma para outra, com as fotos de 19/12/2026 como referência (paredes de um branco neutro levemente acinzentado, teto um pouco mais cinza, fundo do apartamento mais escuro que a porta da varanda).
- **Luz difusa do dia:** `HemisphereLight` (céu branco em cima, rebatida greige `#e4e0d9` por baixo) no lugar da luz ambiente chapada; continua multiplicada pela luz assada por vértice (`AMB.luz` em `app.js`).
- **Ambiente de reflexos:** `ambienteSuave()` troca o `RoomEnvironment` do three.js (que tem luzes fortes em direções diferentes e deixava cada parede de um tom) por um céu de estúdio difuso, quase igual em todas as direções, com uma faixa clara de "janela" para os reflexos de azulejo, vidro e metal (`AMB.env`).
- **Pós-processamento** (`EffectComposer` do three.js r187, arquivos copiados para `site/vendor/addons/postprocessing`, `shaders` e `math`): quadro HDR com MSAA 4×; oclusão de ambiente GTAO (raio 0,45 m, sombra de contato em cantos, rodapés e embaixo dos móveis); *bloom* fraco só no que passa de 1,35× o branco (janelas de dia, lâmpadas à noite; o limiar acompanha a exposição); `OutputPass` (tone mapping Neutral + sRGB); e uma "revelação" em sRGB: curva S de 5 %, saturação 1,04, branco quase neutro, vinheta 0,16 e pontilhado contra faixas no degradê.
- **Qualidade** (painel *Luz → Qualidade da imagem*, salva no navegador): *Alta* (tudo), *Equilibrada* (sem GTAO), *Leve* (sem pós-processamento) e *Automática* (alta no computador, equilibrada no celular, e desce um degrau se ficar abaixo de ~24 quadros/s por 4 s). O mapa de lux sempre desenha sem pós-processamento, para as cores serem exatas.
- **Branco bem branco (22/12/2026, 2ª rodada):** o Gustavo achou o branco ainda cinza. Medido nas fotos do quarto e da sala: parede em ~180–220 de 255 (o site estava em ~115–135). Ajustes: curva na luz assada (`hswCurva` = 0,6 em `luzes.js`: levanta o fundo do apartamento sem apagar o degradê), luz difusa `AMB.luz` 2,25, curva S da revelação em 5 %, e o olho se adapta também de dia, por cômodo (`OLHO_DIA` em `luzes.js`: varanda 0,85, quarto 1,1, sala 1,4, hall 1,45, cozinha 1,3), como o celular faz. Resultado: parede em ~175–200.
- **Claridade da varanda:** um spot largo e suave (`ceuVaranda` em `app.js`, 55 cd × `ESCALA_DIA`, com sombra) fica fora da fachada, no alto, e entra pela porta da varanda: lava o piso e as paredes do quarto, como nas fotos. Some à noite e enfraquece com o sol baixo.
- A oclusão (GTAO) passou para a resolução da tela: em meia resolução deixava um halo granulado nas bordas dos móveis.
- **Céu (corrigido em 22/12/2026):** com o pós-processamento do PR 18 o céu saía preto, porque ele é cor de tela e o quadro HDR aplica a exposição. Agora `visual.js` divide os materiais de `coresDeTela` (o céu) pela exposição. O céu também ganhou nuvens brancas de tempo bom (ruído no shader).
- **Sombra branca (22/12/2026, 3ª rodada):** o Gustavo explicou que o cinza das fotos é só sombra, a parede é branca, e que os cômodos têm luz própria. Por isso o branco na sombra fica mais claro do que nas fotos: `hswCurva` 0,4, `AMB.luz` 2,45, revelação sem aquecimento. Parede na sombra em ~195–210 de 255 e com luz em ~215–245. Testei deixar as lâmpadas de 3000 K acesas de dia, mas as paredes ficaram cor de pêssego, e por isso isso continua opcional (*Luz → Lâmpadas acesas também de dia*).
- As árvores pintadas ganharam 15 % de brilho (`BRILHO_ARVORES`) para compensar a curva S.
- Referências: a discussão "Achieving realistic ambience in architectural Three.js scenes" (fórum do three.js), o GTAOPass do three.js, o N8AO (github.com/N8python/n8ao) e o artigo de luz assada da Maverick Frame. A luz já vem assada no Blender por vértice; uma melhoria futura seria assar em textura (lightmap em UV2), que dá sombras de contato mais finas sem custo no celular.

## Visualizador (site/)
- **Andar:**
  - no computador, arrastar para olhar, `WASD` ou setas para andar e `Shift` para correr; o botão *Imersivo*, na ajuda, trava o mouse;
  - no celular, o lado esquerdo da tela é o joystick e o lado direito serve para olhar;
  - colisão com paredes, móveis e portas.
- **Maquete:** vista orbital sem teto (`M`).
- **Portas:** clique ou toque numa porta para abrir ou fechar; `E` mexe na porta do centro da tela; `P` ou o botão *Portas* abre ou fecha todas. A luz calculada é a das portas abertas.
- **Planta:** o botão *Planta* (ou `B`) abre a planta baixa vigente e a folha de acabamentos, com zoom (roda/pinça), arrasto e um ponto laranja com o cone do olhar onde você está. As folhas ficam em `site/planta/`, copiadas por `gerar_planta.py` a cada execução junto com `planta_info.json` (versão, escala e origem em px); o código está em `site/planta.js`.
- **Ferramentas:** sol por hora e estação, teto liga/desliga (`T`), dia/noite (`L`), atalhos `1–6` para os cômodos e minimapa clicável para se teletransportar.
- O three.js r187 fica copiado em `site/vendor/` (licença MIT), com o decodificador meshopt,, então o site não depende de CDN.

**Topo da tela (`site/layout.js`):** a fileira de botões quebra em linhas e nunca entra no título; o layout mede onde cada faixa termina (`--barra-fim`, `--sol-fim`, `--topo-fim`, `--rodape-alt`, `--titulo-larg`) e o CSS desce o sol, os painéis e o minimapa para baixo dela. Os painéis param antes dos botões dos cômodos. Botão novo no topo não precisa de ajuste de posição em lugar nenhum; conferido em 1280, 1366, 1024, 1920, tablet e celular (22/12/2026).

## Pintura das paredes (botão *Pintura*, atalho C)
`site/pintura.js`. Serve para planejar que parede pintar e de que cor.
- **Como a parede é identificada:** pelo cômodo e pelo lado (`sala:N`, `quarto:O`, `banheiro:teto`…; N = lado da varanda, S = lado da entrada, O = esquerda, L = direita). Nunca por coordenada nem pela numeração `Parede_NN` do modelo, então a pintura continua valendo quando a planta muda de medida.
- **Como a cor aparece:** no shader das superfícies de tinta (T1, T2 e o teto TT; azulejo não), cada pixel acha o cômodo (`geo.comodos` de agora) e o lado pela direção da face, a mesma regra de `classifica_parede` em `gerar_modelo_3d.py`. A cor base vira a da tinta e a luz (sol, céu assado, lâmpadas) continua a mesma. O shader se encadeia com o de `luzes.js`.
- **Onde fica salvo:** no campo `pintura` do arranjo (`{ versao: 1, paredes: { "sala:N": { cor: "#7C8158", nome: "Verde-oliva" } } }`), na nuvem e nos links de versão `?v=`. Um arranjo sem esse campo (propostas, `layout.json`, versões antigas) não mexe na pintura.
- **Portas:** também se pintam (pedido do Gustavo, 22/12/2026). Chave `porta:<nome>` (entrada, cozinha, banheiro, varanda), tirada de `geo.portas`; as 3 folhas da varanda e a travessa são uma porta só. A folha ganha uma cópia própria do material PD1/PD2/PD3 (com o shader de `luzes.js`) e a tinta troca a cor dela; maçaneta e vidro não mudam. No arranjo ficam em `pintura.portas` (`{ "entrada": { cor, nome } }`). Área = largura × altura × 2 lados, sem o vidro na varanda (52%).
- **Paletas e combinações:** paletas prontas em tons quentes (`PALETAS` em `pintura.js`; cores genéricas, hex aproximado) trocam a cartela. *Combinações* guardam a pintura atual com um nome (`pintura.combinacoes` no arranjo: `[{ id, nome, criada, paredes, portas }]`, até 20). *Comparar A e B* desenha a vista atual duas vezes, uma com cada pintura (`desenhar()` passado pelo app.js, depois `canvas.toDataURL` na mesma tarefa), e mostra as duas lado a lado. *Usar* troca a pintura atual e, se ela não estiver guardada, guarda antes como “Antes de usar …”. Mudança de cor sem gesto pede quadro com `window.__app.redesenhar()` (laço sob demanda).
- **Área e tinta:** comprimento do lado × pé-direito (forro de 2,30 no banheiro), menos portas, janelas e vãos de `geo.aberturas`/`geo.janelas`. Litros = área × 2 demãos ÷ 10 m²/L (estimativa; vale o rendimento da lata).

## Foto da vista atual (botão da câmera, atalho F)
`site/foto.js`. Um clique tira a foto e abre a prévia, com *Baixar* (JPEG), *Copiar* (PNG na área de transferência) e *Compartilhar* (menu do sistema, onde o navegador deixa). A foto é **um único quadro** desenhado em Full HD, 2K ou 4K (lado maior; mesmo formato da tela, limitado pelo máximo da placa de vídeo), sempre com a qualidade *Alta* de `visual.js` (`renderFoto()`), mesmo que o site esteja em Equilibrada ou Leve. Depois o tamanho, a qualidade e o modo automático voltam ao que eram e o laço sob demanda (`site/quadro.js`) é avisado para redesenhar. A interface é HTML e não sai na foto; a caixa laranja de seleção (`Box3Helper`) e objetos com `userData.foraDaFoto` são escondidos durante o quadro. Os números da trena (HTML) são redesenhados na foto, no mesmo lugar. O mapa do vento sai na foto; depois dela, o painel Trena fecha (fica no mesmo lugar do painel Foto), e o Vento só fecha no celular. Padrão: 2K no computador, Full HD no celular (fica salvo no navegador).

## Trena (botão *Trena*, atalho K)
`site/trena.js` (22/12/2026). Serve para saber se um móvel cabe: clique em dois pontos e veja a distância.
- O ponto cai na superfície embaixo do mouse (parede, piso, teto, móvel do modelo ou objeto do menu Objetos); o céu e as árvores pintadas não contam. No modo imersivo, o ponto é o centro da tela.
- **Ímã:** perto de uma quina (vértice do triângulo atingido) ou de uma borda reta alinhada aos eixos, o ponto gruda nela e fica azul. A tolerância cresce com a distância (1,5 a 8 cm). `Alt` solta.
- **Shift** no 2º ponto mede só reto (eixo x, y ou z em que a medida mais anda). **1 clique** (opção do painel): do ponto até o que estiver em frente, na direção da normal da superfície (vão livre de parede a parede, do piso ao teto).
- Com a trena aberta, o clique é só dela: `app.js` não abre porta, e Objetos, Pintura, Luz e Design ficam fechados (abrir um deles fecha a trena, por um `MutationObserver`).
- Linhas e pontas são cor de tela: no quadro HDR do pós-processamento a cor vai dividida pela exposição (`onBeforeRender`), como o céu.
- Desenho sob demanda: cada mudança chama `animar('trena', true)` e só desliga depois que a cena é desenhada (`scene.onAfterRender`). `pedirQuadro(0,3)` sozinho perdia a última prévia quando um quadro levava mais de 0,3 s (testado no Chromium sem GPU, ~1,5 s por quadro).
- Conferência: a largura da sala dá 3,15 m e o pé-direito 2,57 m, como na planta. As medidas ficam só na visita (não vão para a nuvem).

## Publicação (Cloudflare Workers, automática)
**Site no ar:** https://home-sweet-home.gustavo-albuquerque-oliveira-44.workers.dev. Primeiro deploy em 15/12/2026, com a URL *Production* `workers.dev` ligada em *Settings → Domains & Routes*.

- O projeto **`home-sweet-home`** (Workers & Pages) está ligado a este repositório pela integração Git. **Todo push na `main` publica sozinho.**
- Configuração no painel:
  - Build command: *None*
  - Deploy command: `npx wrangler deploy`
  - Root directory: `/`
- O `wrangler.jsonc` na raiz serve a pasta `./site` como arquivos estáticos. **Não mude o `name`**: se mudar, o deploy cria outro Worker.
- Não há etapa de build: o que está em `site/` é exatamente o que vai ao ar. Regenere com os scripts e faça commit da saída.
- Limite do Cloudflare: 25 MiB por arquivo. Hoje o maior é `vendor/three.core.js`, com 1,5 MB, e o modelo tem ~0,5 MB.
- Use só caminhos relativos em `site/`.
- `site/_headers` define o cache: `vendor/` imutável e `modelo/` por 5 min.
- **Privacidade:** o endereço `*.workers.dev` é público para quem tiver o link. Para restringir, use o Cloudflare Access (Zero Trust, gratuito até 50 usuários).

## Próximos passos (melhorias do 3D)
Ver a lista priorizada em `docs/pendencias.md`, seção "Melhorias do modelo 3D".
