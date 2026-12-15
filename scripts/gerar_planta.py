"""Gera a planta baixa (SVG, PNG e DXF) a partir da geometria definida neste arquivo.

Uso:  python scripts/gerar_planta.py [pasta_saida]   (padrão: blueprints/atual)
Todas as medidas são internas, em metros. Eixo x = leste (0 na parede oeste),
eixo y = sul (0 na face interna da fachada). Ver docs/metodologia.md.
"""
import math, os, sys
OUT_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "blueprints", "atual")
os.makedirs(OUT_DIR, exist_ok=True)
from shapely.geometry import box, Polygon
from shapely.ops import unary_union
import ezdxf

# ---------- geometria (metros; x = leste, y = sul; y=0 = face interna da fachada) ----------
EXT = 0.15  # parede externa
W = 2.85

rooms = {
    "banheiro": (0.00, 0.00, 1.15, 2.30),
    "varanda":  (1.30, 0.00, 2.85, 2.30),
    "quarto":   (0.00, 2.40, 2.85, 5.90),
    "sala":     (0.00, 6.23, 2.85, 9.13),
    "hall":     (0.00, 9.23, 0.85, 10.53),
    "cozinha":  (0.95, 9.23, 2.55, 10.53),
}
outer = box(-EXT, -EXT, W + EXT, 10.53 + EXT)

# vãos que cortam parede (x0,y0,x1,y1)
cuts = {
    "porta_entrada": (0.05, 10.50, 0.80, 10.70),
    "porta_cozinha": (0.83, 9.28, 0.97, 9.98),
    "vao_hall_sala": (0.05, 9.10, 0.85, 9.26),
    "vao_sala_quarto": (0.88, 5.87, 1.91, 6.26),
    "porta_banheiro": (0.45, 2.27, 1.10, 2.43),
    "porta_varanda": (1.45, 2.27, 2.80, 2.43),
    "varanda_parapeito": (1.30, -0.20, 2.85, 0.01),
    "shaft": (2.65, 9.23, 3.10, 10.53),
}
walls = outer.difference(unary_union([box(*r) for r in rooms.values()] + [box(*c) for c in cuts.values()]))

# parapeito (cobogó) da varanda, mais baixo
parapet = (1.30, -0.12, 2.85, 0.0)

# janelas (na parede): (x0,y0,x1,y1, rotulo)
windows = [
    (0.15, -EXT, 1.00, 0.0, "janela basculante alta"),
    (2.55, 9.45, 2.65, 10.05, "janela basculante alta (dá p/ o vão técnico)"),
]

# portas: (hinge_x, hinge_y, leaf_len, ang_closed_deg, ang_open_deg)
# ângulos em coords de tela (y para baixo)
doors = [
    (0.80, 10.53, 0.75, 180, 270),   # entrada: dobradiça leste, abre para dentro do hall (norte)
    (0.95, 9.28, 0.70, 90, 0),       # cozinha: dobradiça norte, abre para dentro da cozinha (folha encosta na parede norte)
    (1.10, 2.30, 0.65, 180, 270),    # banheiro: dobradiça leste, abre para dentro do banheiro (norte)
    (1.45, 2.30, 0.675, 0, 270),     # varanda folha esquerda (abre para a varanda)
    (2.80, 2.30, 0.675, 180, 270),   # varanda folha direita
]

# ---------- mobiliário fixo / louças (retângulos) ----------
fixtures = [
    # (x0,y0,x1,y1, rotulo, estilo)  estilo: solid | dashed (acima da cabeça)
    (0.00, 0.00, 1.15, 0.90, "box", "solid"),
    (0.00, 1.55, 0.45, 2.05, "pia", "solid"),
    (0.10, 5.45, 0.82, 5.90, "estante embutida", "solid"),
    (2.00, 6.23, 2.50, 6.43, "prateleiras", "solid"),
    # cozinha (v6, vídeo 0:04–0:18 + foto 09): bancada colada na parede OESTE (da porta),
    # apoiada num pé na ponta leste; chão livre até a parede da janela (leste)
    (0.95, 9.98, 1.90, 10.53, "bancada granito", "solid"),
    (0.95, 10.18, 2.55, 10.53, "armario aereo", "dashed"),  # armário aéreo: parede sul inteira, de oeste a leste
    (1.50, 10.41, 1.85, 10.53, "", "dashed"),  # prateleirinha acima da ponta da bancada
    (0.27, 9.68, 0.57, 9.98, "", "dashed"),    # alçapão
    (1.30, 0.45, 1.50, 0.85, "", "solid"),     # aquecedor a gás
]

