"""Leva coordenadas da planta v11 (retângulo de 2,85 m) para a geometria atual (blueprints/atual/planta_geometria.json).

Cada ponto é levado pela posição relativa dentro do seu cômodo (0 = uma parede, 1 = a parede oposta):
o que estava encostado numa parede continua encostado nela. Ponto fora dos cômodos vai para a parede do cômodo mais próximo.

Uso como script (arranjo do menu Objetos):  python scripts/remapear_coords.py entrada.json saida.json
"""
import json, os, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V11 = {  # cômodos da planta v11 (x0, y0, x1, y1)
    "banheiro": (0.00, 0.00, 1.15, 2.30),
    "varanda":  (1.30, 0.00, 2.85, 2.30),
    "quarto":   (0.00, 2.40, 2.85, 5.90),
    "sala":     (0.00, 6.23, 2.85, 9.13),
    "hall":     (0.00, 9.23, 0.85, 10.53),
    "cozinha":  (0.95, 9.23, 2.55, 10.53),
}
NOVO = json.load(open(os.path.join(RAIZ, "blueprints", "atual", "planta_geometria.json")))["comodos"]

def _dist(r, x, y):
    x0, y0, x1, y1 = r
    dx = max(x0 - x, 0, x - x1); dy = max(y0 - y, 0, y - y1)
    return (dx * dx + dy * dy) ** 0.5

def comodo_v11(x, y):
    return min(V11, key=lambda k: (_dist(V11[k], x, y), (V11[k][2] - V11[k][0]) * (V11[k][3] - V11[k][1])))

def remap(x, y):
    k = comodo_v11(x, y)
    a0, b0, a1, b1 = V11[k]; n0, m0, n1, m1 = NOVO[k]
    u = min(max((x - a0) / (a1 - a0), 0.0), 1.0); v = min(max((y - b0) / (b1 - b0), 0.0), 1.0)  # fora do cômodo: vai para a parede
    return round(n0 + u * (n1 - n0), 3), round(m0 + v * (m1 - m0), 3)

def remap_arranjo(a):
    a = json.loads(json.dumps(a))
    for d in a.get("objetos", []):
        d["x"], d["y"] = remap(d["x"], d["y"])
    return a

if __name__ == "__main__":
    a = json.load(open(sys.argv[1], encoding="utf-8"))
    a = a.get("arranjo", a)
    json.dump(remap_arranjo(a), open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("ok:", sys.argv[2])
