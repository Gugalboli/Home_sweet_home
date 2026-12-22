"""Gera a planta baixa (SVG, PNG e DXF) a partir da geometria definida neste arquivo.

Uso:  python scripts/gerar_planta.py [pasta_saida]   (padrão: blueprints/atual)
Gera a planta técnica, a folha de acabamentos e planta_materiais.json (cores/materiais p/ o Blender).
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
# Linhas-mestras: toda a geometria abaixo é escrita a partir delas, para que uma medida nova
# (docs/medidas.md) mude um número só e o resto acompanhe.
EXT = 0.15  # parede externa
R = lambda v: round(v, 4)
# v12 (22/12/2026): medidas de trena (banheiro, 20/12) e do app Medida (fotos IMG_6392–6414).
# v12.1: o Gustavo corrigiu (foto IMG_6402): as paredes laterais são contínuas. A da direita da varanda
# segue a da sala, e a sala segue o quarto. O apartamento é quase um retângulo de 3,15 de largura.
# x = 0 é a face interna da parede oeste.
# --- faixa da fachada: banheiro (oeste) + varanda (leste)
BAN_X0 = 0.00            # parede oeste do banheiro (contínua com a do quarto)
# v12.3: o Gustavo achou o banheiro apertado e pediu para desconsiderar as medidas de trena dele (22/12).
# Meio-termo entre a v11 (1,15 × 2,30, porta 0,65 × 2,06) e as fotos (foto 07: box na largura toda, pia + vaso à esquerda).
BAN_X1 = R(BAN_X0 + 1.40)  # largura do banheiro 1,40 (estimada; a varanda fica com 1,65, mais perto do 1,41 do app)
VAR_X0 = R(BAN_X1 + 0.10)  # parede banheiro|varanda
# a parede da direita da varanda é a mesma da sala (Gustavo): a varanda vai até W.
# Cede o 1,41 do app (foto 6404), que deve ter sido medido até o aquecedor ou o vaso de planta.
FAIXA_Y1 = 2.12          # face sul da varanda e do banheiro (profundidade da varanda 2,12, app)
BAN_Y0 = 0.00            # banheiro vai até a fachada, como na v11: comprimento 2,12 (estimado)
PAR_NORTE = 0.10         # parede banheiro/varanda | quarto
# --- quarto
# largura do quarto = a da sala (paredes contínuas; Gustavo, foto IMG_6402)
QUARTO_Y0 = R(FAIXA_Y1 + PAR_NORTE)
QUARTO_C = 3.54          # parede oeste do quarto (app)
QUARTO_Y1 = R(QUARTO_Y0 + QUARTO_C)
PAR_QS = 0.25            # parede quarto | sala (app, no vão)
# --- sala, hall e cozinha
W = 3.15                 # largura do apartamento (sala, app; o Gustavo confirmou)
Q_X1 = W
VAR_X1 = W
SALA_Y0 = R(QUARTO_Y1 + PAR_QS)
SALA_C = 2.62            # da divisória com o quarto até a divisória com a cozinha (app; o Gustavo confirmou)
SALA_Y1 = R(SALA_Y0 + SALA_C)
PAR_SUL = 0.10           # parede sala | hall e cozinha
HALL_Y0 = R(SALA_Y1 + PAR_SUL)
HALL_C = 1.33            # profundidade da cozinha (app)
FUNDO = R(HALL_Y0 + HALL_C)  # face interna da parede da entrada
HALL_X1 = 0.85           # largura do hall
COZ_X0 = R(HALL_X1 + 0.10)
COZ_X1 = R(COZ_X0 + 2.10)  # largura da cozinha 2,10 (app)
SHAFT_X0 = R(COZ_X1 + 0.10)  # vão técnico do prédio, do outro lado da janela da cozinha
SHAFT_X1 = R(SHAFT_X0 + 0.35)

def m(v):
    """Formata metros com vírgula: 2.85 -> '2,85'."""
    return f"{v:.2f}".replace(".", ",")

rooms = {
    "banheiro": (BAN_X0, BAN_Y0, BAN_X1, FAIXA_Y1),
    "varanda":  (VAR_X0, 0.00, VAR_X1, FAIXA_Y1),
    "quarto":   (0.00, QUARTO_Y0, Q_X1, QUARTO_Y1),
    "sala":     (0.00, SALA_Y0, W, SALA_Y1),
    "hall":     (0.00, HALL_Y0, HALL_X1, FUNDO),
    "cozinha":  (COZ_X0, HALL_Y0, COZ_X1, FUNDO),
}
outer_ret = box(-EXT, -EXT, W + EXT, FUNDO + EXT)
# trecho mais grosso da parede oeste, onde a estante do quarto fica embutida (estimado)
outer = outer_ret.union(box(-0.55, R(QUARTO_Y1 - 0.88), 0.0, R(QUARTO_Y1 + 0.04)))
# estante do quarto: embutida num NICHO da parede oeste, frente alinhada à parede e virada para o
# centro do quarto (foto 04; vídeo 0:43–0:48).
NICHO_ESTANTE = (-0.40, R(QUARTO_Y1 - 0.78), 0.00, R(QUARTO_Y1 - 0.06))

# vãos que cortam parede (x0,y0,x1,y1)
VAO_SQ = (0.75, 2.00)  # vão aberto entre sala e quarto: 0,72–0,77 da parede oeste, 1,25 de largura (app)
# porta do banheiro 0,61, a 0,52 da parede oeste (trena; o Gustavo confirmou, 22/12: pia à esquerda, dobradiça à direita)
PORTA_BAN = (R(BAN_X0 + 0.52), R(BAN_X0 + 1.22))  # vão 0,70 (estimado; v11 0,65)
# porta da varanda: 1,50 (app), com 0,26 de parede depois da porta do banheiro (app 6398), como na v12
PORTA_VAR = (R(PORTA_BAN[1] + 0.28), R(PORTA_BAN[1] + 0.28 + 1.50))  # 0,28: começa na face da parede da varanda
cuts = {
    "porta_entrada": (0.05, FUNDO - 0.03, 0.80, FUNDO + 0.17),
    "porta_cozinha": (HALL_X1 - 0.02, HALL_Y0 + 0.05, COZ_X0 + 0.02, HALL_Y0 + 0.75),
    "vao_hall_sala": (0.05, SALA_Y1 - 0.03, HALL_X1, HALL_Y0 + 0.03),
    "vao_sala_quarto": (VAO_SQ[0], QUARTO_Y1 - 0.03, VAO_SQ[1], SALA_Y0 + 0.03),
    "porta_banheiro": (PORTA_BAN[0], FAIXA_Y1 - 0.03, PORTA_BAN[1], QUARTO_Y0 + 0.03),
    "porta_varanda": (PORTA_VAR[0], FAIXA_Y1 - 0.03, PORTA_VAR[1], QUARTO_Y0 + 0.03),
    "varanda_parapeito": (VAR_X0, -0.20, VAR_X1, 0.01),
    "shaft": (SHAFT_X0, HALL_Y0, SHAFT_X1 + 0.20, FUNDO),
}
walls = outer.difference(unary_union([box(*r) for r in rooms.values()] + [box(*c) for c in cuts.values()] + [box(*NICHO_ESTANTE)]))

# parapeito (cobogó) da varanda, mais baixo
parapet = (VAR_X0, -0.12, VAR_X1, 0.0)

# janelas (na parede): (x0,y0,x1,y1, rotulo)
JAN_COZ = (R(HALL_Y0 + 0.22), R(HALL_Y0 + 0.82))
windows = [
    (R(BAN_X0 + 0.15), -EXT, R(BAN_X0 + 1.00), BAN_Y0, "janela basculante alta"),
    (COZ_X1, JAN_COZ[0], SHAFT_X0, JAN_COZ[1], "janela basculante alta (dá p/ o vão técnico)"),
]

# portas: (hinge_x, hinge_y, leaf_len, ang_closed_deg, ang_open_deg[, n_folhas])
# ângulos em coords de tela (y para baixo). n_folhas = 2: porta sanfonada (2 folhas unidas por dobradiça)
FOLHA_VAR = R((PORTA_VAR[1] - PORTA_VAR[0]) / 2)
doors = [
    (0.05, FUNDO, 0.75, 0, 270),     # entrada: dobradiça OESTE (vídeo 0:01–0:03), abre para dentro do hall, folha encosta na parede oeste
    (COZ_X0, HALL_Y0 + 0.05, 0.70, 90, 0),       # cozinha: dobradiça norte, abre para dentro da cozinha (folha encosta na parede norte)
    (PORTA_BAN[1], FAIXA_Y1, R(PORTA_BAN[1] - PORTA_BAN[0]), 180, 270),    # banheiro: dobradiça leste (Gustavo, 20/12), abre para dentro do banheiro
    (PORTA_VAR[0], FAIXA_Y1, FOLHA_VAR, 0, 270, 2),  # varanda lado esquerdo: 2 folhas estreitas dobráveis (v10; fotos de 15/12 e Gustavo)
    (PORTA_VAR[1], FAIXA_Y1, FOLHA_VAR, 180, 270),   # varanda folha direita
]

# ---------- mobiliário fixo / louças (retângulos) ----------
BOX_Y1 = R(BAN_Y0 + 0.67)  # vidro do box: box com 0,67 de fundo (app)
# bancada do banheiro encostada na parede da porta, no canto oeste (à esquerda de quem entra; foto 07):
# ocupa os 0,52 entre a parede e a porta (trena: 0,48 × 0,63, altura 0,88)
PIA = (BAN_X0, R(FAIXA_Y1 - 0.63), R(BAN_X0 + 0.48), FAIXA_Y1)
PRATELEIRAS = (R(W - 0.85), SALA_Y0, R(W - 0.35), R(SALA_Y0 + 0.20))
BANCADA_COZ = (COZ_X0, R(HALL_Y0 + 0.75), 1.90, FUNDO)
CUBA_COZ = (1.22, R(FUNDO - 0.38))  # canto NO da cuba inox (0,40 × 0,30)
FURO_AC_XY = (R(W - 0.17), R(SALA_Y1 - 0.02))  # canto NO do furo do ar-condicionado (0,14 × 0,14)
fixtures = [
    # (x0,y0,x1,y1, rotulo, estilo)  estilo: solid | dashed (acima da cabeça)
    (BAN_X0, BAN_Y0, BAN_X1, BOX_Y1, "box", "solid"),
    (*PIA, "pia", "solid"),
    (*NICHO_ESTANTE, "estante embutida", "solid"),
    (*PRATELEIRAS, "prateleiras", "solid"),
    # cozinha (v6, vídeo 0:04–0:18 + foto 09): bancada colada na parede OESTE (da porta),
    # apoiada num pé na ponta leste; chão livre até a parede da janela (leste)
    (*BANCADA_COZ, "bancada granito", "solid"),
    (COZ_X0, R(FUNDO - 0.35), COZ_X1, FUNDO, "armario aereo", "dashed"),  # armário aéreo: parede sul inteira, de oeste a leste
    (1.50, R(FUNDO - 0.12), 1.85, FUNDO, "", "dashed"),  # prateleirinha acima da ponta da bancada
    (0.27, R(HALL_Y0 + 0.45), 0.57, R(HALL_Y0 + 0.75), "", "dashed"),    # alçapão
    (VAR_X0, 0.45, R(VAR_X0 + 0.20), 0.85, "", "solid"),     # aquecedor a gás
]

def toilet():
    # vaso encostado na parede oeste, de frente para leste, entre o box e a bancada (fotos 07 e IMG_6406)
    yc = R((BOX_Y1 + PIA[1]) / 2)
    tank = (BAN_X0, R(yc - 0.20), R(BAN_X0 + 0.18), R(yc + 0.20))
    bowl_c = (R(BAN_X0 + 0.40), yc)
    return tank, bowl_c

# ---------- elétrica / pontos ----------
outlets = [  # (x,y, parede: N S L O)
    (Q_X1, R(QUARTO_Y0 + 0.90), "L"), (Q_X1, R(QUARTO_Y0 + 2.50), "L"), (0.00, R(QUARTO_Y0 + 1.80), "O"),
    (0.40, SALA_Y0, "N"), (W, R(SALA_Y0 + 1.27), "L"), (0.00, R(SALA_Y0 + 1.47), "O"),
    (1.55, FUNDO, "S"), (2.25, FUNDO, "S"),
]
tv_points = [(W, R(SALA_Y0 + 1.77), "L")]
# v12.4: alturas e modelo de cada peça, para o 3D (fotos de 19/12 e vídeo; ver docs/medidas.md, "Elétrica").
# As tomadas baixas são caixas de sobrepor em cima do rodapé (IMG_6401, IMG_6402 e foto do drone do quarto);
# a da cozinha perto da janela fica a 1,10, também de sobrepor, com o eletroduto subindo até o aéreo (foto 09).
# A outra tomada da cozinha (sobre a ponta da bancada, atrás da prateleirinha) fica embutida (dedução).
def tomada_3d(x, y):
    if y < HALL_Y0: return dict(z=0.105, tipo="sobrepor")
    return dict(z=1.10, tipo="sobrepor", eletroduto=1.56) if x > 2.0 else dict(z=1.10, tipo="embutida")
# interruptores: (x, y, parede do cômodo: N S L O, teclas, placa). Placa 4×2 vertical, centro a 1,20 (estimado).
# v12.4: o do quarto fica ao lado da estante, com placa bege/madeira (vídeo 0:44); o da varanda, na parede oeste,
# logo depois das folhas dobráveis abertas (foto da varanda olhando para o quarto, 2 teclas). O que ficava entre as portas do banheiro e da
# varanda saiu: as fotos mostram as duas guarnições quase encostadas, sem placa entre elas.
# Os do vão e do hall foram afastados para não cair na guarnição nem no vão.
switches = [(0.35, QUARTO_Y1, "S", 1, "bege"), (R(HALL_X1 + 0.07), SALA_Y1, "S", 1, "branca"), (R(COZ_X0 + 0.10), HALL_Y0, "N", 1, "branca"),
            (VAR_X0, R(FAIXA_Y1 - 0.47), "O", 2, "branca"), (W, R(SALA_Y0 + 0.17), "L", 1, "branca")]
lights = [(R(Q_X1 / 2), R(QUARTO_Y0 + 1.77), "fan"), (R(W / 2), R(SALA_Y0 + 1.31), "luz"), (R((COZ_X0 + COZ_X1) / 2), R(HALL_Y0 + 0.47), "luz"),
          (R(BAN_X1 - 0.30), R(BOX_Y1 + 0.52), "luz"), (R(HALL_X1 / 2 - 0.005), R(HALL_Y0 + 1.02), "luz")]
water = [(R(VAR_X0 + 0.08), 1.00, "torneira"), (R(BAN_X0 + 0.57), R(BAN_Y0 + 0.55), "ralo"), (R(BAN_X0 + 0.95), R(BOX_Y1 + 0.70), "ralo"),
         (1.32, R(FUNDO - 0.04), "torneira"), (R(COZ_X1 - 0.05), R(FUNDO - 0.05), "prumada")]  # torneira de parede da cozinha; tubo vertical na quina SE

# ---------- SVG ----------
S = 115  # px por metro
OX, OY = 170, 175
def X(x): return OX + x * S
def Y(y): return OY + y * S

WIDTH, HEIGHT = 1000, int(Y(FUNDO + EXT) + 150)
out = []
A = out.append
A(f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}" font-family="Helvetica, Arial, sans-serif">')
A('<rect width="100%" height="100%" fill="#ffffff"/>')
A('<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#9aa3ad" stroke-width="1.2"/></pattern>'
  '<marker id="tick" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto"><line x1="2" y1="8" x2="8" y2="2" stroke="#333" stroke-width="1.4"/></marker></defs>')
A(f'<text x="{OX}" y="40" font-size="20" font-weight="bold" fill="#1d2733">Planta baixa — apartamento quarto e sala (Jardim Botânico)</text>')
A(f'<text x="{OX}" y="62" font-size="12" fill="#5b6672">Escala gráfica no rodapé · medidas internas em metros · pé-direito 2,57 m (banheiro 2,40) · v12.4 (22/12/2026)</text>')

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
A(f'<rect x="{X(SHAFT_X0):.1f}" y="{Y(HALL_Y0):.1f}" width="{(SHAFT_X1-SHAFT_X0)*S:.1f}" height="{HALL_C*S:.1f}" fill="url(#hatch)" opacity="0.6"/>')
A(f'<text x="{X((SHAFT_X0+SHAFT_X1)/2):.1f}" y="{Y(HALL_Y0+0.72):.1f}" font-size="9.5" text-anchor="middle" fill="#5b6672" transform="rotate(-90 {X((SHAFT_X0+SHAFT_X1)/2):.1f} {Y(HALL_Y0+0.72):.1f})">vão técnico (condensadora)</text>')
A(f'<rect x="{X(FURO_AC_XY[0]):.1f}" y="{Y(FURO_AC_XY[1]):.1f}" width="{0.14*S:.1f}" height="{0.14*S:.1f}" fill="#ffffff" stroke="#e67e22" stroke-width="1.5" stroke-dasharray="3 2"/>')
A(f'<text x="{X(FURO_AC_XY[0]+0.07):.1f}" y="{Y(FURO_AC_XY[1]-0.13):.1f}" font-size="10" text-anchor="end" fill="#e67e22">furo do ar-condicionado</text>')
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
def sanfona(hx, hy, L, a0, a1):
    """Porta de 2 folhas dobráveis meio aberta (zigue-zague a 45°): dobradiça -> junta -> ponta na linha da parede."""
    l, c = L / 2, math.sqrt(0.5); r0, r1 = math.radians(a0), math.radians(a1)
    d0, d1 = (math.cos(r0), math.sin(r0)), (math.cos(r1), math.sin(r1))
    return [(hx, hy), (hx + l * c * (d0[0] + d1[0]), hy + l * c * (d0[1] + d1[1])), (hx + 2 * l * c * d0[0], hy + 2 * l * c * d0[1])]
for d_ in doors:
    hx, hy, L, a0, a1 = d_[:5]
    r0, r1 = math.radians(a0), math.radians(a1)
    ex, ey = hx + L * math.cos(r1), hy + L * math.sin(r1)
    if len(d_) > 5:  # sanfonada: zigue-zague de 2 folhas
        pts = " ".join(f"{X(a):.1f},{Y(b):.1f}" for a, b in sanfona(hx, hy, L, a0, a1))
        A(f'<polyline points="{pts}" fill="none" stroke="#1d2733" stroke-width="2"/>')
        continue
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
A(f'<line x1="{X(BAN_X0+0.05):.1f}" y1="{Y(BOX_Y1):.1f}" x2="{X(BAN_X1-0.05):.1f}" y2="{Y(BOX_Y1):.1f}" stroke="#3b6ea5" stroke-width="3"/>')
A(f'<line x1="{X(0.27):.1f}" y1="{Y(HALL_Y0+0.45):.1f}" x2="{X(0.57):.1f}" y2="{Y(HALL_Y0+0.75):.1f}" stroke="#3b6ea5" stroke-width="1" stroke-dasharray="4 3"/>')
A(f'<line x1="{X(0.57):.1f}" y1="{Y(HALL_Y0+0.45):.1f}" x2="{X(0.27):.1f}" y2="{Y(HALL_Y0+0.75):.1f}" stroke="#3b6ea5" stroke-width="1" stroke-dasharray="4 3"/>')
for i in range(1, 4):  # prateleiras (vista de cima), frente para o leste
    xx = NICHO_ESTANTE[0] + i * 0.10
    A(f'<line x1="{X(xx):.1f}" y1="{Y(NICHO_ESTANTE[1] + 0.02):.1f}" x2="{X(xx):.1f}" y2="{Y(NICHO_ESTANTE[3] - 0.02):.1f}" stroke="#9fb6cf" stroke-width="0.8"/>')
# vaso sanitário
tank, (bx, by) = toilet()
A(f'<rect x="{X(tank[0]):.1f}" y="{Y(tank[1]):.1f}" width="{(tank[2]-tank[0])*S:.1f}" height="{(tank[3]-tank[1])*S:.1f}" fill="#fff" stroke="#3b6ea5" stroke-width="1.3"/>')
A(f'<ellipse cx="{X(bx):.1f}" cy="{Y(by):.1f}" rx="{0.24*S:.1f}" ry="{0.18*S:.1f}" fill="#fff" stroke="#3b6ea5" stroke-width="1.3"/>')
# cubas
A(f'<ellipse cx="{X((PIA[0]+PIA[2])/2):.1f}" cy="{Y((PIA[1]+PIA[3])/2):.1f}" rx="{0.14*S:.1f}" ry="{0.18*S:.1f}" fill="none" stroke="#3b6ea5" stroke-width="1"/>')
A(f'<rect x="{X(CUBA_COZ[0]):.1f}" y="{Y(CUBA_COZ[1]):.1f}" width="{0.40*S:.1f}" height="{0.30*S:.1f}" rx="4" fill="none" stroke="#3b6ea5" stroke-width="1"/>')
# porta-pano na parede norte da cozinha (junto ao interruptor)
A(f'<line x1="{X(1.20):.1f}" y1="{Y(HALL_Y0+0.04):.1f}" x2="{X(1.70):.1f}" y2="{Y(HALL_Y0+0.04):.1f}" stroke="#3b6ea5" stroke-width="2.5"/>')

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
for x, y, *_ in switches:
    A(f'<text x="{X(x)+3:.1f}" y="{Y(y)+ (12 if y in (QUARTO_Y1, SALA_Y1, QUARTO_Y0, HALL_Y0) else 4):.1f}" font-size="11" font-weight="bold" fill="#d35400">S</text>')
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
A(f'<text x="{X(BAN_X1-0.36):.1f}" y="{Y(BOX_Y1+0.30):.1f}" font-size="10.5" font-weight="bold" text-anchor="middle" fill="#1d2733">BANHEIRO</text><text x="{X(BAN_X1-0.36):.1f}" y="{Y(BOX_Y1+0.30)+13:.1f}" font-size="10" text-anchor="middle" fill="#5b6672">{m(BAN_X1-BAN_X0)} × {m(FAIXA_Y1-BAN_Y0)}</text>')
room_label("VARANDA / A.S.", f"{m(VAR_X1-VAR_X0)} × {m(FAIXA_Y1)}", (VAR_X0+VAR_X1)/2 + 0.025, 1.00, "cobogó")
room_label("QUARTO", f"{m(Q_X1)} × {m(QUARTO_C)}", Q_X1/2 + 0.125, QUARTO_Y0 + 0.90, "ventilador de teto")
room_label("SALA", f"{m(W)} × {m(SALA_C)}", W/2 - 0.125, SALA_Y0 + 1.12)
A(f'<text x="{X(0.42):.1f}" y="{Y(HALL_Y0+0.20):.1f}" font-size="12" font-weight="bold" text-anchor="middle" fill="#1d2733">HALL</text><text x="{X(0.42):.1f}" y="{Y(HALL_Y0+0.20)+13:.1f}" font-size="10" text-anchor="middle" fill="#5b6672">{m(HALL_X1)} × {m(HALL_C)}</text>')
room_label("COZINHA", f"{m(COZ_X1-COZ_X0)} × {m(HALL_C)}", (BANCADA_COZ[2]+COZ_X1)/2, HALL_Y0 + 0.35)

# rótulos pequenos de itens
def tag(x, y, txt, anchor="start", color="#3b6ea5"):
    A(f'<text x="{X(x):.1f}" y="{Y(y):.1f}" font-size="10" text-anchor="{anchor}" fill="{color}">{txt}</text>')
tag((BAN_X0+BAN_X1)/2, BAN_Y0 + 0.30, "box (vidro de correr)", "middle")
tag(VAR_X0 + 0.25, 0.62, "aquecedor a gás", "start")
tag(0.10, QUARTO_Y1 - 0.40, "← estante embutida", "start")
tag((PRATELEIRAS[0]+PRATELEIRAS[2])/2, SALA_Y0 + 0.33, "prateleiras", "middle")
tag(1.425, FUNDO - 0.42, "bancada + cuba", "middle")
tag((BANCADA_COZ[2]+COZ_X1)/2, FUNDO - 0.45, "livre", "middle", "#5b6672")
tag((BANCADA_COZ[2]+COZ_X1)/2, FUNDO - 0.28, "armário", "middle")
tag((BANCADA_COZ[2]+COZ_X1)/2, FUNDO - 0.18, "aéreo ↑", "middle")

# portas: rótulos
tag((VAO_SQ[0]+VAO_SQ[1])/2 - 0.005, QUARTO_Y1 + 0.18, f"vão {m(VAO_SQ[1]-VAO_SQ[0])}", "middle", "#ffffff")

# ---------- cotas ----------
def hdim(x0, x1, y, txt, off=0):
    A(f'<line x1="{X(x0):.1f}" y1="{Y(y):.1f}" x2="{X(x1):.1f}" y2="{Y(y):.1f}" stroke="#333" stroke-width="0.8" marker-start="url(#tick)" marker-end="url(#tick)"/>')
    A(f'<text x="{(X(x0)+X(x1))/2:.1f}" y="{Y(y)-4:.1f}" font-size="11" text-anchor="middle" fill="#333">{txt}</text>')
def vdim(y0, y1, x, txt):
    A(f'<line x1="{X(x):.1f}" y1="{Y(y0):.1f}" x2="{X(x):.1f}" y2="{Y(y1):.1f}" stroke="#333" stroke-width="0.8" marker-start="url(#tick)" marker-end="url(#tick)"/>')
    cx, cy = X(x) - 6, (Y(y0) + Y(y1)) / 2
    A(f'<text x="{cx:.1f}" y="{cy:.1f}" font-size="11" text-anchor="middle" fill="#333" transform="rotate(-90 {cx:.1f} {cy:.1f})">{txt}</text>')
hdim(BAN_X0, BAN_X1, -0.45, m(BAN_X1 - BAN_X0))
hdim(VAR_X0, VAR_X1, -0.45, m(VAR_X1 - VAR_X0))
hdim(0, Q_X1, QUARTO_Y0 + 0.45, "quarto " + m(Q_X1))
hdim(0, W, SALA_Y0 + 0.60, "sala " + m(W))
hdim(0, VAO_SQ[0], QUARTO_Y1 - 0.12, m(VAO_SQ[0]))
hdim(PORTA_BAN[0], PORTA_BAN[1], QUARTO_Y0 + 0.22, m(PORTA_BAN[1] - PORTA_BAN[0]))
hdim(PORTA_VAR[0], PORTA_VAR[1], QUARTO_Y0 + 0.22, m(PORTA_VAR[1] - PORTA_VAR[0]))
hdim(BAN_X0, PORTA_BAN[0], QUARTO_Y0 + 0.22, m(PORTA_BAN[0] - BAN_X0))
hdim(PORTA_BAN[1], PORTA_VAR[0], QUARTO_Y0 + 0.22, m(PORTA_VAR[0] - PORTA_BAN[1]))
hdim(0, HALL_X1, FUNDO + 0.75, m(HALL_X1))
hdim(COZ_X0, COZ_X1, FUNDO + 0.75, m(COZ_X1 - COZ_X0))
hdim(SHAFT_X0, SHAFT_X1, FUNDO + 0.75, "~" + m(SHAFT_X1 - SHAFT_X0))
hdim(BANCADA_COZ[0], BANCADA_COZ[2], FUNDO + 0.52, "bancada ≈" + m(BANCADA_COZ[2] - BANCADA_COZ[0]))
hdim(BANCADA_COZ[2], COZ_X1, FUNDO + 0.52, "≈" + m(COZ_X1 - BANCADA_COZ[2]))
for y0, y1 in [(0, FAIXA_Y1), (QUARTO_Y0, QUARTO_Y1), (SALA_Y0, SALA_Y1), (HALL_Y0, FUNDO)]:
    vdim(y0, y1, BAN_X0 - 0.45, m(y1 - y0))
vdim(-EXT, FUNDO + EXT, BAN_X0 - 0.85, f"total externo ≈ {m(FUNDO + 2 * EXT)}")

# notas de confiança à direita
NX = X(W) + 85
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
line("Estimado: banheiro 1,40 × 2,12, porta 0,70 × 2,06", "#c0392b")
line("App Medida (±5 cm): quarto, sala, vão,", "#b9770e")
line("   varanda e cozinha", "#b9770e")
line("Gustavo: paredes laterais contínuas (retângulo 3,15)", "#1e8449")
line("Cedeu: varanda 1,41 (aqui 1,76)", "#c0392b")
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
for t in ["tamanho e extensão do vão técnico", "posição exata de tomadas e interruptores", "espessura real das paredes", "largura da varanda (1,41 no app; aqui 1,76)", "porta do banheiro a 0,14 do canto (app) x 0,52 (trena)"]:
    line("• " + t)
# norte/fachada
A(f'<text x="{X((BAN_X0+Q_X1)/2):.1f}" y="{Y(-0.72):.1f}" font-size="11" text-anchor="middle" fill="#5b6672">FACHADA (árvores / rua)</text>')
A(f'<text x="{X(0.42):.1f}" y="{Y(FUNDO)+38:.1f}" font-size="11" text-anchor="middle" fill="#5b6672">ENTRADA (corredor do prédio)</text>')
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
for d_ in doors:
    hx, hy, L, a0, a1 = d_[:5]
    r1 = math.radians(a1)
    if len(d_) > 5:
        msp.add_lwpolyline([(a, fy(b)) for a, b in sanfona(hx, hy, L, a0, a1)], dxfattribs={"layer": "PORTAS"})
        continue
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
for x, y, *_ in switches:
    msp.add_text("S", height=0.08, dxfattribs={"layer": "ELETRICA"}).set_placement((x + 0.03, fy(y)))
for x, y, k in lights:
    msp.add_circle((x, fy(y)), 0.07, dxfattribs={"layer": "ELETRICA"})
    if k == "fan": msp.add_circle((x, fy(y)), 0.55, dxfattribs={"layer": "ELETRICA", "linetype": "DASHED"})
for x, y, k in water:
    msp.add_circle((x, fy(y)), 0.04, dxfattribs={"layer": "HIDRAULICA"})
msp.add_lwpolyline([(SHAFT_X0, fy(HALL_Y0)), (SHAFT_X1, fy(HALL_Y0)), (SHAFT_X1, fy(FUNDO)), (SHAFT_X0, fy(FUNDO))], close=True, dxfattribs={"layer": "COMODOS", "linetype": "DASHED"})
msp.add_text("VAO TECNICO", height=0.06, dxfattribs={"layer": "TEXTO"}).set_placement((SHAFT_X0 + 0.05, fy(HALL_Y0 + 0.67)))
msp.add_lwpolyline([(FURO_AC_XY[0], fy(FURO_AC_XY[1])), (FURO_AC_XY[0] + 0.14, fy(FURO_AC_XY[1])), (FURO_AC_XY[0] + 0.14, fy(FURO_AC_XY[1] + 0.14)), (FURO_AC_XY[0], fy(FURO_AC_XY[1] + 0.14))], close=True, dxfattribs={"layer": "ELETRICA"})
msp.add_text("furo AC", height=0.05, dxfattribs={"layer": "TEXTO"}).set_placement((FURO_AC_XY[0] - 0.28, fy(FURO_AC_XY[1] - 0.06)))
# ======================================================================
# ACABAMENTOS (v7): materiais, cores e paginação levantados nas fotos e no vídeo.
# Cores: mediana dos pixels com balanço de branco pela parede/teto branco da mesma
# imagem, cruzando 2+ fontes quando possível (ver docs/acabamentos.md).
# ======================================================================
import json
MATERIAIS = {
    # código: nome, hex base, hex secundário (veio/rejunte), acabamento, rugosidade sugerida, formato, confiança, fonte
    "PV1": dict(nome="Piso vinílico amadeirado cinza-claro (greige), em todo o apartamento menos o banheiro", hex="#ABA59C", hex2="#8F8980", acabamento="fosco", rugosidade=0.6,
                formato="réguas ~0,20 × 1,20 m, juntas desencontradas", confianca="cor média; formato baixa", fonte="fotos 01, 02, 04; vídeo 0:44–0:55; v11: o Gustavo pediu o mesmo piso na sala, no hall e na cozinha"),
    "CR1": dict(nome="Piso cerâmico branco-gelo (banheiro)", hex="#E4E1D6", hex2="#C9C6BD", acabamento="acetinado", rugosidade=0.35,
                formato="placas ~0,45 × 0,45 m, rejunte cinza-claro", confianca="cor média; formato baixa", fonte="foto 07; vídeo 1:06–1:10"),
    "T1":  dict(nome="Pintura acrílica branca fosca", hex="#F1F0EB", acabamento="fosco", rugosidade=0.9,
                formato="liso", confianca="alta", fonte="todas as fotos"),
    "T2":  dict(nome="Textura acrílica branca (grafiato fino) — varanda", hex="#ECEBE6", acabamento="fosco texturizado", rugosidade=0.95,
                formato="textura fina", confianca="média", fonte="foto 02; vídeo 0:55–1:03"),
    "TT":  dict(nome="Teto pintado branco", hex="#F6F6F3", acabamento="fosco", rugosidade=0.9, formato="liso", confianca="alta", fonte="todas as fotos"),
    "AZ1": dict(nome="Azulejo branco (cozinha)", hex="#EEEDE7", hex2="#D6D4CC", acabamento="brilhante", rugosidade=0.15,
                formato="retangular horizontal ~0,20 × 0,30 m, até o teto (paredes norte e sul)", confianca="média: juntas visíveis no vídeo 0:12–0:17, mas o Gustavo não tem certeza; formato baixa", fonte="foto 09; vídeo 0:07–0:18"),
    "AZ2": dict(nome="Azulejo branco (banheiro)", hex="#F0EFEA", hex2="#D9D7D0", acabamento="brilhante", rugosidade=0.1,
                formato="retangular horizontal ~0,30 × 0,40 m, até o teto", confianca="cor alta; formato baixa", fonte="foto 07; vídeo 1:06–1:10"),
    "RD":  dict(nome="Rodapé branco", hex="#F3F2EE", acabamento="semibrilho", rugosidade=0.4, formato="altura ~0,07 m", confianca="média", fonte="fotos 01, 04, 05, 02"),
    "GR1": dict(nome="Granito bege-marrom salpicado (bancada da cozinha)", hex="#A88F76", hex2="#3B3029", acabamento="polido", rugosidade=0.1,
                formato="tampo 2 cm + espelho ~0,10 m; pé tubular branco", confianca="média", fonte="vídeo 0:05–0:18; foto 09"),
    "MB1": dict(nome="Mármore branco (bancada do banheiro)", hex="#ECEAE4", hex2="#C8C6C0", acabamento="polido", rugosidade=0.1,
                formato="tampo com cuba de embutir", confianca="média", fonte="foto 07; vídeo 1:07"),
    "MW1": dict(nome="Marcenaria pintada branca (estante, maleiro, aéreo, prateleiras)", hex="#EEEDE8", acabamento="semibrilho", rugosidade=0.4,
                formato="portas lisas, puxador botão", confianca="alta", fonte="foto 04, 09; vídeo 0:07–0:14, 0:40–0:47"),
    "MW2": dict(nome="Interior do armário inferior da estante (madeira marrom-avermelhada)", hex="#5A2A1E", acabamento="verniz", rugosidade=0.5,
                formato="—", confianca="baixa", fonte="vídeo 0:44–0:46"),
    "PD1": dict(nome="Porta de entrada em madeira marrom-escura (e batente)", hex="#3B2B25", acabamento="verniz/esmalte", rugosidade=0.45,
                formato="folha ~0,75 × 2,10 m", confianca="média", fonte="vídeo 0:00–0:03"),
    "PD2": dict(nome="Portas internas brancas com almofadas (cozinha, banheiro)", hex="#F0EFEA", acabamento="esmalte semibrilho", rugosidade=0.35,
                formato="almofadas retangulares; maçaneta de alavanca preta (v12.4, foto 07); batente e guarnição de ~5 cm na mesma cor", confianca="alta", fonte="fotos 03, 07"),
    "PD3": dict(nome="Porta da varanda: 3 folhas brancas (2 dobráveis à esquerda + 1 à direita), vidro em cima, veneziana embaixo + bandeira de vidro", hex="#F0EFEA", acabamento="esmalte", rugosidade=0.35,
                formato="vão 1,41 m: esquerda 2 × 0,35 (sanfonada), direita 0,705; altura 1,94 (app) + bandeira; vidro ~52% de cima, veneziana embaixo", confianca="alta", fonte="fotos 01, 02, 04 e da varanda (15/12); vídeo 0:54–0:57"),
    "JN1": dict(nome="Janelas basculantes de alumínio branco", hex="#F2F2F0", acabamento="pintura eletrostática", rugosidade=0.3,
                formato="cozinha e banheiro, altas", confianca="alta", fonte="foto 09, 07"),
    "CB1": dict(nome="Parapeito de alvenaria branca com painel de cobogó (12 × 5 furos)", hex="#D9D7D2", acabamento="fosco", rugosidade=0.9,
                formato="mureta 1,00 m com rodapé e peitoril; painel de cobogó 1,26 × 0,53 m encostado na parede leste (furos ~6,5 cm, passo 10,5 cm, base inclinada). A tela de proteção que aparece nas fotos ficou fora do modelo, a pedido do Gustavo", confianca="média", fonte="fotos da varanda (15/12); foto 02; vídeo 0:56–0:59"),
    "INX": dict(nome="Cuba inox escovado (cozinha)", hex="#B8B8B5", acabamento="escovado", rugosidade=0.3, formato="~0,40 × 0,30", confianca="alta", fonte="vídeo 0:05–0:09"),
    "LC1": dict(nome="Louças brancas (vaso, cuba do banheiro) e metais cromados", hex="#F7F7F5", acabamento="brilhante", rugosidade=0.05, formato="—", confianca="alta", fonte="foto 07"),
}
# piso de cada cômodo + direção das réguas ("NS" = no comprimento do apto; "LO" = leste-oeste)
PISO = {"quarto": ("PV1", "NS"), "varanda": ("PV1", "NS"), "sala": ("PV1", "NS"), "hall": ("PV1", "NS"),
        "cozinha": ("PV1", "LO"), "banheiro": ("CR1", "grade")}
PAREDE = {"quarto": "T1", "sala": "T1", "hall": "T1", "varanda": "T2", "cozinha": "AZ1", "banheiro": "AZ2"}
# exceções por parede (N, S, L, O) — a parede da janela da cozinha é pintada
PAREDE_EXC = {"cozinha": {"L": "T1"}}
EXTRAS = {
    "rodape": "RD em quarto, sala, hall e varanda; cozinha e banheiro sem rodapé (azulejo)",
    "teto": "TT em todos os cômodos; plafons brancos redondos; ventilador branco com luz no quarto; grelha de exaustão no banheiro",
    "box": "vidro temperado incolor de correr, perfis de alumínio claro, soleira branca",
    "eletrica": "placas brancas; um interruptor com placa bege/madeira no quarto, ao lado da estante (vídeo 0:44); tomadas baixas em caixas de sobrepor sobre o rodapé (fotos de 19/12)",
    "cozinha_parede_leste": "parede da janela: pintura (T1), confirmado pelo Gustavo",
}
json.dump({"versao": "v7", "data": "2026-12-15", "unidades": "metros", "materiais": MATERIAIS,
           "piso_por_comodo": {k: {"material": v[0], "direcao_reguas": v[1]} for k, v in PISO.items()},
           "parede_por_comodo": PAREDE, "parede_excecoes": PAREDE_EXC, "comodos": {k: list(v) for k, v in rooms.items()}, "observacoes": EXTRAS},
          open(os.path.join(OUT_DIR, "planta_materiais.json"), "w"), ensure_ascii=False, indent=2)

# ---------- folha de acabamentos (SVG) ----------
B = []; Ab = B.append
WB = 1150
Ab(f'<svg xmlns="http://www.w3.org/2000/svg" width="{WB}" height="{HEIGHT}" viewBox="0 0 {WB} {HEIGHT}" font-family="Helvetica, Arial, sans-serif">')
Ab('<rect width="100%" height="100%" fill="#ffffff"/>')
Ab('<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#9aa3ad" stroke-width="1.2"/></pattern></defs>')
Ab(f'<text x="{OX}" y="40" font-size="20" font-weight="bold" fill="#1d2733">Acabamentos — pisos, paredes, marcenaria e cores</text>')
Ab(f'<text x="{OX}" y="62" font-size="12" fill="#5b6672">Cores tiradas das fotos e do vídeo, com balanço de branco · traços no piso = direção das réguas · v12.2 (22/12/2026)</text>')
PL, PC = 0.20, 1.20  # largura e comprimento das réguas
for name, (x0, y0, x1, y1) in rooms.items():
    cod, dirr = PISO[name]; m = MATERIAIS[cod]
    Ab(f'<clipPath id="c_{name}"><rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{(x1-x0)*S:.1f}" height="{(y1-y0)*S:.1f}"/></clipPath>')
    Ab(f'<g clip-path="url(#c_{name})"><rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{(x1-x0)*S:.1f}" height="{(y1-y0)*S:.1f}" fill="{m["hex"]}"/>')
    st = f'stroke="{m["hex2"]}" stroke-width="0.8"'
    if dirr == "grade":
        g = 0.45; k = x0
        while k < x1: Ab(f'<line x1="{X(k):.1f}" y1="{Y(y0):.1f}" x2="{X(k):.1f}" y2="{Y(y1):.1f}" {st}/>'); k += g
        k = y0
        while k < y1: Ab(f'<line x1="{X(x0):.1f}" y1="{Y(k):.1f}" x2="{X(x1):.1f}" y2="{Y(k):.1f}" {st}/>'); k += g
    else:
        a0, a1, b0, b1 = (x0, x1, y0, y1) if dirr == "NS" else (y0, y1, x0, x1)  # a = transversal, b = longitudinal
        i = 0; a = a0
        while a < a1:
            if dirr == "NS": Ab(f'<line x1="{X(a):.1f}" y1="{Y(b0):.1f}" x2="{X(a):.1f}" y2="{Y(b1):.1f}" {st}/>')
            else: Ab(f'<line x1="{X(b0):.1f}" y1="{Y(a):.1f}" x2="{X(b1):.1f}" y2="{Y(a):.1f}" {st}/>')
            b = b0 + (i % 3) * PC / 3
            while b < b1:
                if dirr == "NS": Ab(f'<line x1="{X(a):.1f}" y1="{Y(b):.1f}" x2="{X(a+PL):.1f}" y2="{Y(b):.1f}" {st}/>')
                else: Ab(f'<line x1="{X(b):.1f}" y1="{Y(a):.1f}" x2="{X(b):.1f}" y2="{Y(a+PL):.1f}" {st}/>')
                b += PC
            a += PL; i += 1
    Ab('</g>')
    # faixa interna = acabamento da parede
    pm = PAREDE[name]; cor = {"T1": "#d8d4c8", "T2": "#c9b99a", "AZ1": "#5dade2", "AZ2": "#5dade2"}[pm]
    dash = ' stroke-dasharray="6 3"' if pm.startswith("AZ") else ""
    Ab(f'<rect x="{X(x0)+2.5:.1f}" y="{Y(y0)+2.5:.1f}" width="{(x1-x0)*S-5:.1f}" height="{(y1-y0)*S-5:.1f}" fill="none" stroke="{cor}" stroke-width="5"{dash}/>')
    if "L" in PAREDE_EXC.get(name, {}):
        Ab(f'<line x1="{X(x1)-2.5:.1f}" y1="{Y(y0)+5:.1f}" x2="{X(x1)-2.5:.1f}" y2="{Y(y1)-5:.1f}" stroke="#ffffff" stroke-width="6"/>')
        Ab(f'<line x1="{X(x1)-2.5:.1f}" y1="{Y(y0)+5:.1f}" x2="{X(x1)-2.5:.1f}" y2="{Y(y1)-5:.1f}" stroke="#d8d4c8" stroke-width="5"/>')
Ab(f'<path d="{poly_path(walls)}" fill="#2f3a45" fill-rule="evenodd" stroke="#1d2733" stroke-width="1"/>')
Ab(f'<rect x="{X(px0):.1f}" y="{Y(py0):.1f}" width="{(px1-px0)*S:.1f}" height="{(py1-py0)*S:.1f}" fill="{MATERIAIS["CB1"]["hex"]}" stroke="#2f3a45" stroke-width="1"/>')
Ab(f'<rect x="{X(SHAFT_X0):.1f}" y="{Y(HALL_Y0):.1f}" width="{(SHAFT_X1-SHAFT_X0)*S:.1f}" height="{HALL_C*S:.1f}" fill="url(#hatch)" opacity="0.6"/>')
# janelas e portas com a cor do material
for x0, y0, x1, y1, _ in windows:
    Ab(f'<rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{(x1-x0)*S:.1f}" height="{(y1-y0)*S:.1f}" fill="#d6eaf8" stroke="#1d2733" stroke-width="1"/>')
for idx, d_ in enumerate(doors):
    hx, hy, L, a0, a1 = d_[:5]
    r1 = math.radians(a1); ex, ey = hx + L * math.cos(r1), hy + L * math.sin(r1)
    cor = MATERIAIS["PD1"]["hex"] if idx == 0 else "#ffffff"
    if len(d_) > 5:
        pts = " ".join(f"{X(a):.1f},{Y(b):.1f}" for a, b in sanfona(hx, hy, L, a0, a1))
        Ab(f'<polyline points="{pts}" fill="none" stroke="#1d2733" stroke-width="5"/>')
        Ab(f'<polyline points="{pts}" fill="none" stroke="{cor}" stroke-width="3"/>')
        continue
    Ab(f'<line x1="{X(hx):.1f}" y1="{Y(hy):.1f}" x2="{X(ex):.1f}" y2="{Y(ey):.1f}" stroke="#1d2733" stroke-width="5"/>')
    Ab(f'<line x1="{X(hx):.1f}" y1="{Y(hy):.1f}" x2="{X(ex):.1f}" y2="{Y(ey):.1f}" stroke="{cor}" stroke-width="3"/>')
# marcenaria e bancadas com a cor do material
mat_fix = {"box": None, "pia": "MB1", "estante embutida": "MW1", "prateleiras": "MW1", "bancada granito": "GR1"}
for x0, y0, x1, y1, lab, st in fixtures:
    if st == "dashed" or lab not in mat_fix or mat_fix[lab] is None: continue
    m = MATERIAIS[mat_fix[lab]]
    Ab(f'<rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{(x1-x0)*S:.1f}" height="{(y1-y0)*S:.1f}" fill="{m["hex"]}" stroke="#1d2733" stroke-width="1"/>')
Ab(f'<rect x="{X(CUBA_COZ[0]):.1f}" y="{Y(CUBA_COZ[1]):.1f}" width="{0.40*S:.1f}" height="{0.30*S:.1f}" rx="4" fill="{MATERIAIS["INX"]["hex"]}" stroke="#1d2733" stroke-width="0.8"/>')
Ab(f'<rect x="{X(COZ_X0):.1f}" y="{Y(FUNDO-0.35):.1f}" width="{(COZ_X1-COZ_X0)*S:.1f}" height="{0.35*S:.1f}" fill="none" stroke="#1d2733" stroke-width="1" stroke-dasharray="5 4"/>')
Ab(f'<rect x="{X(BAN_X0):.1f}" y="{Y(BAN_Y0):.1f}" width="{(BAN_X1-BAN_X0)*S:.1f}" height="{(BOX_Y1-BAN_Y0)*S:.1f}" fill="none" stroke="#1d2733" stroke-width="1"/>')
Ab(f'<line x1="{X(BAN_X0+0.05):.1f}" y1="{Y(BOX_Y1):.1f}" x2="{X(BAN_X1-0.05):.1f}" y2="{Y(BOX_Y1):.1f}" stroke="#85c1e9" stroke-width="3"/>')
Ab(f'<rect x="{X(tank[0]):.1f}" y="{Y(tank[1]):.1f}" width="{(tank[2]-tank[0])*S:.1f}" height="{(tank[3]-tank[1])*S:.1f}" fill="#fff" stroke="#1d2733"/>')
Ab(f'<ellipse cx="{X(bx):.1f}" cy="{Y(by):.1f}" rx="{0.24*S:.1f}" ry="{0.18*S:.1f}" fill="#fff" stroke="#1d2733"/>')
# etiquetas por cômodo (caixa branca para leitura sobre o piso)
def etiqueta(x, y, linhas):
    w = max(len(t) for t in linhas) * 6.3 + 12; h = 15 * len(linhas) + 6
    Ab(f'<rect x="{X(x)-w/2:.1f}" y="{Y(y)-13:.1f}" width="{w:.1f}" height="{h}" rx="3" fill="#ffffff" fill-opacity="0.88" stroke="#5b6672" stroke-width="0.6"/>')
    for i, t in enumerate(linhas):
        fw = "bold" if i == 0 else "normal"
        Ab(f'<text x="{X(x):.1f}" y="{Y(y)+i*15:.1f}" font-size="{12 if i == 0 else 10.5}" font-weight="{fw}" text-anchor="middle" fill="#1d2733">{t}</text>')
etiqueta(Q_X1/2 + 0.005, QUARTO_Y0 + 1.05, ["QUARTO", "piso PV1 · réguas N-S", "parede T1 · teto TT"])
etiqueta(W/2 + 0.005, SALA_Y0 + 1.17, ["SALA", "piso PV1 · réguas N-S", "parede T1 · teto TT"])
etiqueta((VAR_X0+VAR_X1)/2 + 0.005, 1.55, ["VARANDA", "piso PV1", "parede T2"])
etiqueta(BAN_X1 - 0.30, BOX_Y1 + 0.80, ["BANHEIRO", "piso CR1", "parede AZ2"])
etiqueta((COZ_X0+COZ_X1)/2, HALL_Y0 + 0.27, ["COZINHA", "piso PV1 · réguas L-O", "parede AZ1 (leste T1)"])
etiqueta(0.42, HALL_Y0 + 0.72, ["HALL", "PV1", "T1"])
def rot(x, y, t, fundo=True):
    w = len(t) * 5.6 + 8
    if fundo: Ab(f'<rect x="{X(x)-w/2:.1f}" y="{Y(y)-10:.1f}" width="{w:.1f}" height="14" rx="2" fill="#ffffff" fill-opacity="0.88"/>')
    Ab(f'<text x="{X(x):.1f}" y="{Y(y):.1f}" font-size="10" text-anchor="middle" fill="#1d2733">{t}</text>')
rot(0.78, QUARTO_Y1 - 0.40, "← estante MW1 (interior MW2)")
rot((PRATELEIRAS[0]+PRATELEIRAS[2])/2, SALA_Y0 + 0.39, "prateleiras MW1")
rot((PIA[0]+PIA[2])/2, (PIA[1]+PIA[3])/2 + 0.04, "pia MB1")
rot((PORTA_VAR[0]+PORTA_VAR[1])/2 - 0.025, QUARTO_Y0 + 0.16, "porta PD3")
rot((windows[0][0]+windows[0][2])/2, -0.27, "janela JN1", False)
rot((VAR_X0+VAR_X1)/2 + 0.005, -0.27, "cobogó CB1", False)
rot(0.42, FUNDO + 0.37, "porta de entrada PD1", False)
rot((COZ_X0+COZ_X1)/2, FUNDO + 0.59, "bancada GR1 + cuba INX · armário aéreo MW1 (parede sul inteira)", False)
# legenda com amostras
LX = X(W) + 85; ly = Y(-0.70)
Ab(f'<text x="{LX:.1f}" y="{ly:.1f}" font-size="14" font-weight="bold" fill="#1d2733">Materiais</text>'); ly += 20
for cod, m in MATERIAIS.items():
    Ab(f'<rect x="{LX:.1f}" y="{ly-11:.1f}" width="26" height="15" fill="{m["hex"]}" stroke="#5b6672" stroke-width="0.7"/>')
    if "hex2" in m: Ab(f'<rect x="{LX+18:.1f}" y="{ly-11:.1f}" width="8" height="15" fill="{m["hex2"]}" stroke="#5b6672" stroke-width="0.7"/>')
    Ab(f'<text x="{LX+33:.1f}" y="{ly:.1f}" font-size="11" font-weight="bold" fill="#1d2733">{cod}</text>')
    nome = m["nome"] if len(m["nome"]) <= 70 else m["nome"][:68] + "…"
    Ab(f'<text x="{LX+66:.1f}" y="{ly:.1f}" font-size="10.5" fill="#1d2733">{nome}</text>')
    Ab(f'<text x="{LX+66:.1f}" y="{ly+12:.1f}" font-size="9" fill="#7b8794">{m["hex"]} · {m["formato"][:46]} · conf.: {m["confianca"][:34]}</text>')
    ly += 31
ly += 6
Ab(f'<text x="{LX:.1f}" y="{ly:.1f}" font-size="14" font-weight="bold" fill="#1d2733">Leitura da folha</text>'); ly += 18
for cor, dash, t in [("#d8d4c8", "", "faixa interna: parede pintada (T1)"), ("#c9b99a", "", "faixa interna: textura (T2)"), ("#5dade2", "6 3", "faixa interna: azulejo até o teto (AZ1/AZ2)")]:
    Ab(f'<line x1="{LX:.1f}" y1="{ly-4:.1f}" x2="{LX+26:.1f}" y2="{ly-4:.1f}" stroke="{cor}" stroke-width="5" stroke-dasharray="{dash}"/>')
    Ab(f'<text x="{LX+33:.1f}" y="{ly:.1f}" font-size="10.5" fill="#1d2733">{t}</text>'); ly += 17
for t in ["Rodapé branco (RD) em quarto, sala, hall e varanda", "Teto branco (TT) em todos os cômodos", "Portas internas e batentes brancos (PD2); entrada em madeira escura (PD1)", "Metais cromados; louças brancas (LC1)", "Cozinha: parede da janela pintada (T1); azulejo nas demais"]:
    Ab(f'<text x="{LX:.1f}" y="{ly:.1f}" font-size="10.5" fill="#5b6672">• {t}</text>'); ly += 16
sx0 = OX; sy = HEIGHT - 40
Ab(f'<line x1="{sx0}" y1="{sy}" x2="{sx0+S}" y2="{sy}" stroke="#1d2733" stroke-width="3"/><text x="{sx0+S+8}" y="{sy+4}" font-size="11" fill="#1d2733">1 m</text>')
Ab('</svg>')
open(os.path.join(OUT_DIR, "planta_acabamentos.svg"), "w").write("\n".join(B))

# DXF: camada ACABAMENTOS com o código de piso/parede e a direção das réguas de cada cômodo
doc.layers.add("ACABAMENTOS", color=30)
for name, (x0, y0, x1, y1) in rooms.items():
    cod, dirr = PISO[name]; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    msp.add_text(f"piso {cod} / parede {PAREDE[name]}", height=0.06, dxfattribs={"layer": "ACABAMENTOS"}).set_placement((cx, fy(cy + 0.18)), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
    if dirr == "NS": msp.add_line((cx, fy(cy + 0.30)), (cx, fy(cy + 0.60)), dxfattribs={"layer": "ACABAMENTOS"})
    elif dirr == "LO": msp.add_line((cx - 0.15, fy(cy + 0.30)), (cx + 0.15, fy(cy + 0.30)), dxfattribs={"layer": "ACABAMENTOS"})
doc.saveas(os.path.join(OUT_DIR, "planta_apartamento.dxf"))
try:
    import cairosvg
    for nome in ("planta_apartamento", "planta_acabamentos"):
        cairosvg.svg2png(url=os.path.join(OUT_DIR, nome + ".svg"), write_to=os.path.join(OUT_DIR, nome + ".png"), scale=1.5)
except ImportError:
    print("cairosvg não instalado: PNG não gerado")

# ---------- cópia para o site (botão "Planta") ----------
# O site mostra a planta vigente: copia as duas folhas SVG para site/planta/ e grava a escala,
# para o site marcar "você está aqui" (px = origem + metros × escala).
import re, shutil
_m = re.search(r"· (v[\d.]+) \((\d\d/\d\d/\d{4})\)</text>", "\n".join(out))  # versão e data do subtítulo da planta
VERSAO_PLANTA, DATA_PLANTA = _m.groups() if _m else ("?", "?")
SITE_PLANTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "planta")
os.makedirs(SITE_PLANTA, exist_ok=True)
for nome in ("planta_apartamento", "planta_acabamentos"):
    shutil.copy(os.path.join(OUT_DIR, nome + ".svg"), os.path.join(SITE_PLANTA, nome + ".svg"))
json.dump({"versao": VERSAO_PLANTA, "data": DATA_PLANTA, "escala_px_por_m": S, "origem_px": [OX, OY],
           "folhas": {"planta_apartamento": "Planta baixa", "planta_acabamentos": "Acabamentos"}},
          open(os.path.join(SITE_PLANTA, "planta_info.json"), "w"), ensure_ascii=False, indent=2)
# ======================================================================
# GEOMETRIA 3D (v8): exporta planta_geometria.json para scripts/gerar_modelo_3d.py (Blender).
# Alturas em metros a partir do piso. Medidas: portas 2,06 (alta). Demais alturas são estimativas (baixa).
# ======================================================================
PE_DIREITO = 2.57  # app Medida, foto IMG_6402 (sala/quarto); banheiro tem forro a ~2,40 (estimado)
ABERTURAS = {  # nome do vão (cuts) -> tipo, peitoril, topo do vão (acima vira verga/parede)
    "porta_entrada":     dict(tipo="porta", peitoril=0.0, topo=2.10),
    "porta_cozinha":     dict(tipo="porta", peitoril=0.0, topo=2.10),
    "vao_hall_sala":     dict(tipo="vao",   peitoril=0.0, topo=2.20),
    "vao_sala_quarto":   dict(tipo="vao",   peitoril=0.0, topo=2.15),
    "porta_banheiro":    dict(tipo="porta", peitoril=0.0, topo=2.10),  # porta 2,06 como as outras (estimado), sem bandeira
    "porta_varanda":     dict(tipo="porta", peitoril=0.0, topo=2.36, bandeira=[1.98, 2.36]),  # folhas 1,94 (app) + bandeira
    "varanda_parapeito": dict(tipo="fachada", peitoril=0.0, topo=2.35),  # parapeito de cobogó é objeto à parte; viga em cima
    "shaft":             dict(tipo="vazio"),
}
JANELAS_3D = {  # índice em `windows` -> peitoril, topo
    0: dict(nome="janela_banheiro", peitoril=1.75, topo=2.30),
    1: dict(nome="janela_cozinha", peitoril=1.70, topo=2.25),
}
FURO_AC = dict(box=[FURO_AC_XY[0], FURO_AC_XY[1], FURO_AC_XY[0] + 0.14, FURO_AC_XY[1] + 0.14], peitoril=2.15, topo=2.30)
PORTAS_3D = ["porta_entrada", "porta_cozinha", "porta_banheiro", "porta_varanda_esq", "porta_varanda_dir"]
PORTA_MAT = ["PD1", "PD2", "PD2", "PD3", "PD3"]
PORTA_ALT = [2.06, 2.06, 2.06, 1.94, 1.94]

def _poly(g):
    ps = [g] if g.geom_type == "Polygon" else list(g.geoms)
    return [{"externo": [list(c) for c in p.exterior.coords], "furos": [[list(c) for c in r.coords] for r in p.interiors]} for p in ps]
paredes3d = walls.difference(unary_union([box(*w[:4]) for w in windows] + [box(*FURO_AC["box"])]))
geo = {
    "versao": "v12.4", "unidades": "metros", "eixos": "x = leste, y = sul (planta); z = altura",
    "pe_direito": PE_DIREITO, "pe_direito_confianca": "média (app Medida)", "forro_banheiro": 2.40,
    "comodos": {k: list(v) for k, v in rooms.items()},
    "paredes": _poly(paredes3d),
    "aberturas": {k: dict(box=list(cuts[k]), **v) for k, v in ABERTURAS.items()},
    "janelas": [dict(box=list(windows[i][:4]), **JANELAS_3D[i]) for i in range(len(windows))],
    "furo_ac": FURO_AC,
    "parapeito": dict(box=list(parapet), altura=1.00,
                      # painel de cobogó (fotos da varanda, 15/12): 3 blocos de 5 × 5 furos, o 3º cortado pela parede leste
                      cobogo=dict(x0=VAR_X1 - 12 * 0.105, x1=VAR_X1, z0=0.22, z1=0.22 + 5 * 0.105, passo=0.105, furo=0.065, colunas=12, linhas=5),
                      peitoril=dict(z0=0.96, z1=1.00, beiral_dentro=0.02, beiral_fora=0.03),
                      ),
    "portas": [dict(nome=PORTAS_3D[i], dobradica=[d[0], d[1]], largura=d[2], ang_fechada=d[3], ang_aberta=d[4], altura=PORTA_ALT[i], material=PORTA_MAT[i],
                    folhas=d[5] if len(d) > 5 else 1) for i, d in enumerate(doors)],
    "moveis": [dict(rotulo=f[4], box=list(f[:4]), estilo=f[5]) for f in fixtures],
    "vaso": dict(caixa=list(tank), bacia=[bx, by]),
    "luzes": [dict(x=l[0], y=l[1], tipo=l[2]) for l in lights],
    "tomadas": [dict(x=o[0], y=o[1], parede=o[2], **tomada_3d(o[0], o[1])) for o in outlets],
    "pontos_tv": [dict(x=o[0], y=o[1], parede=o[2], z=0.105, tipo="sobrepor") for o in tv_points],
    "interruptores": [dict(x=o[0], y=o[1], parede=o[2], teclas=o[3], placa=o[4], z=1.20) for o in switches],
    "agua": [dict(x=w[0], y=w[1], tipo=w[2]) for w in water],
    "vao_tecnico": [SHAFT_X0, HALL_Y0, SHAFT_X1, FUNDO],
    "externo": list(outer_ret.bounds),
    "externo_poligono": [list(c) for c in outer.exterior.coords],
    "nicho_estante": list(NICHO_ESTANTE),
}
json.dump(geo, open(os.path.join(OUT_DIR, "planta_geometria.json"), "w"), ensure_ascii=False, indent=1)
print("planta gerada em", os.path.abspath(OUT_DIR))