def toilet():
    # vaso encostado na parede oeste, de frente para leste
    tank = (0.00, 1.05, 0.18, 1.45)
    bowl_c = (0.40, 1.25)
    return tank, bowl_c

# ---------- elétrica / pontos ----------
outlets = [  # (x,y, parede: N S L O)
    (2.85, 3.30, "L"), (2.85, 4.90, "L"), (0.00, 4.20, "O"),
    (0.60, 6.23, "N"), (2.85, 7.70, "L"), (0.00, 7.90, "O"),
    (1.55, 10.53, "S"), (2.25, 10.53, "S"),
]
tv_points = [(2.85, 8.20, "L")]
switches = [(0.86, 5.90), (0.86, 9.10), (1.05, 9.23), (1.12, 2.40), (2.85, 6.40)]
lights = [(1.425, 4.15, "fan"), (1.425, 7.68, "luz"), (1.20, 9.70, "luz"), (0.90, 1.95, "luz"), (0.42, 10.25, "luz")]
water = [(1.38, 1.00, "torneira"), (0.57, 0.70, "ralo"), (0.95, 1.60, "ralo"),
         (1.32, 10.49, "torneira"), (2.50, 10.48, "prumada")]  # torneira de parede da cozinha; tubo vertical na quina SE

# ---------- SVG ----------
S = 115  # px por metro
OX, OY = 170, 175
def X(x): return OX + x * S
def Y(y): return OY + y * S

WIDTH, HEIGHT = 900, int(Y(10.53 + EXT) + 150)
out = []
A = out.append
A(f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}" font-family="Helvetica, Arial, sans-serif">')
A('<rect width="100%" height="100%" fill="#ffffff"/>')
A('<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#9aa3ad" stroke-width="1.2"/></pattern>'
  '<marker id="tick" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto"><line x1="2" y1="8" x2="8" y2="2" stroke="#333" stroke-width="1.4"/></marker></defs>')
A(f'<text x="{OX}" y="40" font-size="20" font-weight="bold" fill="#1d2733">Planta baixa — apartamento quarto e sala (Jardim Botânico)</text>')
A(f'<text x="{OX}" y="62" font-size="12" fill="#5b6672">Escala gráfica no rodapé · medidas internas em metros · pé-direito estimado 2,60 m · v6 (15/12/2026)</text>')

# pisos
for name, (x0, y0, x1, y1) in rooms.items():
    fill = "#eef3f7" if name in ("banheiro", "varanda", "cozinha") else "#f6f3ee"
    A(f'<rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{(x1-x0)*S:.1f}" height="{(y1-y0)*S:.1f}" fill="{fill}"/>')

# paredes
def poly_path(geom):
    polys = [geom] if geom.geom_type == "Polygon" else list(geom.geoms)
    d = ""
    for p in polys:
        for ring in [p.exterior] + list(p.interiors):
            pts = list(ring.coords)
            d += "M" + " L".join(f"{X(a):.1f},{Y(b):.1f}" for a, b in pts) + " Z "
    return d
A(f'<path d="{poly_path(walls)}" fill="#2f3a45" fill-rule="evenodd" stroke="#1d2733" stroke-width="1"/>')
px0, py0, px1, py1 = parapet
A(f'<rect x="{X(px0):.1f}" y="{Y(py0):.1f}" width="{(px1-px0)*S:.1f}" height="{(py1-py0)*S:.1f}" fill="url(#hatch)" stroke="#2f3a45" stroke-width="1"/>')
A(f'<line x1="{X(px0):.1f}" y1="{Y(-0.17):.1f}" x2="{X(px1):.1f}" y2="{Y(-0.17):.1f}" stroke="#2f3a45" stroke-width="1" stroke-dasharray="2 3"/>')

