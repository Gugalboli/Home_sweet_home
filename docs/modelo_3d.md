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
- **Portas** na posição aberta da planta. A porta de entrada é de madeira escura; a da varanda tem vidro em cima e veneziana embaixo.
- **Marcenaria e louças:**
  - estante embutida do quarto, prateleiras da sala;
  - na cozinha: bancada de granito com pé, cuba inox, armário aéreo e prateleirinha;
  - no banheiro: box de vidro, pia de mármore e vaso;
  - na varanda: aquecedor, cobogó com furos vazados;
  - tomadas, plafons e ventilador de teto.
- **Entorno simples:** corredor do prédio (paredes amarelas), vão técnico com a condensadora e um fundo de árvores na fachada.

Alturas sem medição (confiança baixa) ficam em `ABERTURAS`, `JANELAS_3D` e `PE_DIREITO` no fim do `gerar_planta.py`. Os móveis estão em `gerar_modelo_3d.py`.

## Visualizador (site/)
- **Andar:**
  - no computador, arrastar para olhar, `WASD` ou setas para andar e `Shift` para correr; o botão *Imersivo*, na ajuda, trava o mouse;
  - no celular, o lado esquerdo da tela é o joystick e o lado direito serve para olhar;
  - colisão com paredes, móveis e portas.
- **Maquete:** vista orbital sem teto (`M`).
- **Ferramentas:** teto liga/desliga (`T`), dia/noite (`L`), atalhos `1–6` para os cômodos e minimapa clicável para se teletransportar.
- O three.js r187 fica copiado em `site/vendor/` (licença MIT), com o decodificador meshopt,, então o site não depende de CDN.

## Publicação (Cloudflare Workers, automática)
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

## Próximos passos
1. **Mobília:** catálogo de móveis (cama, sofá, mesa, geladeira, máquina de lavar) que dá para arrastar, girar e salvar layouts no navegador.
2. Medir com trena as alturas que faltam (pé-direito, janelas, bandeiras) e substituir as estimativas.
3. Melhorar o render: iluminação "assada" (bake) no Blender para luz e sombras mais realistas no site.
