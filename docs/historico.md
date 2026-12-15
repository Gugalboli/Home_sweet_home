# Histórico de versões da planta

| Versão | Data | O que mudou |
|---|---|---|
| v1 | 15/12/2026 | Esboço topológico só a partir das fotos: hall, cozinha, sala, quarto, banheiro e varanda. |
| v2 | 15/12/2026 | Primeira versão em escala. O quarto saiu com 4,6 m porque as diagonais foram somadas por engano. |
| v3 | 15/12/2026 | Diagonais descartadas: quarto com 3,50 m. Largura única de 2,85 m para quarto e sala. Hall estreito colado na parede oeste. Cozinha horizontal (1,90). |
| v4 | 15/12/2026 | Validação com o vídeo. Entraram marcenaria (estante, prateleiras, aéreo, bancada), louças, aquecedor, alçapão, tomadas, interruptores, pontos de luz, ralos, portas com abertura, janelas e cobogó. Primeira saída em SVG, PNG e DXF. Arquivos em `blueprints/historico/v4_2026-12-15/`. |
| v5 | 15/12/2026 | O buraco na sala é um **furo de ar-condicionado**, não uma janela. Entrou o **vão técnico** (~0,35) entre a sala e a cozinha. A cozinha passou para 1,60 e a janela dela foi para a parede leste recuada, dando para o vão. Arquivos em `blueprints/historico/v5_2026-12-15/`. |
| v6 | 15/12/2026 | **Cozinha revista com o vídeo (0:04–0:18) e a foto 09.** A bancada passou a ser **colada na parede oeste** (a da porta), com ≈0,95 m e um pé na ponta leste, deixando ≈0,65 m de chão livre até a parede da janela. O **armário aéreo** agora ocupa a parede sul inteira. Entraram a prateleirinha acima da ponta da bancada, a torneira de parede, o tubo vertical na quina SE e o porta-pano. A porta da cozinha subiu (vão de 9,28 a 9,98) para não bater na bancada, e o interruptor foi para a parede norte. Arquivos em `blueprints/historico/v6_2026-12-15/`. |
| v7 | 15/12/2026 | **Acabamentos.** Nova folha `planta_acabamentos.{svg,png}` com piso (cor, formato e direção das réguas), paredes (pintura, textura ou azulejo), marcenaria, bancadas, portas e janelas, cada um com código e cor. Novo `planta_materiais.json` para o Blender, e camada ACABAMENTOS no DXF. Detalhes em `docs/acabamentos.md`. A geometria não mudou. **Versão atual.** |