# vão técnico do prédio (shaft) + furo do ar-condicionado
A(f'<rect x="{X(2.65):.1f}" y="{Y(9.23):.1f}" width="{0.35*S:.1f}" height="{1.30*S:.1f}" fill="url(#hatch)" opacity="0.6"/>')
A(f'<text x="{X(2.825):.1f}" y="{Y(9.95):.1f}" font-size="9.5" text-anchor="middle" fill="#5b6672" transform="rotate(-90 {X(2.825):.1f} {Y(9.95):.1f})">vão técnico (condensadora)</text>')
A(f'<rect x="{X(2.68):.1f}" y="{Y(9.11):.1f}" width="{0.14*S:.1f}" height="{0.14*S:.1f}" fill="#ffffff" stroke="#e67e22" stroke-width="1.5" stroke-dasharray="3 2"/>')
A(f'<text x="{X(2.75):.1f}" y="{Y(8.98):.1f}" font-size="10" text-anchor="end" fill="#e67e22">furo do ar-condicionado</text>')
# janelas
for x0, y0, x1, y1, _ in windows:
    A(f'<rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{(x1-x0)*S:.1f}" height="{(y1-y0)*S:.1f}" fill="#ffffff" stroke="#1d2733" stroke-width="1"/>')
    if (x1 - x0) > (y1 - y0):
        ym = (y0 + y1) / 2
        A(f'<line x1="{X(x0):.1f}" y1="{Y(ym):.1f}" x2="{X(x1):.1f}" y2="{Y(ym):.1f}" stroke="#1d2733" stroke-width="1"/>')
    else:
        xm = (x0 + x1) / 2
        A(f'<line x1="{X(xm):.1f}" y1="{Y(y0):.1f}" x2="{X(xm):.1f}" y2="{Y(y1):.1f}" stroke="#1d2733" stroke-width="1"/>')

# portas
for hx, hy, L, a0, a1 in doors:
    r0, r1 = math.radians(a0), math.radians(a1)
    ex, ey = hx + L * math.cos(r1), hy + L * math.sin(r1)
    sx, sy = hx + L * math.cos(r0), hy + L * math.sin(r0)
    A(f'<line x1="{X(hx):.1f}" y1="{Y(hy):.1f}" x2="{X(ex):.1f}" y2="{Y(ey):.1f}" stroke="#1d2733" stroke-width="2"/>')
    sweep = 1 if ((a1 - a0) % 360) < 180 else 0
    A(f'<path d="M{X(sx):.1f},{Y(sy):.1f} A{L*S:.1f},{L*S:.1f} 0 0 {sweep} {X(ex):.1f},{Y(ey):.1f}" fill="none" stroke="#7b8794" stroke-width="1" stroke-dasharray="3 3"/>')

# mobiliário fixo
for x0, y0, x1, y1, lab, st in fixtures:
    dash = ' stroke-dasharray="5 4"' if st == "dashed" else ""
    fill = "none" if st == "dashed" else "#ffffff"
    A(f'<rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{(x1-x0)*S:.1f}" height="{(y1-y0)*S:.1f}" fill="{fill}" stroke="#3b6ea5" stroke-width="1.3"{dash}/>')
# detalhes: box (vidro de correr), estante (prateleiras), alçapão (X), aquecedor
A(f'<line x1="{X(0.05):.1f}" y1="{Y(0.90):.1f}" x2="{X(1.10):.1f}" y2="{Y(0.90):.1f}" stroke="#3b6ea5" stroke-width="3"/>')
A(f'<line x1="{X(0.27):.1f}" y1="{Y(9.68):.1f}" x2="{X(0.57):.1f}" y2="{Y(9.98):.1f}" stroke="#3b6ea5" stroke-width="1" stroke-dasharray="4 3"/>')
A(f'<line x1="{X(0.57):.1f}" y1="{Y(9.68):.1f}" x2="{X(0.27):.1f}" y2="{Y(9.98):.1f}" stroke="#3b6ea5" stroke-width="1" stroke-dasharray="4 3"/>')
for i in range(1, 4):
    yy = 5.45 + i * 0.1125
    A(f'<line x1="{X(0.12):.1f}" y1="{Y(yy):.1f}" x2="{X(0.80):.1f}" y2="{Y(yy):.1f}" stroke="#9fb6cf" stroke-width="0.8"/>')
