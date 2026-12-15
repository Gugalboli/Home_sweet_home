# Home Sweet Home

Planta baixa do apartamento quarto e sala no Jardim Botânico (RJ), reconstruída a partir de fotos, medições do app Medida do iPhone e um vídeo da visita. O objetivo é renderizar o apartamento em 3D e andar por ele no navegador.

![Planta atual](blueprints/atual/planta_apartamento.png)

- Planta atual: `blueprints/atual/` (SVG, PNG e DXF em metros)
- Como as medidas foram obtidas: [`docs/metodologia.md`](docs/metodologia.md)
- Tabela de medidas: [`docs/medidas.md`](docs/medidas.md)
- Acabamentos e cores: [`docs/acabamentos.md`](docs/acabamentos.md)
- **Modelo 3D (Blender) e site (three.js, publicado pelo Cloudflare a cada push na `main`):** [`docs/modelo_3d.md`](docs/modelo_3d.md)
- Contexto para o Claude: [`CLAUDE.md`](CLAUDE.md)

Para regenerar:

```bash
pip install -r scripts/requirements.txt
python scripts/gerar_planta.py
pip install -r scripts/requirements-3d.txt   # Blender (bpy), Python 3.13
python scripts/gerar_modelo_3d.py
```
