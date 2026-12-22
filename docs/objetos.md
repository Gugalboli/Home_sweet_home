# Objetos do Gustavo (biblioteca 3D)

Móveis e decoração que o Gustavo vai levar para o apartamento, modelados a partir das fotos de 15/12/2026 (`referencias/objetos/`). **Ainda não estão posicionados no apartamento**: ficam prontos em `modelo3d/objetos/` para entrar no projeto depois.

## Como gerar
```bash
pip install -r scripts/requirements-3d.txt
python scripts/gerar_objetos.py          # ~2 min com os previews; SEM_RENDER=1 pula os previews
```
Saída em `modelo3d/objetos/`:
- `<id>.glb`: um arquivo por item, com texturas embutidas;
- `objetos.blend`: todos os itens, um por coleção, lado a lado;
- `previews/<id>.png` e `previews/catalogo.png`: renders (Cycles);
- `texturas/`: imagens dos quadros (tiradas das fotos, com a perspectiva corrigida), das placas e dos remos (redesenhadas);
- `objetos.json`: medidas finais e caixa envolvente de cada item.

## Origem (ponto de encaixe) de cada item
Eixos do Blender: X = largura, Y = profundidade, Z = altura. No glTF / three.js, Z do Blender vira `y` (altura) e −Y vira `z`.
- **Parede** (quadros, remos, placas): a origem fica no centro da face de trás, encostada na parede (y = 0). A frente olha para −Y. Basta colocar a origem na parede, na altura desejada para o centro do conjunto.
- **Piso** (mesa, cama): a origem fica no piso (z = 0), centrada na largura. A face que vai na parede fica em y = 0 e o objeto cresce para −Y.
- **Cadeira:** a origem fica no centro da base, no piso, com a frente para −Y.

## Medidas
Em 20/12/2026 o Gustavo mediu com o app Medida do iPhone a cama, a mesa do computador e o armário do banheiro (fotos 11 a 16). Os outros objetos seguem com tamanhos-padrão e proporções nas fotos. **Medir os objetos reais aumenta a confiança.** Os valores ficam em `scripts/gerar_objetos.py`.

