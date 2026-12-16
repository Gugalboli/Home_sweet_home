# Propostas de design de interiores

Pedido do Gustavo em 16/12/2026: um botão no site com a visão de um designer de interiores, para comparar a disposição
que ele está montando com outras, numa linha de **luz baixa, plantas, quadros e madeira**.

## No site
- **Disposição** (menu suspenso na barra de cima): troca entre *Minha disposição* (a do menu Objetos, salva na nuvem)
  e as propostas. Abrir uma proposta **não muda nada** na disposição do Gustavo. Mexer numa proposta vale só
  naquela tela (as mudanças ficam guardadas na proposta enquanto a página estiver aberta).
- **Design** (botão): painel com a ideia da proposta, prós e contras, técnicas, plano de luz, paleta, lista de compras e
  referências. *Usar como a minha disposição* troca a disposição do Gustavo pela proposta e, antes, guarda a anterior
  como versão compartilhada (link `?v=`), para voltar quando quiser.
- Link direto para uma proposta: `?d=sala-na-varanda` ou `?d=quarto-na-varanda`.

## Arquivos
- `scripts/gerar_propostas.py` gera `site/propostas/propostas.json`. Cada proposta tem um `arranjo` no mesmo formato
  do menu Objetos e das versões compartilhadas (`worker/index.js`). A cozinha e a varanda vêm da disposição atual do
  Gustavo (o script baixa `/api/arranjo`; ou `--minha arquivo.json`).
- `site/design.js`: menu e painel. `site/objetos.js`: `mostrarDisposicao(p)` e `adotarProposta()`.
- Móveis novos (categorias *Móveis* e *Tapetes e cortinas* do menu Objetos): `scripts/objetos_genericos.py`, ver `docs/objetos.md`.

## As propostas
| | A · Sala-jardim na varanda | B · Quarto na varanda |
|---|---|---|
| Cômodo da varanda (com luz natural) | sala + escritório + jantar | quarto (suíte com varanda e banheiro) |
| Cômodo da entrada (sem janela) | quarto | sala + escritório + jantar |
| A favor | trabalho e plantas com luz do dia; quarto escuro e silencioso | quarto privativo; acorda com as árvores; jantar junto da cozinha |
| Contra | todos atravessam o quarto para ir à sala e ao banheiro | mesa do computador sem luz natural; visita passa pelo quarto para ir ao banheiro |

Observação de planta que pesa na escolha: o cômodo da entrada **não tem janela** (só recebe luz pelo vão de 1,03 m e
pela cozinha) e as portas do banheiro e da varanda abrem para fora do cômodo da frente.

## Linha e técnicas (resumo)
Minimalismo quente (Japandi) + biofilia + luz baixa em camadas. Regras usadas nas duas propostas:
- 60-30-10: branco quente e linho / madeira (freijó e nogueira) / acento verde e terracota.
- Luz em 3 camadas (ambiente indireta, tarefa, destaque), cada uma com intensidade diferente e dimmer; 2.400 a 2.700 K
  à noite (3.000 K só na mesa de trabalho); fontes na altura dos olhos ou abaixo; plafon apagado à noite.
- Circulação de 60 a 90 cm; 40 a 45 cm entre sofá e mesa; 60 cm ao lado da cama; 75 cm atrás da cadeira de jantar.
- Quadros com centro a 1,45–1,55 m; sobre sofá/cabeceira, base 15–25 cm acima do móvel.
- Tapete ancorando a zona; pendente a 75–90 cm do tampo da mesa.
- Plantas de muita luz só no cômodo da varanda; no fundo, só as de pouca luz (zamioculca, jiboia).
- Os objetos do Gustavo entram como protagonistas (curadoria pessoal).

## Fontes
- Luz em camadas: [Living Etc](https://www.livingetc.com/us/advice/layered-lighting)
- Distâncias: [Homes & Gardens](https://www.homesandgardens.com/interior-design/living-rooms/a-guide-to-living-room-clearances-measurements-and-spacing)
- Biofilia: [Living Etc](https://www.livingetc.com/advice/biophilic-design-is-about-people-not-plants); Japandi: [Apartment Therapy](https://www.apartmenttherapy.com/what-is-japandi-37497332)
- Referências de clima: [André Luque, São Paulo (Wallpaper*)](https://wallpaper.com/design-interiors/sao-paulo-apartment-andre-luque), [Melina Romano (Dezeen)](https://www.dezeen.com/?p=1471972), [Guto Requena (Wallpaper*)](https://wallpaper.com/architecture/the-terrace-apartment-estudio-guto-requena-sao-paulo-brazil)

## Pendências
- O Gustavo tem guarda-roupa? As duas propostas incluem um (1,50 m em A, 1,20 m em B).
- Medidas dos móveis novos são de modelos comuns (confiança baixa).
