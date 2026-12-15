# Pendências

## Dúvidas em aberto
- [ ] Largura real do **vão técnico** e se ele ocupa toda a profundidade da cozinha ou só um trecho junto à sala.
- [ ] Posição exata de **tomadas e interruptores** (hoje só a parede está certa).
- [ ] **Pé-direito** real (estimado em 2,60 m).
- [ ] Larguras das portas (entrada, cozinha, banheiro). Hoje são valores padrão.
- [ ] Profundidade do banheiro e da varanda (±0,30 m).
- [ ] Espessura real das paredes (hoje são valores padrão, exceto a de 33 cm).
- [ ] Altura e peitoril das janelas basculantes (banheiro e cozinha) e do furo do ar-condicionado.
- [ ] Comprimento exato da bancada da cozinha e do espaço livre (hoje ≈0,95 + ≈0,65). Saber se o espaço é para fogão ou geladeira e onde fica o ponto de gás.
- [ ] Recorte/nicho alto na quina NE da cozinha, ao lado da janela (as medidas 64 / 15 / 21 / 39 cm da foto 03).
- [ ] Se a cozinha tem mesmo azulejo nas paredes norte e sul. O vídeo (0:12–0:17) mostra juntas, mas o Gustavo não tem certeza.
- [ ] **Orientação real da fachada** (para o sol do site). O endereço foi conferido no OpenStreetMap (15/12): a rua é um retorno em U com um parquinho no meio, mas os prédios não estão desenhados no mapa. Falta o Gustavo dizer de que lado do U fica o prédio. Hoje supomos a varanda virada para o **norte**; se for outra, basta mudar `FACHADA_AZ` em `site/app.js`. O endereço não entra no repositório.
- [ ] Espessura da parede oeste no trecho da estante e profundidade real do nicho.
- [ ] Alturas do modelo 3D sem medição: topo dos vãos (2,10–2,20), bandeiras (até 2,45), janelas altas, aéreo da cozinha (1,60–2,40) e estante (até 2,45).
- [ ] Tamanho real das réguas do piso e dos azulejos, e cores sob luz neutra (hoje vêm de fotos com HDR).
- [ ] Se a torneira da varanda é ponto de máquina de lavar e se há tomada ali.

## Melhorias do modelo 3D (a priorizar com o Gustavo)
1. ~~**Realismo de luz**~~: feito na v9. Ainda dá para melhorar: reflexos de piso e espelho, luz de fim de tarde mais quente, sombras da noite nos móveis.
2. **Detalhes que faltam:** batentes e guarnições das portas, rejunte em relevo, puxadores, interruptores, ducha do box, registro do gás, porta-pano, ralos.
3. **Mobília e decoração:** catálogo de móveis para arrastar e girar, trocar cores de parede e de piso, salvar e comparar layouts e medir distâncias.
4. **Navegação:** colisão mais suave, sentar e agachar, tela cheia, óculos VR (WebXR) e um tour guiado pelos cômodos.
5. **Fidelidade:** confirmar alturas (pé-direito, janelas, bandeiras, aéreo) e a vista real da varanda (v10: vista pintada a partir da foto, não exata).

## Próximos passos
- [x] Modelo 3D no Blender: paredes até 2,60, portas, janelas e marcenaria (v8).
- [x] Site 3D publicado no Cloudflare (15/12/2026).
- [ ] Validar a planta (v8) e o site com o Gustavo e com a namorada, que também esteve na visita.
- [ ] Melhorias do modelo 3D (lista acima).
- [ ] Planejar o layout de mobília (cama, sofá, mesa, geladeira, máquina de lavar) no site.