| # | Item (`id`) | Medida adotada | Fonte | Confiança |
|---|---|---|---|---|
| 1 | Quadros com gravuras coloridas (`quadros_gravuras`) | Cada um 0,50 × 0,70 m. Moldura de nogueira com 22 mm de face e 28 mm de profundidade. Os dois ficam um sobre o outro, com 6 cm entre eles (conjunto 0,50 × 1,46). | Proporção 0,71 na foto 01; 50 × 70 é tamanho-padrão. O vão entre eles e a moldura saem da proporção na foto. | baixa |
| 1 | Imagem das gravuras | Passe-partout e obra recortados da foto 01, com a perspectiva corrigida e o branco equilibrado | Foto 01 | alta (aparência) |
| 2 | Remos (`remos`) | Cada um com 1,20 m de comprimento. A pá tem 13 cm de largura, o cabo 27 mm de diâmetro e a empunhadura 7 cm. Os dois ficam paralelos, um 25 cm acima do outro: o verde em cima, com o cabo à esquerda; o azul embaixo, com o cabo à direita. | Tamanho comum de remo decorativo; as proporções foram medidas na foto 02 | baixa (comprimento); média (proporções) |
| 2 | Desenho dos remos | Madeira, pá branca com filetes cor de cobre, chevron verde (`#7EA63A`) ou azul-marinho (`#141A3A`), ponta de madeira, anéis no cabo e corda de sisal | Foto 02 (ampliada) | alta |
| 3 | Quadros P&B (`quadros_pb`) | Quadrados, 0,40 × 0,40 m. Moldura de carvalho claro com 10 mm de face. Ficam lado a lado, com 22 cm entre eles (conjunto 1,02 × 0,40). | Formato quadrado na foto 03; tamanho comparado à cama (foto 07) | baixa |
| 3 | Imagem dos quadros P&B | Palafitas e árvore, recortadas da foto 03 e convertidas para tons de cinza | Foto 03 | alta (aparência) |
| 4 | Mesa (`mesa_computador`) | Tampo de madeira de 1,64 × 0,60 m, com 25 mm de espessura, a 0,76 m do piso. São 1,56 m da ponta esquerda do tampo até a lateral direita do gaveteiro, mais 8 cm de balanço. | App Medida (foto 14: 1,56 m); balanço e profundidade pela foto 04; altura-padrão | média (largura); baixa (resto) |
| 4 | Gaveteiro branco | 0,62 × 0,52 × 0,735 m, sob a ponta direita do tampo, que avança 8 cm além dele. À esquerda tem um nicho aberto com uma prateleira no alto e o PC embaixo. À direita, uma gaveta e uma porta. | Foto 04 | baixa |
| 4 | Apoio da ponta esquerda | Mão francesa preta fixada na parede | Peça escura sob a ponta do tampo nas fotos 04 e 08 | **baixa (a confirmar)** |
| 4 | PC | Gabinete branco de 0,20 × 0,44 × 0,46 m, com logo vermelho e adesivos | Foto 04 | baixa |
| 4 | Monitores | Horizontal de ~24" (0,54 × 0,33 m) com light bar e webcam. Vertical de ~18,5" (0,25 × 0,40 m), virado 25° para quem senta. Os dois ficam num braço articulado preto. | Proporções na foto 04 | baixa |
| 4 | PS5 | Em pé, 0,39 × 0,104 × 0,26 m, com o headset pendurado | Medida oficial do console | alta |
| 4 | Acessórios | Mousepad grande preto (0,88 × 0,40), mouse e controle | Fotos 04 e 08 | baixa |
| 5 | Cadeira (`cadeira_escritorio`) | Base estrela de 0,62 m com rodízios duplos. Assento de 0,49 × 0,49 m a 0,52 m do piso. Encosto de tela, curvo, inclinado 12°, com o topo a ~1,16 m. Braços em T. Estrutura cinza, tecido e tela grafite. | Foto 08; proporções de cadeira ergonômica | média (forma); baixa (medidas) |
| 6 | Cama (`cama_casal`) | 1,31 × 1,86 m (colchão). Box até 0,30 e colchão até 0,55. O edredom branco tem listras finas cinza (período de 8,5 cm) e cai pelas laterais. Tem 3 travesseiros brancos e um rolo cinza. Sem cabeceira. | App Medida sobre o edredom (fotos 15 e 16: 1,31 e 1,86 m); fotos 06 e 07 | média |
| 7 | Placas de samba (`placas_samba`) | Cada uma com 0,30 × 0,225 m e 4 mm de espessura, pretas, com moldura e texto creme. Ficam uma sobre a outra, com 13,5 cm entre elas. Textos: "SAMBA TAMBÉM É REZA" e "VIVE MELHOR QUEM SAMBA". | Proporção 1,32 na foto 05; o tamanho é estimado | baixa (tamanho); alta (desenho) |
| 8 | Mesa preta (`mesa_preta`) | 1,10 × 0,70 m, 0,75 m de altura. Tampo preto acetinado com 6 cm de espessura aparente. Cada pé é uma cantoneira de madeira (duas réguas de 2 cm em L, abas de 4,5 cm) que sobe até o tampo. Nas laterais, uma travessa de madeira emoldura o tampo; frente e fundo são pretos. Madeira cor de mel escuro (`#6A3F22`). Tampo laqueado, com reflexo borrado (rugosidade 0,16), como nas fotos. Vai para a sala por enquanto. | Fotos 09 e 10 (16/12/2026); proporções na foto, altura-padrão de mesa | média (forma e cores); baixa (medidas) |
| 9 | Armário de banheiro com espelho (`armario_banheiro`) | 0,90 × 0,80 m, 0,15 m de profundidade (0,19 com o puxador). MDF branco. À esquerda, nicho aberto com espelho no fundo (perfil de alumínio), sanca de 10 cm em cima com um spot e prateleira de 2,5 cm embaixo. À direita, módulo de 32 cm com uma porta e puxador de barra inox de 20 cm perto da borda esquerda. Tipo `parede`. | App Medida (fotos 11 e 12: 89 e 91 cm de largura; 39 + 40 cm do topo à prateleira); divisão pela foto 13 | alta (largura e altura); baixa (profundidade) |

Os dois espelhos avulsos que o Gustavo citou em 21/12/2026 ficaram de fora, a pedido dele.

## Objetos genéricos (sem foto de referência)
Pedido do Gustavo em 16/12/2026: itens para planejar a casa que ele **ainda não tem**. Ficam em `scripts/objetos_genericos.py` (chamado pelo `gerar_objetos.py`) e aparecem no menu Objetos agrupados por categoria (campo `categoria` do catálogo). As medidas são de modelos comuns no mercado; nenhuma é medida real (confiança **baixa**, servem para planejar).

| Categoria | Itens (`id`) | Medidas adotadas |
|---|---|---|
| Eletrodomésticos | `geladeira` (duplex inox), `geladeira_pequena` (retrô, 1 porta), `frigobar`, `micro_ondas` (20 L) | 0,70 × 0,72 × 1,86; 0,55 × 0,65 × 1,50; 0,48 × 0,52 × 0,85; 0,46 × 0,36 × 0,27 m |
| Plantas | `planta_costela_adao`, `planta_figueira_lira`, `planta_espada`, `planta_pilea` (mesa), `planta_jiboia_parede`, `planta_samambaia_parede`, `planta_macrame` (teto) | alturas de ~0,25 a 1,5 m |
| Luminárias | chão: `luminaria_arco`, `luminaria_tripe`, `luminaria_coluna_papel`; mesa: `luminaria_cogumelo`, `luminaria_globo_mesa`, `luminaria_articulada`; teto: `pendente_palha`, `pendente_globo`, `plafon`, `trilho_spots`; parede: `arandela` | ver o script |
| Quadros | `quadro_arcos`, `quadro_sol`, `quadro_linha`, `quadro_recortes`, `quadro_botanico`, `quadro_montanhas`, `quadro_bauhaus`, `quadro_jardim_botanico`, `quadro_xadrez`, `quadro_abstrato_grande` (tela 1,20 × 0,80), `quadro_trio_galeria` | tamanhos-padrão de pôster (30 × 40, 40 × 50, 50 × 70, 70 × 50) |

