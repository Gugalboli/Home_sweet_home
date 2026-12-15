# Acabamentos e cores (v8)

Levantamento visual a partir das fotos (`referencias/fotos/`) e do vídeo do tour. Serve de insumo para os materiais do modelo 3D (Blender) e para a folha `blueprints/atual/planta_acabamentos.{svg,png}`.

**Fonte única:** os materiais estão no dicionário `MATERIAIS` de `scripts/gerar_planta.py`. O script exporta `blueprints/atual/planta_materiais.json` (cor hex, rugosidade sugerida, formato e confiança por material; piso e parede por cômodo; direção das réguas). Mude lá e regenere. Esta página só explica.

## Como as cores foram tiradas
1. Para cada superfície, recortei uma área sem sombra forte nem reflexo e tirei a **mediana** dos pixels.
2. Corrigi o **balanço de branco** usando uma parede ou o teto branco da mesma imagem como referência (escala por canal até um branco de tinta, `#ECECE8`).
3. Sempre que possível, cruzei **duas fontes** (foto + quadro do vídeo) e arredondei para um valor representativo.

**Limites:** celular com HDR automático, luz mista (sol da varanda + lâmpadas) e lente 0,5×. Use as cores como **ponto de partida** e ajuste no render olhando as fotos lado a lado. A varanda, por exemplo, dava um tom azulado por reflexo do céu, que foi descartado.

Amostras brutas → corrigidas (para referência):

| Superfície | Fonte | Bruto | Corrigido |
|---|---|---|---|
| Piso do quarto | foto 04 | #73736B | #B0AFA8 |
| Piso do quarto | vídeo 0:45 | #7C7269 | #A69C97 |
| Piso da sala | foto 05 | #625D47 | #A59D8C |
| Piso da sala | foto 10 (subexposta) | #40331A | #6B5834 |
| Piso do hall | foto 08 | #716E5C | #B0AFA0 |
| Piso da cozinha | foto 09 | #605948 | #817A6E |
| Piso do banheiro | foto 07 | #939581 | #CAC8B0 |
| Granito | vídeo 0:09 | #5C4C3D | #B1987D |
| Porta de entrada | vídeo 0:01 | #332927 | (sem referência branca) |

## Por cômodo

| Cômodo | Piso | Paredes | Teto | Rodapé | Outros |
|---|---|---|---|---|---|
| **Quarto** | PV1, réguas no sentido N-S | T1 | TT | RD | Estante embutida MW1 (interior do armário de baixo MW2); ventilador branco de 3 pás com luz; um interruptor com placa bege/madeira ao lado da estante |
| **Varanda / A.S.** | PV1, N-S (o mesmo do quarto) | T2 (textura) | TT | RD | Mureta CB1 (alvenaria branca com painel de cobogó 12 × 5) (a tela de proteção das fotos fica fora do modelo, pedido do Gustavo); batente externo creme; aquecedor a gás branco com duto de alumínio |
| **Banheiro** | CR1, placas ~45 × 45 | AZ2 até o teto | TT, com grelha de exaustão | — | Bancada MB1 com cuba branca; vaso branco com caixa acoplada; box de vidro incolor de correr com soleira branca; janela JN1 |
| **Sala** | PV1 (o mesmo do quarto, v11), N-S | T1 | TT, plafon | RD | Prateleiras MW1 |
| **Hall** | PV1, N-S | T1 | TT, alçapão (a tampa não aparece na foto 08) | RD | Porta de entrada PD1 |
| **Cozinha** | PV1 (o mesmo do resto do apartamento, v11), réguas no sentido L-O | AZ1 nas paredes norte e sul, até o teto (confiança média). Parede leste (da janela) **pintada, T1** | TT, plafon | — | Bancada GR1 com espelho e pé tubular branco; cuba INX; aéreo e prateleirinha MW1; janela JN1; porta-pano e torneira cromados |

## Materiais

| Código | Material | Cor base | Secundária | Formato | Confiança |
|---|---|---|---|---|---|
| PV1 | Vinílico amadeirado cinza-claro (greige) | #ABA59C | #8F8980 (veio) | Réguas ~0,20 × 1,20, juntas desencontradas | Cor média, formato baixa |
| CR1 | Cerâmica branco-gelo acetinada | #E4E1D6 | #C9C6BD (rejunte) | ~0,45 × 0,45 | Cor média, formato baixa |
| T1 | Pintura acrílica branca fosca | #F1F0EB | — | Liso | Alta |
| T2 | Textura acrílica branca (grafiato fino) | #ECEBE6 | — | Textura fina | Média |
| TT | Teto pintado branco | #F6F6F3 | — | Liso | Alta |
| AZ1 | Azulejo branco brilhante (cozinha) | #EEEDE7 | #D6D4CC (rejunte) | Retangular horizontal ~0,20 × 0,30 | Cor alta, formato baixa |
| AZ2 | Azulejo branco brilhante (banheiro) | #F0EFEA | #D9D7D0 | Retangular horizontal ~0,30 × 0,40 | Cor alta, formato baixa |
| RD | Rodapé branco | #F3F2EE | — | ~7 cm | Média |
| GR1 | Granito bege-marrom salpicado de preto e branco | #A88F76 | #3B3029 (grão escuro) | Tampo 2 cm + espelho ~10 cm | Média |
| MB1 | Mármore branco | #ECEAE4 | #C8C6C0 (veio) | Tampo com cuba de embutir | Média |
| MW1 | Marcenaria pintada de branco | #EEEDE8 | — | Portas lisas, puxador botão | Alta |
| MW2 | Interior em madeira marrom-avermelhada | #5A2A1E | — | — | Baixa (aparece pouco e com sombra) |
| PD1 | Porta de entrada e batente em madeira marrom-escura | #3B2B25 | — | ~0,75 × 2,10 | Média |
| PD2 | Portas internas brancas com almofadas | #F0EFEA | — | Maçaneta cromada | Alta |
| PD3 | Porta da varanda branca: vidro em cima (folha direita jateada), veneziana embaixo + bandeira | #F0EFEA | — | 1,35 (3 folhas: 2 dobráveis à esquerda + 1 à direita) × 2,06 + bandeira | Alta |
| JN1 | Basculante de alumínio branco | #F2F2F0 | — | Alta, na cozinha e no banheiro | Alta |
| CB1 | Cobogó de concreto pintado de branco-gelo | #D9D7D2 | — | Furos quadrados ~8 cm | Média |
| INX | Cuba de inox escovado | #B8B8B5 | — | ~0,40 × 0,30 | Alta |
| LC1 | Louças brancas e metais cromados | #F7F7F5 | — | — | Alta |

## Dicas para o Blender
- **Pisos:** use uma textura PBR de "vinyl plank" com as réguas no sentido indicado e tinja pela cor base. Rugosidade ~0,6.
- **Paredes:** são quase todas brancas. O que vai dar realismo é a **iluminação**: sol da manhã pela varanda (leste-sudeste) e plafons de luz branca-quente.
- **Azulejos:** normal map de grade com rejunte de ~2 mm.
- **Granito:** textura de ruído (Voronoi + Noise) sobre #A88F76 com grãos #3B3029 e brancos.

**v11:** o Gustavo pediu o piso do quarto (PV1) em todo o apartamento, menos o banheiro. As fotos mostravam a sala, o hall e a cozinha mais escuros (antigo PV2, #7F705B), talvez pelo HDR do celular; vale a decisão do Gustavo.
