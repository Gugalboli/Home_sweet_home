# Metodologia

## 1. Insumos
- **Fotos 01, 03 e 11:** capturas de tela do app **Medida** do iPhone, com linhas e valores sobrepostos.
- **Demais fotos:** câmera 0,5× (ultra-angular).
- **Vídeo do tour:** 71 s, 1024×576.

## 2. Princípios
- **A lente 0,5× não afeta os números do app Medida**, que vêm do rastreamento AR. Ela distorce muito as bordas da imagem, então **não se tira medida de foto comum**. As fotos comuns servem para entender a **topologia** (o que está onde) e para fazer estimativas por **objetos de tamanho conhecido**.
- **App Medida sem LiDAR:** o erro típico é de ±2 a 5 cm por segmento, e pode passar de 10 cm em segmentos longos ou feitos com pressa. Os pontos às vezes "grudam" em superfícies erradas, por exemplo no topo de uma porta em vez do chão.
- **A hierarquia de evidência**, da mais forte para a mais fraca:
  1. medição consistente em mais de uma leitura;
  2. medição única;
  3. restrição geométrica (soma de larguras, regras ditas pelo Gustavo);
  4. estimativa por objetos de tamanho padrão;
  5. chute.

## 3. Interpretação das linhas do app
- Uma linha que liga um ponto do chão ao topo de uma porta é **diagonal**: descarte. Foi o caso de 1,22 m e 2,03 m na foto 01.
- Uma linha na altura do topo das portas mede a largura na parede de fundo, mas não está no chão. É o caso de 1,18 m e 1,35 m.
- Segmentos verticais junto a portas medem a **altura das portas** (2,06 e 2,07 m).
- Segmentos curtos perpendiculares a um vão medem a **espessura da parede ou do batente** (33 cm).

## 4. Normalização
1. **Largura única:** a média das leituras independentes (2,78 / 2,83 / 2,87) dá **2,85 m**, aplicada a quarto e sala.
2. **Profundidade do quarto:** média das duas paredes (3,41 / 3,57), ou seja, **3,50 m**.
3. **Sala:** a linha de 4,19 m (foto 03) foi lida como o comprimento da parede oeste, do hall até o fundo da sala. 4,19 − 1,30 (hall) ≈ **2,90 m**.
4. **Faixa de entrada:** a largura de 2,85 m é dividida assim:
   - hall: 0,85
   - parede: 0,10
   - cozinha: 1,60
   - parede: 0,10
   - vão técnico: ~0,35 (vai além da linha da parede externa)

   As leituras de 2,00 e 2,04 m para o comprimento da cozinha não cabem nessa conta e foram tratadas como superestimadas (pegaram parede ou batente).
5. **Banheiro e varanda (estimativa por objetos):**
   - Profundidade de 2,30 m = área da porta (~0,70) + vaso (~0,65) + box (~0,90).
   - Largura do banheiro: 1,15 m.
   - Largura da varanda: o que sobra, 1,55 m.
   - A porta dupla da varanda tem 1,35 m.
6. **Pé-direito:** não foi medido. A estimativa de 2,60 m vem da proporção entre as portas de 2,06 m com bandeira e o teto, nas fotos.

## 5. Validação com o vídeo
Foram extraídos quadros a cada 1 a 2 s (`ffmpeg -vf fps=1/2,scale=512:-1,tile=4x3`). O vídeo confirmou a topologia e a ordem de grandeza das medidas, e mostrou os itens fixos: marcenaria, louças e pontos elétricos.

**Ele não confirma posições exatas.** As tomadas e os interruptores estão em posições aproximadas, na parede correta.

## 6. Graus de confiança
- **Alta:** largura de 2,85, quarto de 3,50, vão de 1,03, altura das portas, parede de 33 cm.
- **Média:** sala de 2,90, cozinha de 1,60 × 1,30, hall de 0,85.
- **Baixa:** banheiro, varanda, vão técnico, pé-direito, posição dos pontos elétricos.

## 7. Como melhorar a precisão (se houver nova visita)
- Medir cada parede com trena no rodapé, em sentido horário, e anotar num croqui à mão.
- Medir o pé-direito, as larguras de portas e janelas e a altura dos peitoris.
- Com um iPhone Pro (LiDAR), escanear cada cômodo com um app baseado no RoomPlan (Polycam, Magicplan), que exporta a planta e o modelo 3D.

## 8. Cores e acabamentos (v7)
- As cores saem da **mediana dos pixels** de áreas sem sombra forte, com **balanço de branco** feito pela parede ou pelo teto brancos da mesma imagem. Os detalhes e a tabela bruto → corrigido estão em `docs/acabamentos.md`.
- Os formatos (largura das réguas, tamanho de azulejo e de placa) são **estimativas visuais**: confiança baixa.
- A direção das réguas foi lida pelas linhas do piso em cada foto: N-S em quarto, varanda, sala e hall, e L-O na cozinha.