| Móveis | `sofa_linho`, `mesa_lateral`, `mesa_jantar_redonda`, `cadeira_madeira`, `criado_mudo`, `guarda_roupa`, `estante_parede` | 1,50 × 0,82 × 0,81; Ø 0,40 × 0,52; Ø 0,75 × 0,75; 0,44 × 0,50 × 0,80; 0,45 × 0,38 × 0,50; 1,50 × 0,59 × 2,20; 1,00 × 0,24 × 1,13 m |
| Tapetes e cortinas | `tapete_sala` (juta), `tapete_quarto` (lã cru), `cortina_linho` | 1,40 × 2,00; 1,60 × 2,30; 1,60 × 2,50 m |
| Ar e ventilação | `split_9000` (split hi-wall 9.000 BTU, tipo parede), `ventilador_teto` (3 pás de freijó, Ø 1,10, tipo teto), `ventilador_coluna` (40 cm, cabeça que oscila) | 0,80 × 0,20 × 0,28; Ø 1,10 × 0,38; 0,42 × 0,35 × 1,42 m. O campo `vento` do catálogo dá a vazão e a velocidade de saída (valores típicos de mercado; o modelo real do split do Gustavo não é conhecido). Nós vazios `Rotor_*`, `Cabeca_*`, `Aleta_*` e `Vento_*` marcam o que gira e por onde sai o ar (ver `site/vento.js`). |
| Luminárias e plantas (propostas) | `cabeceira_ripada` (painel ripado com fita de LED, 2.400 K), `planta_zamioculca` | 1,80 × 1,10 m; 0,78 m |

Os móveis, tapetes e cortinas entraram em 16/12/2026 para as propostas de design (`docs/design_interiores.md`): madeira freijó e nogueira, linho cru, palhinha e juta. **Tapete:** o campo `tapete: true` do catálogo deixa o tapete fora da colisão com os móveis (`site/fisica.js`) e fora dos obstáculos ao andar; ele só bate nas paredes.

**Artes dos quadros:** todas originais, desenhadas pelo próprio script (Pillow/numpy), inspiradas nos estilos de parede "aesthetic" que mais aparecem no Pinterest: arcos boho em terracota, sol de meio de século, linha contínua com manchas orgânicas, recortes orgânicos, botânico, montanhas em camadas, Bauhaus, xadrez ondulado em tons pastel, tela abstrata neutra e um trio pequeno para galeria. O pôster do Jardim Botânico (aleias de palmeiras-imperiais) é uma homenagem ao bairro. Nenhuma imagem foi copiada.

**Tipos e origem:** além de `parede`, `piso` e `piso_solto`, há o tipo **`teto`** (pendentes, plafon, trilho, macramê): a origem é o ponto de fixação no teto e o objeto cresce para baixo. `apoiavel: true` marca o que pode ficar em cima de mesa ou bancada (micro-ondas, luminárias de mesa, pilea); o site coloca esses itens a 0,90 m do chão.

**Luminárias prontas para a luz** (contrato com o site, `site/luzes.js`): cada luminária tem no catálogo a lista `luz` com `tipo` (`ponto` ou `spot`), `pos` (sistema do glTF do objeto, y = altura), `dir`, `lumens`, `kelvin`, `angulo`, `penumbra` e `sombra`. Os materiais que brilham começam com `Emissor` e as cúpulas que deixam a luz passar (tecido, vidro, palha) são malhas com nome começando por `Cupula`. Um nó vazio `Luz_<id>_<n>` marca cada ponto de luz no `.glb`.

## Rede de dormir
A rede não vem do Blender: é feita e simulada no site (`site/rede.js`), com física própria entre dois ganchos que o Gustavo escolhe. Ver `docs/modelo_3d.md`.

## Não modelado
Itens pequenos que aparecem nas fotos: ventilador de mesa, chaleira, planta, livros e criado-mudo. A cama fica sem o criado-mudo, porque ele não estava na lista.

## No site
O menu **Objetos** do site já permite colocar, mover, girar e redimensionar estes itens (ver `docs/modelo_3d.md`). Depois de mudar um objeto aqui, rode `python scripts/publicar_objetos.py`.

## Próximo passo
Para usar um item no apartamento, importe o `.glb` (ou anexe a coleção do `objetos.blend`) no `gerar_modelo_3d.py`, na posição escolhida, e regenere o 3D.

## Luminárias (objetos que acendem)
Um item do catálogo vira fonte de luz no site quando tem `"categoria": "luminaria"` e a lista `"luz"` (posição da lâmpada no sistema do glTF do objeto, lúmens, kelvin, tipo e facho). Materiais que brilham começam com `Emissor`; cúpulas que deixam a luz passar, com `Cupula`. Tipo `teto`: origem no ponto de fixação no teto, cresce para baixo. Detalhes em `docs/modelo_3d.md` (Iluminação física).

