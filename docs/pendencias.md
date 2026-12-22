# Pendências

## Dúvidas em aberto
- [ ] Largura real do **vão técnico** e se ele ocupa toda a profundidade da cozinha ou só um trecho junto à sala.
- [ ] Posição exata de **tomadas e interruptores** (hoje só a parede está certa). Na v12.4 o modelo das peças veio das fotos; a posição ao longo da parede e as alturas dos interruptores (1,20) continuam estimadas.
- [ ] **Pé-direito** real (estimado em 2,60 m).
- [ ] Larguras das portas de entrada e da cozinha (a do banheiro foi medida na v12: 0,61 × 1,90).
- [ ] Confirmar a leitura da v12.3: banheiro 1,40 × 2,12 com porta 0,70 × 2,06 e forro ~2,40 (estimados)? varanda com 1,65 (o app deu 1,41)?
- [x] Profundidade do banheiro e da varanda (v12: 2,00 e 2,12).
- [ ] Espessura real das paredes (hoje são valores padrão, exceto a de 33 cm).
- [ ] Altura e peitoril das janelas basculantes (banheiro e cozinha) e do furo do ar-condicionado.
- [ ] Comprimento exato da bancada da cozinha e do espaço livre (hoje ≈0,95 + ≈0,65). Saber se o espaço é para fogão ou geladeira e onde fica o ponto de gás.
- [ ] Recorte/nicho alto na quina NE da cozinha, ao lado da janela (as medidas 64 / 15 / 21 / 39 cm da foto 03).
- [ ] Se a cozinha tem mesmo azulejo nas paredes norte e sul. O vídeo (0:12–0:17) mostra juntas, mas o Gustavo não tem certeza.
- [x] **Orientação da fachada:** ~125° (leste-sudeste). O prédio fica na curva da praça, virado para o parquinho (OpenStreetMap + Gustavo, 15/12). Confiança média: os prédios não estão desenhados no mapa, então o ângulo é o da rua em frente (±20°). Bate com a foto da varanda, que mostra sol da manhã entrando pela esquerda. O endereço não entra no repositório.
- [ ] Espessura da parede oeste no trecho da estante e profundidade real do nicho.
- [ ] Alturas do modelo 3D sem medição: topo dos vãos (2,10–2,20), bandeiras (até 2,45), janelas altas, aéreo da cozinha (1,60–2,40) e estante (até 2,45).
- [ ] Tamanho real das réguas do piso e dos azulejos, e cores sob luz neutra (hoje vêm de fotos com HDR).
- [ ] Se a torneira da varanda é ponto de máquina de lavar e se há tomada ali.
- [ ] **Medir os objetos do Gustavo** com trena: quadros (os dois pares), remos, placas, mesa e gaveteiro, monitores, cama e altura do box. Confirmar também como a ponta esquerda da mesa se apoia. Hoje as medidas são estimadas (ver `docs/objetos.md`).

## Melhorias do modelo 3D (a priorizar com o Gustavo)
1. ~~**Realismo de luz**~~: feito na v9. Ainda dá para melhorar: reflexos de piso e espelho, luz de fim de tarde mais quente, sombras da noite nos móveis.
2. **Detalhes que faltam:** rejunte em relevo, ducha do box, registro do gás, porta-pano, ralos, rodapé-canaleta (as fotos mostram um rodapé com canal para fio). Batentes, guarnições, puxadores, tomadas e interruptores entraram na v12.4.
3. **Mobília e decoração:** catálogo de móveis para arrastar e girar, trocar cores de parede e de piso, salvar e comparar layouts e medir distâncias.
4. **Navegação:** colisão mais suave, sentar e agachar, tela cheia, óculos VR (WebXR) e um tour guiado pelos cômodos.
5. **Fidelidade:** confirmar alturas (pé-direito, janelas, bandeiras, aéreo) e a vista real da varanda (v10: vista pintada a partir da foto, não exata).

## Próximos passos
- [x] Modelo 3D no Blender: paredes até 2,60, portas, janelas e marcenaria (v8).
- [x] Site 3D publicado no Cloudflare (15/12/2026).
- [ ] Validar a planta (v8) e o site com o Gustavo e com a namorada, que também esteve na visita.
- [ ] Melhorias do modelo 3D (lista acima).
- [x] Biblioteca 3D dos objetos do Gustavo (`modelo3d/objetos/`, 15/12/2026).
- [ ] Posicionar os objetos da biblioteca no apartamento (`gerar_modelo_3d.py`).
- [ ] Planejar o layout de mobília (cama, sofá, mesa, geladeira, máquina de lavar) no site.
