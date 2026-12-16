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
Nenhum objeto foi medido com trena. As medidas vêm de tamanhos-padrão e das proporções nas fotos. **Medir os objetos reais aumenta a confiança.** Os valores ficam em `scripts/gerar_objetos.py`.

| # | Item (`id`) | Medida adotada | Fonte | Confiança |
|---|---|---|---|---|
| 1 | Quadros com gravuras coloridas (`quadros_gravuras`) | Cada um 0,50 × 0,70 m. Moldura de nogueira com 22 mm de face e 28 mm de profundidade. Os dois ficam um sobre o outro, com 6 cm entre eles (conjunto 0,50 × 1,46). | Proporção 0,71 na foto 01; 50 × 70 é tamanho-padrão. O vão entre eles e a moldura saem da proporção na foto. | baixa |
| 1 | Imagem das gravuras | Passe-partout e obra recortados da foto 01, com a perspectiva corrigida e o branco equilibrado | Foto 01 | alta (aparência) |
| 2 | Remos (`remos`) | Cada um com 1,20 m de comprimento. A pá tem 13 cm de largura, o cabo 27 mm de diâmetro e a empunhadura 7 cm. Os dois ficam paralelos, um 25 cm acima do outro: o verde em cima, com o cabo à esquerda; o azul embaixo, com o cabo à direita. | Tamanho comum de remo decorativo; as proporções foram medidas na foto 02 | baixa (comprimento); média (proporções) |
| 2 | Desenho dos remos | Madeira, pá branca com filetes cor de cobre, chevron verde (`#7EA63A`) ou azul-marinho (`#141A3A`), ponta de madeira, anéis no cabo e corda de sisal | Foto 02 (ampliada) | alta |
| 3 | Quadros P&B (`quadros_pb`) | Quadrados, 0,40 × 0,40 m. Moldura de carvalho claro com 10 mm de face. Ficam lado a lado, com 22 cm entre eles (conjunto 1,02 × 0,40). | Formato quadrado na foto 03; tamanho comparado à cama (foto 07) | baixa |
| 3 | Imagem dos quadros P&B | Palafitas e árvore, recortadas da foto 03 e convertidas para tons de cinza | Foto 03 | alta (aparência) |
| 4 | Mesa (`mesa_computador`) | Tampo de madeira de 1,60 × 0,60 m, com 25 mm de espessura, a 0,76 m do piso. | Altura-padrão de mesa; largura pela proporção na foto 04 | baixa |
| 4 | Gaveteiro branco | 0,62 × 0,52 × 0,735 m, sob a ponta direita do tampo, que avança 8 cm além dele. À esquerda tem um nicho aberto com uma prateleira no alto e o PC embaixo. À direita, uma gaveta e uma porta. | Foto 04 | baixa |
| 4 | Apoio da ponta esquerda | Mão francesa preta fixada na parede | Peça escura sob a ponta do tampo nas fotos 04 e 08 | **baixa (a confirmar)** |
| 4 | PC | Gabinete branco de 0,20 × 0,44 × 0,46 m, com logo vermelho e adesivos | Foto 04 | baixa |
| 4 | Monitores | Horizontal de ~24" (0,54 × 0,33 m) com light bar e webcam. Vertical de ~18,5" (0,25 × 0,40 m), virado 25° para quem senta. Os dois ficam num braço articulado preto. | Proporções na foto 04 | baixa |
| 4 | PS5 | Em pé, 0,39 × 0,104 × 0,26 m, com o headset pendurado | Medida oficial do console | alta |
| 4 | Acessórios | Mousepad grande preto (0,88 × 0,40), mouse e controle | Fotos 04 e 08 | baixa |
| 5 | Cadeira (`cadeira_escritorio`) | Base estrela de 0,62 m com rodízios duplos. Assento de 0,49 × 0,49 m a 0,52 m do piso. Encosto de tela, curvo, inclinado 12°, com o topo a ~1,16 m. Braços em T. Estrutura cinza, tecido e tela grafite. | Foto 08; proporções de cadeira ergonômica | média (forma); baixa (medidas) |
| 6 | Cama (`cama_casal`) | Casal-padrão de 1,38 × 1,88 m. Box até 0,30 e colchão até 0,55. O edredom branco tem listras finas cinza (período de 8,5 cm) e cai pelas laterais. Tem 3 travesseiros brancos e um rolo cinza. Sem cabeceira. | Medida-padrão de casal; fotos 06 e 07 | média (tipo); baixa (medidas) |
| 7 | Placas de samba (`placas_samba`) | Cada uma com 0,30 × 0,225 m e 4 mm de espessura, pretas, com moldura e texto creme. Ficam uma sobre a outra, com 13,5 cm entre elas. Textos: "SAMBA TAMBÉM É REZA" e "VIVE MELHOR QUEM SAMBA". | Proporção 1,32 na foto 05; o tamanho é estimado | baixa (tamanho); alta (desenho) |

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