# vaso sanitário
tank, (bx, by) = toilet()
A(f'<rect x="{X(tank[0]):.1f}" y="{Y(tank[1]):.1f}" width="{(tank[2]-tank[0])*S:.1f}" height="{(tank[3]-tank[1])*S:.1f}" fill="#fff" stroke="#3b6ea5" stroke-width="1.3"/>')
A(f'<ellipse cx="{X(bx):.1f}" cy="{Y(by):.1f}" rx="{0.24*S:.1f}" ry="{0.18*S:.1f}" fill="#fff" stroke="#3b6ea5" stroke-width="1.3"/>')
# cubas
A(f'<ellipse cx="{X(0.22):.1f}" cy="{Y(1.80):.1f}" rx="{0.14*S:.1f}" ry="{0.18*S:.1f}" fill="none" stroke="#3b6ea5" stroke-width="1"/>')
A(f'<rect x="{X(1.22):.1f}" y="{Y(10.15):.1f}" width="{0.40*S:.1f}" height="{0.30*S:.1f}" rx="4" fill="none" stroke="#3b6ea5" stroke-width="1"/>')
# porta-pano na parede norte da cozinha (junto ao interruptor)
A(f'<line x1="{X(1.20):.1f}" y1="{Y(9.27):.1f}" x2="{X(1.70):.1f}" y2="{Y(9.27):.1f}" stroke="#3b6ea5" stroke-width="2.5"/>')

# símbolos elétricos
def outlet_sym(x, y, wall, color="#c0392b", tv=False):
    off = {"L": (-0.07, 0), "O": (0.07, 0), "N": (0, 0.07), "S": (0, -0.07)}[wall]
    cx, cy = X(x + off[0]), Y(y + off[1])
    if tv:
        A(f'<rect x="{cx-6:.1f}" y="{cy-6:.1f}" width="12" height="12" fill="#fff" stroke="#8e44ad" stroke-width="1.5"/>'
          f'<text x="{cx:.1f}" y="{cy+3.5:.1f}" font-size="8" text-anchor="middle" fill="#8e44ad" font-weight="bold">TV</text>')
    else:
        A(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="5.5" fill="#fff" stroke="{color}" stroke-width="1.5"/>'
          f'<line x1="{cx-5.5:.1f}" y1="{cy:.1f}" x2="{cx+5.5:.1f}" y2="{cy:.1f}" stroke="{color}" stroke-width="1.5"/>')
for x, y, w in outlets: outlet_sym(x, y, w)
for x, y, w in tv_points: outlet_sym(x, y, w, tv=True)
for x, y in switches:
    A(f'<text x="{X(x)+3:.1f}" y="{Y(y)+ (12 if y in (5.90, 9.10, 2.40, 9.23) else 4):.1f}" font-size="11" font-weight="bold" fill="#d35400">S</text>')
