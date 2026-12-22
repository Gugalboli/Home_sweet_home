"""Leva a biblioteca de objetos do Gustavo (modelo3d/objetos/) para o site (site/objetos/).

O site usa esses arquivos no menu "Objetos", onde o usuário coloca, move, gira e muda o tamanho de cada item.
Não precisa do Blender: só lê o que o gerar_objetos.py já gerou.

Saída em site/objetos/:
  <id>.glb          malhas comprimidas com meshopt (gltf-transform, Node.js); sem Node, cópia direta
  <id>.webp         miniatura do preview (para a lista do menu)
  catalogo.json     id, nome, tipo, medidas e caixa envolvente de cada item (vem do objetos.json)

Uso:    python scripts/publicar_objetos.py
Rode de novo sempre que o gerar_objetos.py mudar algum objeto.
"""
import json
import os
import shutil
import subprocess

from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENT = os.path.join(RAIZ, "modelo3d", "objetos")
SAI = os.path.join(RAIZ, "site", "objetos")
os.makedirs(SAI, exist_ok=True)

dados = json.load(open(os.path.join(ENT, "objetos.json"), encoding="utf-8"))
itens = []
for it in dados["itens"]:
    glb, destino = os.path.join(ENT, it["arquivo"]), os.path.join(SAI, it["arquivo"])
    try:
        subprocess.run(["npx", "--yes", "@gltf-transform/cli@4.5.1", "meshopt", glb, destino, "--level", "medium"],
                       check=True, capture_output=True, text=True)
    except (OSError, subprocess.CalledProcessError) as e:
        print(f"AVISO: meshopt falhou em {it['id']}; copiando sem comprimir.", getattr(e, "stderr", e))
        shutil.copy(glb, destino)
    prev = os.path.join(ENT, "previews", f"{it['id']}.png")
    miniatura = None
    if os.path.exists(prev):
        img = Image.open(prev).convert("RGB")
        img.thumbnail((160, 160))
        miniatura = f"{it['id']}.webp"
        img.save(os.path.join(SAI, miniatura), "WEBP", quality=80)
    itens.append(dict(id=it["id"], nome=it["nome"], tipo=it["tipo"], arquivo=it["arquivo"], miniatura=miniatura,
                      largura=it["largura_x"], profundidade=it["profundidade_y"], altura=it["altura_z"],
                      bbox_min=it["bbox_min"], bbox_max=it["bbox_max"],
                      **{k: it[k] for k in ("categoria", "apoiavel", "luz", "tapete", "vento") if k in it}))
    print(f"{it['id']}: {os.path.getsize(glb) / 1e3:.0f} KB -> {os.path.getsize(destino) / 1e3:.0f} KB")

json.dump(dict(convencao=dados["convencao"], itens=itens),
          open(os.path.join(SAI, "catalogo.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"{len(itens)} objetos em {SAI}")
