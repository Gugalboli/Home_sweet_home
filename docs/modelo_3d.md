# Modelo 3D e site

## Fluxo
```
scripts/gerar_planta.py   →  blueprints/atual/planta_geometria.json + planta_materiais.json (+ SVG/PNG/DXF)
scripts/gerar_modelo_3d.py →  modelo3d/apartamento.blend (editável) + modelo3d/apartamento.glb
                              e uma cópia em web/modelo/ (glb + os dois JSONs)
web/                      →  site estático (three.js) para andar pelo apartamento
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
cd web && python -m http.server 8000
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
- **Portas** na posição aberta da planta. A porta de entrada é de madeira escura; a da varanda tem vidro em cima e veneziana embaixo.
- **Marcenaria e louças:**
  - estante embutida do quarto, prateleiras da sala;
  - na cozinha: bancada de granito com pé, cuba inox, armário aéreo e prateleirinha;
  - no banheiro: box de vidro, pia de mármore e vaso;
  - na varanda: aquecedor, cobogó com furos vazados;
  - tomadas, plafons e ventilador de teto.
- **Entorno simples:** corredor do prédio (paredes amarelas), vão técnico com a condensadora e um fundo de árvores na fachada.

Alturas sem medição (confiança baixa) ficam em `ABERTURAS`, `JANELAS_3D` e `PE_DIREITO` no fim do `gerar_planta.py`. Os móveis estão em `gerar_modelo_3d.py`.

## Visualizador (web/)
- **Andar:**
  - no computador, arrastar para olhar, `WASD` ou setas para andar e `Shift` para correr; o botão *Imersivo*, na ajuda, trava o mouse;
  - no celular, o lado esquerdo da tela é o joystick e o lado direito serve para olhar;
  - colisão com paredes, móveis e portas.
- **Maquete:** vista orbital sem teto (`M`).
- **Ferramentas:** teto liga/desliga (`T`), dia/noite (`L`), atalhos `1–6` para os cômodos e minimapa clicável para se teletransportar.
- O three.js r187 fica copiado em `web/vendor/` (licença MIT), então o site não depende de CDN.

## Publicar no Cloudflare Pages
O site é **estático**: basta publicar a pasta `web/`. Não há etapa de build.

**Opção A — ligar ao GitHub (recomendado, publica a cada push)**
1. No painel do Cloudflare, vá em *Workers & Pages → Create → Pages → Connect to Git* e escolha o repositório `Home_sweet_home`.
2. *Production branch:* `main` (ou a branch que você quiser publicar).
3. *Framework preset:* None. *Build command:* (vazio). *Build output directory:* `web`.
4. *Save and Deploy*. O endereço será `https://<projeto>.pages.dev`.

**Opção B — publicar da sua máquina com o Wrangler**
```bash
npx wrangler login
npx wrangler pages deploy web --project-name home-sweet-home
```

**Privacidade:** um site no Pages é público para quem tiver o link. Para restringir a você e à sua namorada, use o **Cloudflare Access** (Zero Trust, gratuito até 50 usuários): *Zero Trust → Access → Applications → Add → Self-hosted*, com o domínio `<projeto>.pages.dev` e uma política *Emails* com os dois endereços.

## Próximos passos
1. **Mobília:** catálogo de móveis (cama, sofá, mesa, geladeira, máquina de lavar) que dá para arrastar, girar e salvar layouts no navegador.
2. Medir com trena as alturas que faltam (pé-direito, janelas, bandeiras) e substituir as estimativas.
3. Melhorar o render: iluminação "assada" (bake) no Blender para luz e sombras mais realistas no site.