for x, y, kind in lights:
    cx, cy = X(x), Y(y)
    if kind == "fan":
        A(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="22" fill="none" stroke="#e67e22" stroke-width="1" stroke-dasharray="3 3"/>')
    A(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="7" fill="#fff" stroke="#e67e22" stroke-width="1.5"/>'
      f'<line x1="{cx-5:.1f}" y1="{cy-5:.1f}" x2="{cx+5:.1f}" y2="{cy+5:.1f}" stroke="#e67e22" stroke-width="1.3"/>'
      f'<line x1="{cx+5:.1f}" y1="{cy-5:.1f}" x2="{cx-5:.1f}" y2="{cy+5:.1f}" stroke="#e67e22" stroke-width="1.3"/>')
for x, y, kind in water:
    cx, cy = X(x), Y(y)
    if kind == "ralo":
        A(f'<rect x="{cx-5:.1f}" y="{cy-5:.1f}" width="10" height="10" fill="none" stroke="#16a085" stroke-width="1.3"/><line x1="{cx-5:.1f}" y1="{cy:.1f}" x2="{cx+5:.1f}" y2="{cy:.1f}" stroke="#16a085"/>')
    elif kind == "torneira":
        A(f'<polygon points="{cx-5:.1f},{cy-6:.1f} {cx+7:.1f},{cy:.1f} {cx-5:.1f},{cy+6:.1f}" fill="#16a085"/>')
    elif kind == "prumada":
        A(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="4.5" fill="#16a085" stroke="#0e6655" stroke-width="1"/>')

# rótulos dos cômodos
def room_label(name, dims, x, y, sub=None):
    A(f'<text x="{X(x):.1f}" y="{Y(y):.1f}" font-size="15" font-weight="bold" text-anchor="middle" fill="#1d2733">{name}</text>')
    A(f'<text x="{X(x):.1f}" y="{Y(y)+16:.1f}" font-size="11.5" text-anchor="middle" fill="#5b6672">{dims}</text>')
    if sub:
        A(f'<text x="{X(x):.1f}" y="{Y(y)+30:.1f}" font-size="10.5" text-anchor="middle" fill="#8a94a0">{sub}</text>')
A(f'<text x="{X(0.87):.1f}" y="{Y(1.18):.1f}" font-size="10.5" font-weight="bold" text-anchor="middle" fill="#1d2733">BANHEIRO</text><text x="{X(0.87):.1f}" y="{Y(1.18)+13:.1f}" font-size="10" text-anchor="middle" fill="#5b6672">1,15 × 2,30</text>')
room_label("VARANDA / A.S.", "1,55 × 2,30", 2.10, 1.30, "cobogó + tela")
room_label("QUARTO", "2,85 × 3,50", 1.55, 3.30, "ventilador de teto")
room_label("SALA", "2,85 × 2,90", 1.30, 7.35)
A(f'<text x="{X(0.42):.1f}" y="{Y(9.43):.1f}" font-size="12" font-weight="bold" text-anchor="middle" fill="#1d2733">HALL</text><text x="{X(0.42):.1f}" y="{Y(9.43)+13:.1f}" font-size="10" text-anchor="middle" fill="#5b6672">0,85 × 1,30</text>')
room_label("COZINHA", "1,60 × 1,30", 2.08, 9.58)

# rótulos pequenos de itens
def tag(x, y, txt, anchor="start", color="#3b6ea5"):
    A(f'<text x="{X(x):.1f}" y="{Y(y):.1f}" font-size="10" text-anchor="{anchor}" fill="{color}">{txt}</text>')
tag(0.57, 0.40, "box (vidro de correr)", "middle")
tag(1.55, 0.62, "aquecedor a gás", "start")
tag(0.46, 5.38, "estante embutida", "middle")
tag(2.25, 6.56, "prateleiras", "middle")
tag(1.425, 10.11, "bancada + cuba", "middle")
tag(2.22, 10.08, "livre", "middle", "#5b6672")
tag(2.22, 10.25, "armário", "middle")
tag(2.22, 10.35, "aéreo ↑", "middle")

# portas: rótulos
tag(1.40, 6.08, "vão 1,03", "middle", "#ffffff")

# ---------- cotas ----------
def hdim(x0, x1, y, txt, off=0):
    A(f'<line x1="{X(x0):.1f}" y1="{Y(y):.1f}" x2="{X(x1):.1f}" y2="{Y(y):.1f}" stroke="#333" stroke-width="0.8" marker-start="url(#tick)" marker-end="url(#tick)"/>')
    A(f'<text x="{(X(x0)+X(x1))/2:.1f}" y="{Y(y)-4:.1f}" font-size="11" text-anchor="middle" fill="#333">{txt}</text>')
def vdim(y0, y1, x, txt):
    A(f'<line x1="{X(x):.1f}" y1="{Y(y0):.1f}" x2="{X(x):.1f}" y2="{Y(y1):.1f}" stroke="#333" stroke-width="0.8" marker-start="url(#tick)" marker-end="url(#tick)"/>')
    cx, cy = X(x) - 6, (Y(y0) + Y(y1)) / 2
    A(f'<text x="{cx:.1f}" y="{cy:.1f}" font-size="11" text-anchor="middle" fill="#333" transform="rotate(-90 {cx:.1f} {cy:.1f})">{txt}</text>')
hdim(0, 2.85, -0.45, "2,85")
hdim(0, 0.85, 10.53 + 0.75, "0,85")
hdim(0.95, 2.55, 10.53 + 0.75, "1,60")
hdim(2.65, 3.00, 10.53 + 0.75, "~0,35")
hdim(0.95, 1.90, 10.53 + 0.52, "bancada ≈0,95")
hdim(1.90, 2.55, 10.53 + 0.52, "≈0,65")
for y0, y1, t in [(0, 2.30, "2,30"), (2.40, 5.90, "3,50"), (6.23, 9.13, "2,90"), (9.23, 10.53, "1,30")]:
    vdim(y0, y1, -0.45, t)
vdim(-EXT, 10.53 + EXT, -0.85, "total externo ≈ 10,83")
hdim(0, 0.88, 6.75 - 0.1 + 0.0, "", 0) if False else None

# notas de confiança à direita
NX = X(2.85) + 70
yy = Y(2.6)
def head(t):
    global yy
    A(f'<text x="{NX:.1f}" y="{yy:.1f}" font-size="13" font-weight="bold" fill="#1d2733">{t}</text>'); yy += 21
def line(t, col="#5b6672", sym=None):
    global yy
    tx = NX
    if sym:
        cx, cy = NX + 7, yy - 4
        if sym == "tomada":
            A(f'<circle cx="{cx}" cy="{cy}" r="5.5" fill="#fff" stroke="#c0392b" stroke-width="1.5"/><line x1="{cx-5.5}" y1="{cy}" x2="{cx+5.5}" y2="{cy}" stroke="#c0392b" stroke-width="1.5"/>')
        elif sym == "tv":
            A(f'<rect x="{cx-6}" y="{cy-6}" width="12" height="12" fill="#fff" stroke="#8e44ad" stroke-width="1.5"/><text x="{cx}" y="{cy+3.5}" font-size="8" text-anchor="middle" fill="#8e44ad" font-weight="bold">TV</text>')
        elif sym == "S":
            A(f'<text x="{cx-4}" y="{cy+4}" font-size="11" font-weight="bold" fill="#d35400">S</text>')
        elif sym == "luz":
            A(f'<circle cx="{cx}" cy="{cy}" r="7" fill="#fff" stroke="#e67e22" stroke-width="1.5"/><line x1="{cx-5}" y1="{cy-5}" x2="{cx+5}" y2="{cy+5}" stroke="#e67e22" stroke-width="1.3"/><line x1="{cx+5}" y1="{cy-5}" x2="{cx-5}" y2="{cy+5}" stroke="#e67e22" stroke-width="1.3"/>')
        elif sym == "torneira":
            A(f'<polygon points="{cx-5},{cy-6} {cx+7},{cy} {cx-5},{cy+6}" fill="#16a085"/>')
        elif sym == "prumada":
            A(f'<circle cx="{cx}" cy="{cy}" r="4.5" fill="#16a085" stroke="#0e6655" stroke-width="1"/>')
        elif sym == "ralo":
            A(f'<rect x="{cx-5}" y="{cy-5}" width="10" height="10" fill="none" stroke="#16a085" stroke-width="1.3"/><line x1="{cx-5}" y1="{cy}" x2="{cx+5}" y2="{cy}" stroke="#16a085"/>')
        elif sym == "marc":
            A(f'<rect x="{cx-7}" y="{cy-5}" width="14" height="10" fill="#fff" stroke="#3b6ea5" stroke-width="1.3"/>')
        elif sym == "tracejado":
            A(f'<rect x="{cx-7}" y="{cy-5}" width="14" height="10" fill="none" stroke="#3b6ea5" stroke-width="1.3" stroke-dasharray="3 2"/>')
        elif sym == "janela":
            A(f'<rect x="{cx-8}" y="{cy-3}" width="16" height="6" fill="#fff" stroke="#1d2733"/><line x1="{cx-8}" y1="{cy}" x2="{cx+8}" y2="{cy}" stroke="#1d2733"/>')
        elif sym == "hachura":
            A(f'<rect x="{cx-8}" y="{cy-4}" width="16" height="8" fill="url(#hatch)" stroke="#2f3a45"/>')
        tx = NX + 22
    A(f'<text x="{tx:.1f}" y="{yy:.1f}" font-size="11.5" fill="{col}">{t}</text>'); yy += 19
head("Confiança das medidas")
line("Alta: largura 2,85 · quarto 3,50 · vão 1,03", "#1e8449")
line("Média: sala 2,90 · cozinha 1,60 × 1,30", "#b9770e")
line("Baixa: banheiro, varanda e vão técnico (±0,30)", "#c0392b")
yy += 12
head("Legenda")
line("tomada (rodapé)", sym="tomada")
line("ponto de antena/cabo", sym="tv")
line("interruptor", sym="S")
line("ponto de luz no teto", sym="luz")
line("torneira", sym="torneira")
line("ralo", sym="ralo")
line("tubulação vertical (prumada)", sym="prumada")
line("marcenaria / louças", sym="marc")
line("acima da cabeça (aéreo, alçapão)", sym="tracejado")
line("janela", sym="janela")
line("parapeito de cobogó", sym="hachura")
yy += 12
head("Pontos a confirmar")
for t in ["tamanho e extensão do vão técnico", "posição exata de tomadas e interruptores", "espessura real das paredes", "pé-direito (estimado em 2,60 m)", "portas com 2,06 m + bandeira de vidro"]:
    line("• " + t)
# norte/fachada
A(f'<text x="{X(1.425):.1f}" y="{Y(-0.72):.1f}" font-size="11" text-anchor="middle" fill="#5b6672">FACHADA (árvores / rua)</text>')
A(f'<text x="{X(0.42):.1f}" y="{Y(10.53)+38:.1f}" font-size="11" text-anchor="middle" fill="#5b6672">ENTRADA (corredor do prédio)</text>')
# escala
sx0 = OX; sy = HEIGHT - 40
A(f'<line x1="{sx0}" y1="{sy}" x2="{sx0+S}" y2="{sy}" stroke="#1d2733" stroke-width="3"/><text x="{sx0+S+8}" y="{sy+4}" font-size="11" fill="#1d2733">1 m</text>')
A('</svg>')
open(os.path.join(OUT_DIR, "planta_apartamento.svg"), "w").write("\n".join(out))

# ---------- DXF (unidades em metros; y invertido p/ ficar norte para cima) ----------
doc = ezdxf.new("R2010", setup=True)
doc.units = ezdxf.units.M
msp = doc.modelspace()
for name, col in [("PAREDES", 7), ("PORTAS", 3), ("JANELAS", 5), ("MOBILIARIO", 4), ("ELETRICA", 1), ("HIDRAULICA", 6), ("TEXTO", 2), ("COMODOS", 8)]:
    doc.layers.add(name, color=col)
def fy(y): return -y
polys = [walls] if walls.geom_type == "Polygon" else list(walls.geoms)
for p in polys:
    msp.add_lwpolyline([(a, fy(b)) for a, b in p.exterior.coords], close=True, dxfattribs={"layer": "PAREDES"})
    for r in p.interiors:
        msp.add_lwpolyline([(a, fy(b)) for a, b in r.coords], close=True, dxfattribs={"layer": "PAREDES"})
msp.add_lwpolyline([(px0, fy(py0)), (px1, fy(py0)), (px1, fy(py1)), (px0, fy(py1))], close=True, dxfattribs={"layer": "PAREDES"})
for name, (x0, y0, x1, y1) in rooms.items():
    msp.add_lwpolyline([(x0, fy(y0)), (x1, fy(y0)), (x1, fy(y1)), (x0, fy(y1))], close=True, dxfattribs={"layer": "COMODOS"})
    msp.add_text(name.upper(), height=0.12, dxfattribs={"layer": "TEXTO"}).set_placement(((x0 + x1) / 2, fy((y0 + y1) / 2)), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
for x0, y0, x1, y1, lab in windows:
    msp.add_lwpolyline([(x0, fy(y0)), (x1, fy(y0)), (x1, fy(y1)), (x0, fy(y1))], close=True, dxfattribs={"layer": "JANELAS"})
for hx, hy, L, a0, a1 in doors:
    r1 = math.radians(a1)
    msp.add_line((hx, fy(hy)), (hx + L * math.cos(r1), fy(hy + L * math.sin(r1))), dxfattribs={"layer": "PORTAS"})
    s, e = -a1, -a0
    if (a1 - a0) % 360 >= 180: s, e = -a0, -a1
    msp.add_arc((hx, fy(hy)), L, s % 360, e % 360, dxfattribs={"layer": "PORTAS"})
for x0, y0, x1, y1, lab, st in fixtures:
    msp.add_lwpolyline([(x0, fy(y0)), (x1, fy(y0)), (x1, fy(y1)), (x0, fy(y1))], close=True, dxfattribs={"layer": "MOBILIARIO", "linetype": "DASHED" if st == "dashed" else "CONTINUOUS"})
    if lab:
        msp.add_text(lab, height=0.06, dxfattribs={"layer": "TEXTO"}).set_placement(((x0 + x1) / 2, fy((y0 + y1) / 2)), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
msp.add_lwpolyline([(tank[0], fy(tank[1])), (tank[2], fy(tank[1])), (tank[2], fy(tank[3])), (tank[0], fy(tank[3]))], close=True, dxfattribs={"layer": "MOBILIARIO"})
msp.add_ellipse((bx, fy(by)), major_axis=(0.24, 0), ratio=0.75, dxfattribs={"layer": "MOBILIARIO"})
for x, y, w in outlets:
    msp.add_circle((x, fy(y)), 0.05, dxfattribs={"layer": "ELETRICA"})
for x, y, w in tv_points:
    msp.add_text("TV", height=0.07, dxfattribs={"layer": "ELETRICA"}).set_placement((x - 0.1, fy(y)))
for x, y in switches:
    msp.add_text("S", height=0.08, dxfattribs={"layer": "ELETRICA"}).set_placement((x + 0.03, fy(y)))
for x, y, k in lights:
    msp.add_circle((x, fy(y)), 0.07, dxfattribs={"layer": "ELETRICA"})
    if k == "fan": msp.add_circle((x, fy(y)), 0.55, dxfattribs={"layer": "ELETRICA", "linetype": "DASHED"})
for x, y, k in water:
    msp.add_circle((x, fy(y)), 0.04, dxfattribs={"layer": "HIDRAULICA"})
msp.add_lwpolyline([(2.65, fy(9.23)), (3.00, fy(9.23)), (3.00, fy(10.53)), (2.65, fy(10.53))], close=True, dxfattribs={"layer": "COMODOS", "linetype": "DASHED"})
msp.add_text("VAO TECNICO", height=0.06, dxfattribs={"layer": "TEXTO"}).set_placement((2.70, fy(9.90)))
msp.add_lwpolyline([(2.68, fy(9.11)), (2.82, fy(9.11)), (2.82, fy(9.25)), (2.68, fy(9.25))], close=True, dxfattribs={"layer": "ELETRICA"})
msp.add_text("furo AC", height=0.05, dxfattribs={"layer": "TEXTO"}).set_placement((2.40, fy(9.05)))
doc.saveas(os.path.join(OUT_DIR, "planta_apartamento.dxf"))
try:
    import cairosvg
    cairosvg.svg2png(url=os.path.join(OUT_DIR, "planta_apartamento.svg"), write_to=os.path.join(OUT_DIR, "planta_apartamento.png"), scale=1.5)
except ImportError:
    print("cairosvg não instalado: PNG não gerado")
print("planta gerada em", os.path.abspath(OUT_DIR))
