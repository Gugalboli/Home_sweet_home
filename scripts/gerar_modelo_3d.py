"""Gera o modelo 3D do apartamento no Blender (bpy) a partir de:
   blueprints/atual/planta_geometria.json   (gerado por gerar_planta.py)
   blueprints/atual/planta_materiais.json   (idem)

Saída:  modelo3d/apartamento.blend, modelo3d/apartamento.glb e site/modelo/apartamento.glb (meshopt + texturas WebP)

Uso:    pip install -r scripts/requirements-3d.txt      (bpy = Blender como módulo Python; requer Python 3.13)
        python scripts/gerar_planta.py && python scripts/gerar_modelo_3d.py

Eixos: planta (x = leste, y = sul)  ->  Blender (X = x, Y = -y, Z = altura).
       No glTF (Y para cima) isso vira three.js (x = leste, y = altura, z = sul = y da planta).
"""
import json, math, os, shutil, subprocess, sys

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
from shapely.geometry import Point, LineString, Polygon, box as sbox
from shapely.ops import unary_union

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
sys.path.insert(0, AQUI)
import texturas  # noqa: E402

ENT = os.path.join(RAIZ, "blueprints", "atual")
SAI = os.path.join(RAIZ, "modelo3d")
WEB = os.path.join(RAIZ, "site", "modelo")
os.makedirs(SAI, exist_ok=True); os.makedirs(WEB, exist_ok=True)

G = json.load(open(os.path.join(ENT, "planta_geometria.json")))
MJ = json.load(open(os.path.join(ENT, "planta_materiais.json")))
MAT = MJ["materiais"]
PISO = MJ["piso_por_comodo"]; PAREDE = MJ["parede_por_comodo"]; PAREDE_EXC = MJ.get("parede_excecoes", {})
H = G["pe_direito"]

# materiais extras (não vêm das fotos; são de apoio ao modelo)
EXTRA = {
    "EXT":    dict(hex="#B9BCBC", rugosidade=0.9),             # face externa / vão técnico
    "CORR":   dict(hex="#D8C68E", rugosidade=0.9),             # corredor do prédio (parede amarela, vídeo 0:00)
    "CORRP":  dict(hex="#C9C2B4", rugosidade=0.7),             # piso do corredor
    "VIDRO":  dict(hex="#DCEBF2", rugosidade=0.05, alpha=0.18),
    "VIDRO_FOSCO": dict(hex="#F1F4F3", rugosidade=0.45, alpha=0.82),  # folha direita da varanda (vidro jateado)
    "FAC":    dict(hex="#E2D7AE", rugosidade=0.9),                  # fachada creme (batente externo da varanda; foto 15/12)
    "CROMO":  dict(hex="#D0D2D4", rugosidade=0.2, metal=1.0),
    "ESCURO": dict(hex="#1C1C1C", rugosidade=0.9),
    "LUZ":    dict(hex="#FFFFFF", rugosidade=0.5, emissao=3.0),
    "PL1":    dict(hex="#F3F2EE", rugosidade=0.35),                 # placas de tomada e interruptor (plástico branco)
    "PL2":    dict(hex="#CDB892", rugosidade=0.4),                  # placa bege/madeira do interruptor do quarto (vídeo 0:44)
    "PRETO":  dict(hex="#26262A", rugosidade=0.35, metal=0.6),      # maçanetas pretas das portas internas (foto 07)
}

# ---------------------------------------------------------------- cena
bpy.ops.wm.read_factory_settings(use_empty=True)
cena = bpy.context.scene
cena.unit_settings.system = "METRIC"

def colecao(nome):
    c = bpy.data.collections.get(nome) or bpy.data.collections.new(nome)
    if c.name not in cena.collection.children: cena.collection.children.link(c)
    return c

# ---------------------------------------------------------------- materiais
TEX = texturas.gerar_todas(MAT, os.path.join(SAI, "texturas"))
TAM = texturas.TAM_MUNDO

def lin(h):
    h = h.lstrip("#"); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c] + [1.0]

_mats = {}
def material(cod):
    if cod in _mats: return _mats[cod]
    d = MAT.get(cod) or EXTRA[cod]
    m = bpy.data.materials.new(cod); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = lin(d["hex"])
    bsdf.inputs["Roughness"].default_value = d.get("rugosidade", 0.6)
    bsdf.inputs["Metallic"].default_value = d.get("metal", 0.0)
    if cod in TEX:
        img = bpy.data.images.load(TEX[cod]); img.pack()
        tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    if "alpha" in d:
        bsdf.inputs["Alpha"].default_value = d["alpha"]; m.surface_render_method = "BLENDED"
    if "emissao" in d:
        bsdf.inputs["Emission Color"].default_value = lin(d["hex"]); bsdf.inputs["Emission Strength"].default_value = d["emissao"]
    m.diffuse_color = lin(d["hex"])
    _mats[cod] = m
    return m

# ---------------------------------------------------------------- malhas
def _ccw(pts):
    a = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    return pts if a > 0 else pts[::-1]

def _uv(co, n, cod, rot):
    s = TAM.get(cod, 1.0)
    if abs(n.z) > 0.7:
        u, v = co.x / s, co.y / s
        if rot: u, v = v, u
    elif abs(n.x) > abs(n.y):
        u, v = co.y / s, co.z / s
    else:
        u, v = co.x / s, co.z / s
    return u, v

def criar_objeto(nome, verts, faces, fmat, frot, col):
    """faces: listas de índices; fmat: código de material por face; frot: rotação de UV por face."""
    me = bpy.data.meshes.new(nome)
    me.from_pydata(verts, [], faces); me.update()
    cods = []
    for c in fmat:
        if c not in cods: cods.append(c)
    for c in cods: me.materials.append(material(c))
    uv = me.uv_layers.new(name="UV")
    for p in me.polygons:
        p.material_index = cods.index(fmat[p.index])
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = _uv(co, p.normal, fmat[p.index], frot[p.index])
    ob = bpy.data.objects.new(nome, me); col.objects.link(ob)
    return ob

def prisma(nome, coords, z0, z1, mat, col, classifica=None, mat_topo=None, mat_base=None, rot=False, so_topo=False, so_base=False):
    """Extruda um polígono da planta (x, y) entre z0 e z1. `classifica(mx, my, nx, ny)` escolhe o material de cada face lateral."""
    pts = [tuple(p) for p in coords]
    if pts[0] == pts[-1]: pts = pts[:-1]
    bl = _ccw([(x, -y) for x, y in pts]); n = len(bl)
    verts = [(x, y, z0) for x, y in bl] + [(x, y, z1) for x, y in bl]
    tris = tessellate_polygon([[Vector((x, y, 0)) for x, y in bl]])
    faces, fmat, frot = [], [], []
    for a, b, c in tris:
        va, vb, vc = Vector(verts[a]), Vector(verts[b]), Vector(verts[c])
        up = ((vb - va).cross(vc - va)).z > 0
        t = (a, b, c) if up else (a, c, b)
        if not so_base:
            faces.append(tuple(n + i for i in t)); fmat.append(mat_topo or mat); frot.append(rot)
        if not so_topo:
            faces.append(t[::-1]); fmat.append(mat_base or mat); frot.append(rot)
    if not (so_topo or so_base):
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n + j, n + i))
            if classifica:
                (x0, y0), (x1, y1) = bl[i], bl[j]
                dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy) or 1
                nbx, nby = dy / L, -dx / L                        # normal externa (Blender)
                fmat.append(classifica((x0 + x1) / 2, -(y0 + y1) / 2, nbx, -nby))  # de volta para a planta
            else:
                fmat.append(mat)
            frot.append(False)
    return criar_objeto(nome, verts, faces, fmat, frot, col)

def caixa(nome, x0, y0, x1, y1, z0, z1, mat, col, **kw):
    return prisma(nome, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, mat, col, **kw)

def cilindro(nome, cx, cy, rx, ry, z0, z1, mat, col, seg=28):
    pts = [(cx + rx * math.cos(2 * math.pi * i / seg), cy + ry * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    return prisma(nome, pts, z0, z1, mat, col)

def painel(nome, p0, p1, esp, z0, z1, mat, col):
    """Placa vertical entre dois pontos da planta, com espessura `esp` (portas, vidros)."""
    (ax, ay), (bx, by) = p0, p1
    dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy); nx, ny = -dy / L * esp / 2, dx / L * esp / 2
    return prisma(nome, [(ax + nx, ay + ny), (bx + nx, by + ny), (bx - nx, by - ny), (ax - nx, ay - ny)], z0, z1, mat, col)

class Malha:
    """Junta muitas peças (caixas e blocos de 8 cantos) num objeto só. Coordenadas já no Blender (X, Y, Z)."""
    def __init__(self): self.v, self.f, self.m, self.r = [], [], [], []
    FACES = (("z0", (0, 3, 2, 1)), ("z1", (4, 5, 6, 7)), ("Y0", (0, 1, 5, 4)), ("X1", (1, 2, 6, 5)), ("Y1", (2, 3, 7, 6)), ("X0", (3, 0, 4, 7)))
    def bloco(self, c, mat, sem=()):
        """c: 8 cantos na ordem de uma caixa (base 0-3 anti-horária vista de cima, topo 4-7).
        sem: faces que não entram (escondidas contra a parede ou o piso): z0, z1, X0, X1, Y0, Y1 (eixos do Blender).
        Uma face escondida que entrasse ficaria preta no cálculo de luz e escureceria as vizinhas na suavização."""
        n = len(self.v); self.v += [tuple(p) for p in c]
        for nome_f, q in self.FACES:
            if nome_f in sem: continue
            self.f.append(tuple(n + i for i in q)); self.m.append(mat); self.r.append(False)
    def caixa(self, x0, x1, y0, y1, z0, z1, mat, sem=()):
        x0, x1 = min(x0, x1), max(x0, x1); y0, y1 = min(y0, y1), max(y0, y1)
        self.bloco([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], mat, sem)
    def caixa_planta(self, x0, y0, x1, y1, z0, z1, mat, sem=()):  # coordenadas da planta (y = sul)
        # na planta: N = y menor (Y1 do Blender), S = y maior (Y0), O = x menor, L = x maior
        tr = {"N": "Y1", "S": "Y0", "O": "X0", "L": "X1", "piso": "z0", "topo": "z1"}
        self.caixa(x0, x1, -y0, -y1, z0, z1, mat, tuple(tr.get(k, k) for k in sem))
    def tubo(self, a, b, r, mat, seg=12, tampa=False):
        """Cilindro de a até b (pontos no Blender); tampa=True fecha as duas pontas (botões, maçanetas)."""
        a, b = Vector(a), Vector(b); d = (b - a).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized(); w = d.cross(u)
        n = len(self.v)
        for p in (a, b):
            for i in range(seg):
                t = 2 * math.pi * i / seg; self.v.append(tuple(p + r * (math.cos(t) * u + math.sin(t) * w)))
        for i in range(seg):
            j = (i + 1) % seg
            self.f.append((n + i, n + j, n + seg + j, n + seg + i)); self.m.append(mat); self.r.append(False)
        if tampa:
            self.f.append(tuple(n + i for i in reversed(range(seg)))); self.m.append(mat); self.r.append(False)
            self.f.append(tuple(n + seg + i for i in range(seg))); self.m.append(mat); self.r.append(False)
    def objeto(self, nome, col, pai=None):
        ob = criar_objeto(nome, self.v, self.f, self.m, self.r, col)
        if pai: ob.parent = pai
        return ob

# ---------------------------------------------------------------- classificação das faces de parede
COM = {k: sbox(*v) for k, v in G["comodos"].items()}
OUT = Polygon(G["externo_poligono"])  # contorno externo (com o trecho mais grosso da parede da estante)
SHAFT = sbox(*G["vao_tecnico"])
Y_CORR = G["externo"][3]

def classifica_parede(mx, my, nx, ny):
    q = Point(mx + nx * 0.03, my + ny * 0.03)
    for k, b in COM.items():
        if b.contains(q):
            lado = "O" if nx > 0.7 else "L" if nx < -0.7 else "N" if ny > 0.7 else "S"
            return PAREDE_EXC.get(k, {}).get(lado, PAREDE[k])
    if q.y > Y_CORR - 0.001: return "CORR"
    if not OUT.contains(q) or SHAFT.contains(q): return "EXT"
    if q.y < 0 and q.x > 1.25 and abs(nx) > 0.7: return "FAC"  # batentes do vão da varanda (fachada creme)
    return "T1"  # laterais de vãos (batentes)

# ---------------------------------------------------------------- paredes, vergas, peitoris
cP = colecao("Paredes")
for i, p in enumerate(G["paredes"]):
    prisma(f"Parede_{i:02d}", p["externo"], 0, H, "T1", cP, classifica=classifica_parede, mat_topo="EXT", mat_base="EXT")

zona_parede = OUT.difference(unary_union(list(COM.values())))  # onde há parede (ou vão)

def regiao_no_muro(b):
    g = sbox(*b).intersection(zona_parede)
    return [g] if g.geom_type == "Polygon" else [x for x in getattr(g, "geoms", []) if x.geom_type == "Polygon"]

for nome, a in G["aberturas"].items():
    if a["tipo"] == "vazio": continue
    for k, g in enumerate(regiao_no_muro(a["box"])):
        if g.area < 1e-4: continue
        coords = list(g.exterior.coords)
        prisma(f"Parede_verga_{nome}_{k}", coords, a["topo"], H, "T1", cP, classifica=classifica_parede, mat_base="T1", mat_topo="EXT")
        if "bandeira" in a:  # bandeira de vidro sobre a porta + travessa branca
            z0, z1 = a["bandeira"]
            minx, miny, maxx, maxy = g.bounds
            if maxx - minx > maxy - miny:
                ym = (miny + maxy) / 2
                painel(f"Vidro_bandeira_{nome}", (minx, ym), (maxx, ym), 0.01, z0, z1, "VIDRO", cP)
                alt_f = max([p["altura"] for p in G["portas"] if p["nome"].startswith(nome)] or [z0 - 0.08])
                caixa(f"Parede_travessa_{nome}", minx, ym - 0.03, maxx, ym + 0.03, alt_f + 0.004, z0, "PD3", cP)
for k, j in enumerate(G["janelas"] + [dict(nome="furo_ac", box=G["furo_ac"]["box"], peitoril=G["furo_ac"]["peitoril"], topo=G["furo_ac"]["topo"])]):
    for m_, g in enumerate(regiao_no_muro(j["box"])):
        if g.area < 1e-4: continue
        coords = list(g.exterior.coords)
        prisma(f"Parede_peitoril_{j['nome']}_{m_}", coords, 0, j["peitoril"], "T1", cP, classifica=classifica_parede, mat_topo="T1", mat_base="EXT")
        prisma(f"Parede_verga_{j['nome']}_{m_}", coords, j["topo"], H, "T1", cP, classifica=classifica_parede, mat_base="T1", mat_topo="EXT")
        if j["nome"] != "furo_ac":
            minx, miny, maxx, maxy = g.bounds
            if maxx - minx > maxy - miny:
                ym = (miny + maxy) / 2; p0, p1 = (minx, ym), (maxx, ym)
            else:
                xm = (minx + maxx) / 2; p0, p1 = (xm, miny), (xm, maxy)
            painel(f"Vidro_{j['nome']}", p0, p1, 0.006, j["peitoril"] + 0.03, j["topo"] - 0.03, "VIDRO", cP)
            painel(f"Parede_caixilho_{j['nome']}_b", p0, p1, 0.05, j["peitoril"], j["peitoril"] + 0.03, "JN1", cP)
            painel(f"Parede_caixilho_{j['nome']}_t", p0, p1, 0.05, j["topo"] - 0.03, j["topo"], "JN1", cP)
            zm = (j["peitoril"] + j["topo"]) / 2
            painel(f"Parede_caixilho_{j['nome']}_m", p0, p1, 0.04, zm - 0.015, zm + 0.015, "JN1", cP)

# mureta da varanda (fotos de 15/12): alvenaria branca, painel de cobogó 12 × 5 encostado na parede leste,
# peitoril com beiral e rodapé. A tela de proteção das fotos fica fora do modelo (pedido do Gustavo, v11)
pp = G["parapeito"]; x0, y0, x1, y1 = pp["box"]; cb = pp["cobogo"]; pe = pp["peitoril"]
mu = Malha(); REC = 0.01  # o painel fica 1 cm recuado da face da mureta
mu.caixa_planta(x0, y0, x1, y1, 0, cb["z0"], "CB1")
mu.caixa_planta(x0, y0, x1, y1, cb["z1"], pe["z0"], "CB1")
mu.caixa_planta(x0, y0, cb["x0"], y1, cb["z0"], cb["z1"], "CB1")
mu.caixa_planta(x0, y0 - pe["beiral_fora"], x1, y1 + pe["beiral_dentro"], pe["z0"], pe["z1"], "CB1")
yi, yo = y1 - REC, y0  # faces interna e externa do painel (planta)
meio = (cb["passo"] - cb["furo"]) / 2
for r in range(cb["linhas"] + 1):  # faixas horizontais entre as fileiras de furos
    za = cb["z0"] if r == 0 else cb["z0"] + r * cb["passo"] - meio
    zb = cb["z1"] if r == cb["linhas"] else cb["z0"] + r * cb["passo"] + meio
    mu.caixa_planta(cb["x0"], yo, cb["x1"], yi, za, zb, "CB1")
for r in range(cb["linhas"]):
    hz0 = cb["z0"] + r * cb["passo"] + meio; hz1 = hz0 + cb["furo"]
    for c in range(cb["colunas"] + 1):  # montantes entre os furos
        xa = cb["x0"] if c == 0 else cb["x0"] + c * cb["passo"] - meio
        xb = cb["x1"] if c == cb["colunas"] else cb["x0"] + c * cb["passo"] + meio
        if xb - xa > 1e-4: mu.caixa_planta(xa, yo, xb, yi, hz0, hz1, "CB1")
    for c in range(cb["colunas"]):  # base inclinada de cada furo (sobe para fora: aparece clara na foto)
        xa = cb["x0"] + c * cb["passo"] + meio; xb = xa + cb["furo"]
        Yi, Yo = -yi, -yo
        mu.bloco([(xa, Yi, hz0), (xb, Yi, hz0), (xb, Yo, hz0), (xa, Yo, hz0),
                  (xa, Yi, hz0 + 0.004), (xb, Yi, hz0 + 0.004), (xb, Yo, hz0 + 0.03), (xa, Yo, hz0 + 0.03)], "CB1")
mu.caixa_planta(x0, y1, x1, y1 + 0.012, 0, 0.07, "RD")  # rodapé da mureta
mu.objeto("Parapeito_mureta", cP)


# ---------------------------------------------------------------- pisos, soleiras, teto, rodapés
cF = colecao("Pisos")
for k, (x0, y0, x1, y1) in G["comodos"].items():
    caixa(f"Piso_{k}", x0, y0, x1, y1, -0.02, 0, PISO[k]["material"], cF, rot=PISO[k]["direcao_reguas"] == "LO", so_topo=True)
SOLEIRA = {"porta_entrada": "PV1", "porta_cozinha": "PV1", "vao_hall_sala": "PV1", "vao_sala_quarto": "PV1",
           "porta_banheiro": "CR1", "porta_varanda": "PV1"}
for nome, mat_ in SOLEIRA.items():
    for k, g in enumerate(regiao_no_muro(G["aberturas"][nome]["box"])):
        prisma(f"Piso_soleira_{nome}_{k}", list(g.exterior.coords), -0.02, 0, mat_, cF, so_topo=True)

cT = colecao("Teto")
teto = OUT.difference(SHAFT)
prisma("Teto", list(teto.exterior.coords), H, H + 0.02, "TT", cT, so_base=True)

# batentes (desenhados mais abaixo, depois das portas): abertura -> guarnição (largura) e porta de geo.portas
BATENTES = {  # porta None = vão sem folha
    "porta_entrada":   dict(larg=0.05, porta="porta_entrada"),
    "porta_cozinha":   dict(larg=0.05, porta="porta_cozinha"),
    "porta_banheiro":  dict(larg=0.05, porta="porta_banheiro"),
    "porta_varanda":   dict(larg=0.07, porta="porta_varanda"),   # guarnição mais larga, emoldurando a bandeira
    "vao_sala_quarto": dict(larg=0.05, porta=None),
}
cR = colecao("Rodapes")
def _corte(nome, a):  # o rodapé termina na guarnição (batentes acima): alarga o vão ao longo da parede
    x0, y0, x1, y1 = a["box"]; w = BATENTES.get(nome, {}).get("larg", 0)
    return sbox(x0 - w, y0, x1 + w, y1) if x1 - x0 > y1 - y0 else sbox(x0, y0 - w, x1, y1 + w)
cortes = unary_union([_corte(n, a) for n, a in G["aberturas"].items() if a["tipo"] != "vazio"] + [sbox(*G["nicho_estante"]).buffer(0.06)])
for k in ("quarto", "sala", "hall", "varanda"):
    x0, y0, x1, y1 = G["comodos"][k]; e = 0.012
    lados = [((x0, y0), (x1, y0), (0, 1)), ((x1, y0), (x1, y1), (-1, 0)), ((x1, y1), (x0, y1), (0, -1)), ((x0, y1), (x0, y0), (1, 0))]
    for i, (a, b, (nx, ny)) in enumerate(lados):
        seg = LineString([a, b]).difference(cortes)
        for j, s in enumerate([seg] if seg.geom_type == "LineString" else list(getattr(seg, "geoms", []))):
            if s.is_empty or s.length < 0.05: continue
            (ax, ay), (bx, by) = s.coords[0], s.coords[-1]
            painel(f"Rodape_{k}_{i}_{j}", (ax + nx * e / 2, ay + ny * e / 2), (bx + nx * e / 2, by + ny * e / 2), e, 0, 0.07, "RD", cR)

# ---------------------------------------------------------------- portas (com eixo: o site abre e fecha)
# Cada porta tem um "pivô" (vazio) na dobradiça, chamado PortaPivo_<nome>; as peças da folha são filhas dele,
# desenhadas na posição local (folha ao longo de +X, espessura em Y, altura em Z). O pivô fica girado na posição
# aberta da planta. A porta sanfonada (folhas = 2) tem um segundo pivô, PortaPivo_<nome>_b, na junta entre as folhas,
# filho do primeiro. O site gira os pivôs (ver site/app.js; ângulos em planta_geometria.json).
cD = colecao("Portas")
ESP = 0.035
SANFONA_ABERTA = 170.0  # graus que a 2ª folha dobra sobre a 1ª quando a porta está aberta

def pivo(nome, pos, rot_z, pai=None):
    e = bpy.data.objects.new(nome, None); e.empty_display_size = 0.1
    e.location = pos; e.rotation_euler = (0, 0, rot_z); cD.objects.link(e)
    if pai: e.parent = pai
    return e

def dobradicas(mm, x, alt):
    for z in (0.22, alt / 2, alt - 0.25):
        mm.caixa(x - 0.008, x + 0.008, -ESP / 2 - 0.006, ESP / 2 + 0.006, z - 0.045, z + 0.045, "INX")

def folha_varanda(nome, W, alt, vidro, pai, macaneta=None):
    """Folha da varanda (fotos de 15/12): montantes e travessas brancos, vidro em cima, veneziana embaixo."""
    mm = Malha(); e = 0.06 if W < 0.45 else 0.075; h = ESP / 2
    zb, zv0, zm, zv1 = 0.09, 0.86, 0.93, 1.93   # rodapé da folha, fim da veneziana, travessa do meio, topo do vidro
    mm.caixa(0, e, -h, h, 0, alt, "PD3"); mm.caixa(W - e, W, -h, h, 0, alt, "PD3")
    mm.caixa(e, W - e, -h, h, 0, zb, "PD3"); mm.caixa(e, W - e, -h, h, zv0, zm, "PD3"); mm.caixa(e, W - e, -h, h, zv1, alt, "PD3")
    a = math.radians(45); prof, esp = 0.042, 0.007  # palhetas da veneziana inclinadas a 45°
    for k in range(int((zv0 - zb) / 0.04)):
        zc = zb + 0.02 + k * 0.04
        cs = []
        for (du, dw) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            cs.append((du * prof / 2 * math.cos(a) - dw * esp / 2 * math.sin(a), zc + du * prof / 2 * math.sin(a) + dw * esp / 2 * math.cos(a)))
        # base (dw = -1) e topo (dw = +1) na ordem de caixa: (x0,u-),(x1,u-),(x1,u+),(x0,u+)
        (y0_, z0_), (y1_, z1_), (y2_, z2_), (y3_, z3_) = cs
        mm.bloco([(e, y0_, z0_), (W - e, y0_, z0_), (W - e, y1_, z1_), (e, y1_, z1_),
                  (e, y3_, z3_), (W - e, y3_, z3_), (W - e, y2_, z2_), (e, y2_, z2_)], "PD3")
    for z in (zv0 + 0.005, zv1 - 0.015):  # baguetes do vidro
        mm.caixa(e, W - e, -h - 0.004, h + 0.004, z, z + 0.012, "PD3")
    dobradicas(mm, 0, alt)
    if macaneta == "bola":
        macaneta_bola(mm, W - 0.04, h)
    elif macaneta:  # trinco na borda livre da folha dobrável
        mm.caixa(W - 0.05, W - 0.02, -h - 0.025, h + 0.025, 0.98, 1.02, "INX")
    mm.objeto(f"Porta_{nome}", cD, pai)
    v = Malha(); v.caixa(e, W - e, -0.003, 0.003, zm, zv1, vidro); v.objeto(f"Vidro_porta_{nome}", cD, pai)

def macaneta(mm, u, h, mat, z=1.02):
    """Maçaneta de alavanca dos dois lados da folha (espelho redondo, haste e alavanca virada para a dobradiça)
    e o espelho da chave embaixo. Portas internas: alavanca preta (foto 07); entrada: cromada (sem foto de perto)."""
    for s_ in (-1, 1):
        f = lambda d: s_ * (h + d)
        mm.tubo((u, f(0), z), (u, f(0.008), z), 0.025, mat, seg=16, tampa=True)               # espelho
        mm.tubo((u, f(0.006), z), (u, f(0.052), z), 0.007, mat, seg=10, tampa=True)           # haste
        mm.tubo((u + 0.008, f(0.052), z), (u - 0.115, f(0.052), z), 0.008, mat, seg=10, tampa=True)  # alavanca
        mm.tubo((u, f(0), z - 0.085), (u, f(0.005), z - 0.085), 0.015, mat, seg=14, tampa=True)  # espelho da chave
        mm.caixa(u - 0.002, u + 0.002, f(0.005), f(0.0058), z - 0.097, z - 0.077, "ESCURO")    # buraco da chave

def macaneta_bola(mm, u, h, z=1.00):
    """Puxador de bola da folha direita da varanda (foto do drone do quarto), dos dois lados."""
    for s_ in (-1, 1):
        f = lambda d: s_ * (h + d)
        mm.tubo((u, f(0), z), (u, f(0.006), z), 0.02, "CROMO", seg=14, tampa=True)
        mm.tubo((u, f(0.005), z), (u, f(0.035), z), 0.006, "CROMO", seg=10, tampa=True)
        mm.tubo((u, f(0.033), z), (u, f(0.058), z), 0.019, "CROMO", seg=16, tampa=True)

def folha_lisa(nome, W, alt, mat, pai, almofadas):
    mm = Malha(); h = ESP / 2
    mm.caixa(0, W, -h, h, 0, alt, mat)
    if almofadas:  # portas internas com almofadas (fotos 03, 07)
        for z0, z1 in ((0.15, 0.85), (1.05, 1.90)):
            for s_ in (-1, 1):
                mm.caixa(0.12, W - 0.12, s_ * h, s_ * (h + 0.006), z0, z1, mat)
    macaneta(mm, W - 0.065, h, "CROMO" if mat == "PD1" else "PRETO")
    dobradicas(mm, 0, alt)
    mm.objeto(f"Porta_{nome}", cD, pai)

for p in G["portas"]:
    hx, hy = p["dobradica"]; L = p["largura"]; alt = p["altura"]
    pv = pivo(f"PortaPivo_{p['nome']}", (hx, -hy, 0), -math.radians(p["ang_aberta"]))
    if p["material"] == "PD3" and p.get("folhas", 1) == 2:
        W = L / 2
        folha_varanda(p["nome"] + "_a", W, alt, "VIDRO", pv)
        pb = pivo(f"PortaPivo_{p['nome']}_b", (W, 0, 0), -math.radians(SANFONA_ABERTA), pv)
        folha_varanda(p["nome"] + "_b", W, alt, "VIDRO", pb, macaneta=True)
    elif p["material"] == "PD3":
        folha_varanda(p["nome"], L, alt, "VIDRO_FOSCO", pv, macaneta="bola")
    else:
        folha_lisa(p["nome"], L, alt, p["material"], pv, almofadas=p["material"] == "PD2")

# ---------------------------------------------------------------- batentes, guarnições e batedores
# Fotos de 19/12 (drone no quarto, varanda vista de fora, banheiro) e foto 06: portas e o vão sala|quarto têm
# batente forrando a espessura da parede e guarnição (alizar) dos dois lados, na cor da porta. O vão hall|sala
# não tem (foto 08). Cada abertura vira um objeto "Batente_<nome>" com o material da porta: o botão Pintura
# reconhece o nome (porta_<x>) e pinta o batente junto com a folha.
cB_ = colecao("Batentes")
FORRO, PROF_G1, PROF_G2, FAIXA_G1, BATEDOR = 0.004, 0.016, 0.011, 0.032, 0.013

def lado_do_comodo(px, py):
    """Cômodo (ou corredor do prédio) do lado de fora de uma face de parede; devolve o intervalo útil em x e y."""
    q = Point(px, py)
    for k, b in COM.items():
        if b.contains(q): return k, b.bounds
    if py > Y_CORR: return "corredor", (-9, Y_CORR, 9, Y_CORR + 1.6)
    return None, None

def faixa(mm, eixo, u0, u1, d0, d1, z0, z1, mat, sem):
    """Caixa definida no sistema da abertura: u ao longo da parede, d na espessura (coordenada da planta)."""
    if eixo == "x": mm.caixa_planta(u0, min(d0, d1), u1, max(d0, d1), z0, z1, mat, sem)
    else:           mm.caixa_planta(min(d0, d1), u0, max(d0, d1), u1, z0, z1, mat, sem)

for nome, cfg in BATENTES.items():
    a = G["aberturas"][nome]
    regs = sorted(regiao_no_muro(a["box"]), key=lambda g: -g.area)
    if not regs: continue
    bx0, by0, bx1, by1 = regs[0].bounds
    eixo = "x" if bx1 - bx0 > by1 - by0 else "y"         # direção da parede
    u_a, u_b, f_a, f_b = (bx0, bx1, by0, by1) if eixo == "x" else (by0, by1, bx0, bx1)  # vão (u) e as 2 faces (f)
    topo = a["topo"]
    portas_ab = [p for p in G["portas"] if cfg["porta"] and p["nome"].startswith(cfg["porta"])]
    mat = portas_ab[0]["material"] if portas_ab else "PD2"
    alt = max([p["altura"] for p in portas_ab], default=0)
    # faces que encostam na parede ficam de fora (ver Malha.bloco); nomes no sistema da planta
    tras_u = lambda lado: ("O" if lado < 0 else "L") if eixo == "x" else ("N" if lado < 0 else "S")
    tras_f = lambda lado: ("N" if lado < 0 else "S") if eixo == "x" else ("O" if lado < 0 else "L")
    mm = Malha()
    # forro do batente nas duas laterais (rente à parede, 4 mm para dentro do vão) e no alto
    for lado, u in ((-1, u_a), (1, u_b)):
        faixa(mm, eixo, u - lado * FORRO if lado > 0 else u, u if lado > 0 else u + FORRO, f_a, f_b, 0, topo,
              mat, sem=(tras_u(lado), "piso", "topo"))
    z_cab = alt + 0.003 if (alt and "bandeira" not in a) else topo - FORRO  # cabeceira: desce até a folha
    faixa(mm, eixo, u_a + FORRO, u_b - FORRO, f_a, f_b, z_cab, topo, mat, sem=("topo",))
    # batedor: filete onde a folha encosta fechada, do lado contrário ao que ela abre (um por abertura)
    if portas_ab:
        p = portas_ab[0]
        ang = math.radians(p["ang_aberta"])
        abre = (math.cos(ang), math.sin(ang))                 # direção da folha aberta (planta, y para o sul)
        sinal = 1 if -(abre[1] if eixo == "x" else abre[0]) > 0 else -1
        plano = p["dobradica"][1] if eixo == "x" else p["dobradica"][0]
        d0 = plano + sinal * ESP / 2
        d1 = max(min(d0 + sinal * BATEDOR, max(f_a, f_b)), min(f_a, f_b))
        tem_cab = "bandeira" not in a
        for lado, u in ((-1, u_a), (1, u_b)):
            ui = u - lado * FORRO
            faixa(mm, eixo, min(ui, ui - lado * 0.012), max(ui, ui - lado * 0.012), d0, d1, 0, alt - (0.012 if tem_cab else 0), mat, sem=("piso",))
        if tem_cab:
            faixa(mm, eixo, u_a + FORRO, u_b - FORRO, d0, d1, alt - 0.012, z_cab, mat, sem=())
    # guarnição dos dois lados: faixa interna mais alta (16 mm) e externa (11 mm), como um alizar de 2 degraus
    W_G = cfg["larg"]
    for lado_f, f in ((-1, f_a), (1, f_b)):
        px, py = (((u_a + u_b) / 2, f + lado_f * 0.03) if eixo == "x" else (f + lado_f * 0.03, (u_a + u_b) / 2))
        com, bb = lado_do_comodo(px, py)
        if not com: continue
        lim0, lim1 = (bb[0], bb[2]) if eixo == "x" else (bb[1], bb[3])
        costas = tras_f(-lado_f)                          # face de trás, encostada na parede
        for prof, w0, w1 in ((PROF_G1, -FORRO, FAIXA_G1), (PROF_G2, FAIXA_G1, W_G)):
            d0, d1 = f, f + lado_f * prof
            for ua, ub in ((u_a - w1, u_a - w0), (u_b + w0, u_b + w1)):  # montantes (w = distância para fora do vão)
                ua, ub = max(ua, lim0), min(ub, lim1)
                if ub - ua > 0.004: faixa(mm, eixo, ua, ub, d0, d1, 0, topo + w0, mat, sem=(costas, "piso"))
            ua, ub = max(u_a - w1, lim0), min(u_b + w1, lim1)  # travessa de cima
            if topo + w0 < H - 0.01: faixa(mm, eixo, ua, ub, d0, d1, topo + w0, min(topo + w1, H - 0.005), mat, sem=(costas,))
    mm.objeto(f"Batente_{nome}", cB_)

# ---------------------------------------------------------------- marcenaria, bancadas e louças
cM = colecao("Moveis")
mov = {m["rotulo"]: m["box"] for m in G["moveis"] if m["rotulo"]}
tracejados = [m["box"] for m in G["moveis"] if not m["rotulo"]]

# estante do quarto: embutida no nicho da parede oeste, frente (x = 0) virada para o centro do quarto
# (foto 04; vídeo 0:43–0:48). Armário com porta embaixo, 3 vãos abertos e maleiro em cima.
x0, y0, x1, y1 = G["nicho_estante"]
caixa("Movel_estante_armario", x0, y0, x1 - 0.005, y1, 0, 0.80, "MW1", cM)
for z in (1.08, 1.38):
    caixa(f"Movel_estante_prat_{z}", x0, y0, x1 - 0.01, y1, z, z + 0.025, "MW1", cM)
caixa("Movel_estante_maleiro", x0, y0, x1 - 0.005, y1, 1.66, 2.25, "MW1", cM)
caixa("Parede_estante_sobre", x0, y0, x1, y1, 2.25, H, "T1", cP, classifica=classifica_parede)
g = 0.05  # guarnição (moldura) em volta do nicho
caixa("Movel_estante_guarnicao_n", 0, y0 - g, 0.012, y0, 0, 2.25 + g, "MW1", cM)
caixa("Movel_estante_guarnicao_s", 0, y1, 0.012, y1 + g, 0, 2.25 + g, "MW1", cM)
caixa("Movel_estante_guarnicao_t", 0, y0 - g, 0.012, y1 + g, 2.25, 2.25 + g, "MW1", cM)
for nome_, (za, zb) in {"armario": (0.03, 0.77), "maleiro": (1.69, 2.22)}.items():  # frestas das portas
    for ya, yb in ((y0 + 0.02, y0 + 0.024), (y1 - 0.024, y1 - 0.02)):
        caixa(f"Movel_estante_fresta_{nome_}_{ya:.2f}", -0.006, ya, -0.004, yb, za, zb, "ESCURO", cM)
    for zz in (za, zb - 0.004):
        caixa(f"Movel_estante_fresta_{nome_}_h{zz:.2f}", -0.006, y0 + 0.02, -0.004, y1 - 0.02, zz, zz + 0.004, "ESCURO", cM)
# botões (puxador botão) do lado norte das portas do armário e do maleiro (vídeo 0:44–0:46: a porta abre para o sul)
pux = Malha()
for zb in (0.70, 1.75):
    pux.tubo((-0.005, -(y0 + 0.06), zb), (0.010, -(y0 + 0.06), zb), 0.004, "CROMO", seg=8, tampa=True)
    pux.tubo((0.009, -(y0 + 0.06), zb), (0.021, -(y0 + 0.06), zb), 0.011, "CROMO", seg=14, tampa=True)
pux.objeto("Movel_estante_puxador", cM)

# prateleiras da sala (encostadas na parede norte da sala, frente para o sul)
x0, y0, x1, y1 = mov["prateleiras"]
caixa("Movel_prat_sala_lado_o", x0, y0, x0 + 0.02, y1, 0.95, 2.15, "MW1", cM)
caixa("Movel_prat_sala_lado_l", x1 - 0.02, y0, x1, y1, 0.95, 2.15, "MW1", cM)
for z in (0.95, 1.25, 1.55, 1.85, 2.13):
    caixa(f"Movel_prat_sala_{z}", x0, y0, x1, y1, z, z + 0.022, "MW1", cM)

# cozinha: bancada de granito colada na parede oeste, pé na ponta leste, cuba inox, aéreo e prateleirinha
x0, y0, x1, y1 = mov["bancada granito"]
caixa("Movel_bancada_tampo", x0, y0, x1, y1, 0.87, 0.90, "GR1", cM)
caixa("Movel_bancada_espelho", x0, y1 - 0.02, x1, y1, 0.90, 1.00, "GR1", cM)
cilindro("Movel_bancada_pe", x1 - 0.06, y0 + 0.06, 0.022, 0.022, 0, 0.87, "MW1", cM)
caixa("Movel_cuba_inox", 1.22, y1 - 0.38, 1.62, y1 - 0.08, 0.90, 0.903, "INX", cM)  # y1 = parede sul da cozinha
cilindro("Movel_cuba_ralo", 1.42, y1 - 0.23, 0.03, 0.03, 0.903, 0.905, "ESCURO", cM)
caixa("Movel_torneira_cozinha", 1.30, y1 - 0.15, 1.34, y1, 1.06, 1.09, "CROMO", cM)
x0, y0, x1, y1 = mov["armario aereo"]
caixa("Movel_aereo", x0, y0, x1, y1, 1.60, 2.40, "MW1", cM)
caixa("Movel_aereo_aba", x0, y0 - 0.03, x1, y1, 1.56, 1.60, "MW1", cM)
for xs in [x0 + (x1 - x0) * k / 4 for k in (1, 2, 3)]:  # frestas das portas do aéreo
    caixa(f"Movel_aereo_fresta_{xs}", xs, y0 - 0.002, xs + 0.004, y0, 1.62, 2.38, "ESCURO", cM)
pux = Malha()
for k in (1, 3):
    xs = x0 + (x1 - x0) * k / 4
    for xb in (xs - 0.035, xs + 0.039):
        pux.tubo((xb, -y0, 1.80), (xb, -(y0 - 0.014), 1.80), 0.004, "CROMO", seg=8, tampa=True)
        pux.tubo((xb, -(y0 - 0.013), 1.80), (xb, -(y0 - 0.025), 1.80), 0.011, "CROMO", seg=14, tampa=True)
pux.objeto("Movel_aereo_puxadores", cM)
px0, py0, px1, py1 = [b for b in tracejados if abs(b[0] - 1.50) < 1e-6][0]
caixa("Movel_prateleirinha", px0, py0, px1, py1, 1.25, 1.27, "MW1", cM)

# banheiro: box de vidro, pia de mármore, vaso
bx0, by0, bx1, by1 = mov["box"]  # vidro do box na face sul do box
caixa("Box_vidro", bx0 + 0.05, by1 - 0.005, bx1 - 0.05, by1 + 0.005, 0.02, 1.95, "VIDRO", cM)
caixa("Box_trilho", bx0, by1 - 0.02, bx1, by1 + 0.02, 1.95, 1.98, "CROMO", cM)
caixa("Box_soleira", bx0, by1 - 0.03, bx1, by1 + 0.03, 0, 0.02, "MB1", cM)
x0, y0, x1, y1 = mov["pia"]  # bancada encostada na parede sul (a da porta); tampo a 0,88 (trena)
caixa("Movel_pia_tampo", x0, y0, x1, y1, 0.85, 0.88, "MB1", cM)
cilindro("Movel_pia_cuba", (x0 + x1) / 2, (y0 + y1) / 2 - 0.03, 0.15, 0.13, 0.881, 0.883, "LC1", cM)
caixa("Movel_pia_torneira", (x0 + x1) / 2 - 0.02, y1 - 0.10, (x0 + x1) / 2 + 0.02, y1 - 0.02, 0.88, 0.98, "CROMO", cM)
t = G["vaso"]["caixa"]; bx, by = G["vaso"]["bacia"]
lado = 1 if (t[0] + t[2]) / 2 > bx else -1  # caixa acoplada a leste (+1) ou a oeste (-1) da bacia
caixa("Movel_vaso_caixa", t[0], t[1], t[2], t[3], 0.40, 0.80, "LC1", cM)
cilindro("Movel_vaso_bacia", bx + 0.04 * lado, by, 0.22, 0.17, 0, 0.40, "LC1", cM)
cilindro("Movel_vaso_assento", bx + 0.04 * lado, by, 0.23, 0.18, 0.40, 0.43, "LC1", cM)

# varanda: aquecedor a gás e torneira
aq = Malha()  # aquecedor branco com grelhas, duto de alumínio que sobe e sai pela fachada (fotos de 15/12)
dx = G["comodos"]["varanda"][0]  # aquecedor na parede oeste da varanda, perto da fachada (foto 02)
aq.caixa_planta(dx + 0.000, 0.45, dx + 0.120, 0.83, 1.30, 1.88, "LC1")
for z in (1.74, 1.77, 1.80, 1.36, 1.39, 1.42):
    aq.caixa_planta(dx + 0.120, 0.52, dx + 0.125, 0.76, z, z + 0.015, "ESCURO")
aq.caixa_planta(dx + 0.120, 0.70, dx + 0.126, 0.80, 1.50, 1.62, "INX")  # painel / registro
aq.tubo((dx + 0.070, -0.64, 1.88), (dx + 0.070, -0.64, 2.18), 0.05, "INX")
aq.tubo((dx + 0.070, -0.64, 2.18), (dx + 0.100, -0.48, 2.25), 0.05, "INX")
aq.tubo((dx + 0.100, -0.48, 2.25), (dx + 0.150, 0.05, 2.27), 0.05, "INX")
aq.tubo((dx + 0.060, -0.55, 1.30), (dx + 0.060, -0.55, 1.05), 0.012, "CROMO")  # flexível de gás / água
aq.objeto("Movel_aquecedor", cM)

# banheiro: forro rebaixado a 2,30 (trena, 20/12/2026)
if G.get("forro_banheiro"):
    fx0, fy0, fx1, fy1 = G["comodos"]["banheiro"]
    caixa("Teto_forro_banheiro", fx0, fy0, fx1, fy1, G["forro_banheiro"], G["forro_banheiro"] + 0.02, "TT", cT)

# hall: alçapão no teto (aberto/escuro)
ax0, ay0, ax1, ay1 = [b for b in tracejados if abs(b[0] - 0.27) < 1e-6][0]
caixa("Teto_alcapao", ax0, ay0, ax1, ay1, H - 0.004, H - 0.002, "ESCURO", cT)

# ---------------------------------------------------------------- tomadas, ponto de TV e interruptores
# Tudo numa malha só (uma chamada de desenho por material). Medidas de placa 4×2 (padrão brasileiro) e de
# caixa de sobrepor; posições e alturas em planta_geometria.json (tomadas, pontos_tv, interruptores).
NORMAL = {"N": (0, 1), "S": (0, -1), "L": (-1, 0), "O": (1, 0)}  # da parede para dentro do cômodo (planta)

def na_parede(mm, x, y, parede, u0, u1, d0, d1, z0, z1, mat, sem=()):
    """Caixa num sistema da parede: u ao longo dela, d para fora (para dentro do cômodo), z altura."""
    nx, ny = NORMAL[parede]; tx, ty = -ny, nx
    xs = [x + tx * u + nx * d for u in (u0, u1) for d in (d0, d1)]
    ys = [y + ty * u + ny * d for u in (u0, u1) for d in (d0, d1)]
    tr = {"tras": {"N": "N", "S": "S", "L": "L", "O": "O"}[parede]}  # a face de trás encosta na parede
    mm.caixa_planta(min(xs), min(ys), max(xs), max(ys), z0, z1, mat, tuple(tr.get(k, k) for k in sem))

def buracos_tomada(mm, x, y, parede, d, zc):
    """Tomada de 3 pinos (NBR 14136): 2 furos a 19 mm e o terra no meio, um pouco acima; num rebaixo redondo."""
    nx, ny = NORMAL[parede]
    c = (x + nx * d, -(y + ny * d), zc)
    mm.tubo(c, (c[0] + nx * 0.0012, c[1] - ny * 0.0012, zc), 0.019, "PL1", seg=18, tampa=True)
    for u, dz in ((-0.0095, -0.002), (0.0095, -0.002), (0.0, 0.0045)):
        na_parede(mm, x, y, parede, u - 0.0024, u + 0.0024, d + 0.0012, d + 0.0018, zc + dz - 0.0024, zc + dz + 0.0024, "ESCURO", sem=("tras",))

ELE = Malha()
for o in G["tomadas"] + G.get("pontos_tv", []):
    x, y, w, zc = o["x"], o["y"], o["parede"], o.get("z", 0.30)
    tv = o in G.get("pontos_tv", [])
    if o.get("tipo") == "embutida":  # placa 4×2 deitada, rente à parede
        na_parede(ELE, x, y, w, -0.058, 0.058, 0, 0.008, zc - 0.036, zc + 0.036, "PL1", sem=("tras",))
        buracos_tomada(ELE, x, y, w, 0.008, zc)
        continue
    # caixa de sobrepor (7 × 7 × 4,5 cm) apoiada no rodapé ou na parede (IMG_6401, IMG_6402)
    na_parede(ELE, x, y, w, -0.036, 0.036, 0, 0.045, zc - 0.036, zc + 0.036, "PL1", sem=("tras",))
    if tv:  # conector de antena (coaxial)
        nx, ny = NORMAL[w]
        ELE.tubo((x + nx * 0.045, -(y + ny * 0.045), zc), (x + nx * 0.058, -(y + ny * 0.058), zc), 0.0055, "CROMO", seg=12, tampa=True)
    else:
        buracos_tomada(ELE, x, y, w, 0.045, zc)
    if o.get("eletroduto"):  # eletroduto aparente subindo até o aéreo (foto 09)
        nx, ny = NORMAL[w]
        ELE.tubo((x + nx * 0.012, -(y + ny * 0.012), zc + 0.036), (x + nx * 0.012, -(y + ny * 0.012), o["eletroduto"]), 0.011, "PL1", seg=10)
for o in G.get("interruptores", []):  # placa 4×2 em pé, teclas de embutir
    x, y, w, zc = o["x"], o["y"], o["parede"], o.get("z", 1.20)
    pl = "PL2" if o.get("placa") == "bege" else "PL1"
    na_parede(ELE, x, y, w, -0.037, 0.037, 0, 0.009, zc - 0.058, zc + 0.058, pl, sem=("tras",))
    n = o.get("teclas", 1)
    larg = 0.022 if n == 1 else 0.018
    for k in range(n):
        uc = (k - (n - 1) / 2) * 0.021
        na_parede(ELE, x, y, w, uc - larg / 2, uc + larg / 2, 0.009, 0.0135, zc - 0.021, zc + 0.021, "PL1", sem=("tras",))
        na_parede(ELE, x, y, w, uc - 0.002, uc + 0.002, 0.0135, 0.0140, zc + 0.011, zc + 0.015, "ESCURO", sem=("tras",))  # marca da tecla
ELE.objeto("Movel_tomadas_e_interruptores", cM)

# luzes: plafons emissivos, ventilador no quarto e marcadores para o visualizador web
cL = colecao("Luzes")
for i, l in enumerate(G["luzes"]):
    if l["tipo"] == "fan":
        cilindro("Teto_ventilador_haste", l["x"], l["y"], 0.02, 0.02, 2.30, H, "LC1", cL)
        cilindro("Teto_ventilador_corpo", l["x"], l["y"], 0.11, 0.11, 2.20, 2.32, "LC1", cL)
        cilindro("Teto_ventilador_luz", l["x"], l["y"], 0.09, 0.09, 2.17, 2.20, "LUZ", cL)
        for k in range(3):
            a = 2 * math.pi * k / 3
            painel(f"Teto_ventilador_pa_{k}", (l["x"] + 0.1 * math.cos(a), l["y"] + 0.1 * math.sin(a)),
                   (l["x"] + 0.62 * math.cos(a), l["y"] + 0.62 * math.sin(a)), 0.11, 2.27, 2.28, "LC1", cL)
        zl = 2.15
    else:
        cilindro(f"Teto_plafon_{i}", l["x"], l["y"], 0.15, 0.15, H - 0.06, H, "LUZ", cL)
        zl = H - 0.12
    e = bpy.data.objects.new(f"Luz_{i}", None); e.location = (l["x"], -l["y"], zl); cL.objects.link(e)

# ---------------------------------------------------------------- entorno: corredor do prédio, vão técnico e árvores
cE = colecao("Entorno")
yc = G["externo"][3]
caixa("Entorno_corredor_piso", -2.5, yc, 5.0, yc + 1.6, -0.02, 0, "CORRP", cE, so_topo=True)
caixa("Entorno_corredor_parede", -2.5, yc + 1.6, 5.0, yc + 1.7, 0, H, "CORR", cE)
caixa("Entorno_corredor_teto", -2.5, yc, 5.0, yc + 1.6, H, H + 0.02, "TT", cE, so_base=True)
sx0, sy0, sx1, sy1 = G["vao_tecnico"]
caixa("Entorno_vao_tecnico_fundo", sx1, sy0 - 0.15, sx1 + 0.1, sy1 + 0.15, -1.0, H + 0.6, "EXT", cE)
caixa("Entorno_condensadora", sx0 + 0.05, sy0 + 0.40, sx1 - 0.03, sy0 + 1.10, 1.0, 1.55, "LC1", cE)
# vista da varanda: 3 camadas de árvores pintadas (scripts/paisagem.py), com recorte (alpha) e emissão.
# O site troca o material por um "sem luz" (MeshBasicMaterial), para as cores saírem como pintadas.
import paisagem  # noqa: E402
fundos = []
for nome, (yp, ax0, ax1, az0, az1, _, _) in paisagem.CAMADAS.items():
    cod = f"ARVORES_{nome.upper()}"
    m = bpy.data.materials.new(cod); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]; tn = m.node_tree.nodes.new("ShaderNodeTexImage")
    tn.image = bpy.data.images.load(TEX[cod]); tn.image.pack()
    m.node_tree.links.new(tn.outputs["Color"], b.inputs["Base Color"]); m.node_tree.links.new(tn.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 1.0
    gt = m.node_tree.nodes.new("ShaderNodeMath"); gt.operation = "GREATER_THAN"; gt.inputs[1].default_value = 0.5
    m.node_tree.links.new(tn.outputs["Alpha"], gt.inputs[0]); m.node_tree.links.new(gt.outputs[0], b.inputs["Alpha"])
    m.surface_render_method = "DITHERED"
    me = bpy.data.meshes.new(f"Fundo_arvores_{nome}")
    me.from_pydata([(ax0, -yp, az0), (ax1, -yp, az0), (ax1, -yp, az1), (ax0, -yp, az1)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name="UV")
    for li, (u, v) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]): uv.data[li].uv = (u, v)
    me.materials.append(m)
    ob = bpy.data.objects.new(f"Fundo_arvores_{nome}", me); cE.objects.link(ob); fundos.append(ob)

# ---------------------------------------------------------------- luz e câmera do .blend (o site usa a própria iluminação)
sol = bpy.data.lights.new("Sol", "SUN"); sol.energy = 3.0
so = bpy.data.objects.new("Sol", sol); so.rotation_euler = (math.radians(55), 0, math.radians(180)); colecao("Apoio").objects.link(so)
cam = bpy.data.cameras.new("Camera"); cam.lens = 16
co = bpy.data.objects.new("Camera", cam); co.location = (0.45, -10.2, 1.65); co.rotation_euler = (math.radians(90), 0, 0)
colecao("Apoio").objects.link(co); cena.camera = co
w = bpy.data.worlds.new("Mundo"); w.use_nodes = True; w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.75, 0.85, 0.95, 1); cena.world = w

# ---------------------------------------------------------------- luz "assada" (bake) nos vértices
# Dia: só a luz do céu, que entra pelas aberturas reais (varanda/cobogó, janelas) com rebatimentos.
# Noite: só os plafons e a luz do ventilador. O sol entra em tempo real no site (sombras dinâmicas).
# Resultado: irradiância (sem a cor do material) em dois atributos de cor por vértice:
#   "DIA"  -> COLOR_0 no glTF     "_NOITE" -> atributo extra (_noite no three.js)
# O site usa esses valores só na luz indireta (ver site/app.js).
import bmesh
import numpy as np

BAKE_PASSO = float(os.environ.get("BAKE_PASSO", "0.12"))      # tamanho máx. de aresta (m) = resolução da luz
BAKE_AMOSTRAS = int(os.environ.get("BAKE_AMOSTRAS", "256"))
BAKE_SUAVIZAR = int(os.environ.get("BAKE_SUAVIZAR", "6"))     # passadas de média com os vizinhos (tira o ruído)
SEM_BAKE = ("Fundo", "Vidro", "Box_vidro", "Teto_plafon", "Teto_ventilador_luz", "Movel_tomada")

def subdividir(ob, L):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for _ in range(10):
        longas = [e for e in bm.edges if e.calc_length() > L]
        if not longas: break
        bmesh.ops.subdivide_edges(bm, edges=longas, cuts=1, use_grid_fill=True)
    bm.to_mesh(ob.data); bm.free()

alvos = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith(SEM_BAKE)]
for o in alvos:
    subdividir(o, BAKE_PASSO)
    for nome in ("DIA", "_NOITE"):
        o.data.color_attributes.new(nome, "FLOAT_COLOR", "POINT")

cena.render.engine = "CYCLES"; cena.cycles.device = "CPU"
cena.cycles.samples = BAKE_AMOSTRAS; cena.cycles.max_bounces = 6; cena.cycles.diffuse_bounces = 4
cena.render.bake.target = "VERTEX_COLORS"
luz_mat = _mats["LUZ"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]

def assar(attr):
    for o in alvos:
        o.data.color_attributes.active_color = o.data.color_attributes[attr]
    bpy.ops.object.select_all(action="DESELECT")
    for o in alvos: o.select_set(True)
    bpy.context.view_layer.objects.active = alvos[0]
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")

# lajes provisórias (só para o cálculo): sem elas a luz do céu vaza por baixo do piso e por cima do teto
cB = colecao("Bake_tmp")
lajes = [caixa("Bake_contrapiso", -3, -3, 6, 13, -0.40, -0.03, "EXT", cB),
         caixa("Bake_laje", G["externo"][0] - 0.45, G["externo"][1] - 0.05, G["externo"][2] + 0.10, G["externo"][3] + 0.02, H + 0.03, H + 0.40, "EXT", cB)]
bg = w.node_tree.nodes["Background"]
# dia: céu claro, sem sol, sem o painel de árvores (ele bloquearia o céu da fachada)
for f_ in fundos: f_.hide_render = True
so.hide_render = True; luz_mat.default_value = 0.0
bg.inputs["Color"].default_value = (0.82, 0.90, 1.0, 1); bg.inputs["Strength"].default_value = 1.0
assar("DIA")
# noite: céu apagado, lâmpadas nos pontos de luz
bg.inputs["Strength"].default_value = 0.0
lamps = []
for e in [o for o in bpy.data.objects if o.name.startswith("Luz_")]:
    ld = bpy.data.lights.new(e.name + "_lamp", "POINT"); ld.energy = 45; ld.color = (1.0, 0.86, 0.68); ld.shadow_soft_size = 0.15
    lo = bpy.data.objects.new(e.name + "_lamp", ld); lo.location = e.location; colecao("Apoio").objects.link(lo); lamps.append(lo)
assar("_NOITE")
for lo in lamps: bpy.data.objects.remove(lo)
for ob_ in lajes: bpy.data.objects.remove(ob_)
for f_ in fundos: f_.hide_render = False
so.hide_render = False; luz_mat.default_value = EXTRA["LUZ"]["emissao"]
bg.inputs["Color"].default_value = (0.75, 0.85, 0.95, 1); bg.inputs["Strength"].default_value = 1.0

def suavizar(attr, passadas):
    """Média com os vértices vizinhos (arestas): remove o ruído da amostragem do Cycles."""
    for o in alvos:
        me = o.data; nv = len(me.vertices)
        e = np.empty(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", e); e = e.reshape(-1, 2)
        at = me.color_attributes[attr]; c = np.empty(nv * 4, np.float32); at.data.foreach_get("color", c); c = c.reshape(-1, 4)
        grau = np.bincount(e.ravel(), minlength=nv).astype(np.float32)[:, None]; grau[grau == 0] = 1
        for _ in range(passadas):
            s = np.zeros_like(c); np.add.at(s, e[:, 0], c[e[:, 1]]); np.add.at(s, e[:, 1], c[e[:, 0]])
            c = 0.4 * c + 0.6 * s / grau
        at.data.foreach_set("color", c.ravel())

def normalizar(attr, piso, a=40.0):
    """Exposição global: p98 -> 1, curva log (adaptação do olho) e um mínimo (luz ambiente)."""
    suavizar(attr, BAKE_SUAVIZAR)
    lum = []
    for o in alvos:
        c = np.empty(len(o.data.vertices) * 4, np.float32); o.data.color_attributes[attr].data.foreach_get("color", c)
        lum.append(c.reshape(-1, 4)[:, :3].mean(1))
    ref = float(np.percentile(np.concatenate(lum), 98)) or 1.0
    for o in alvos:
        at = o.data.color_attributes[attr]
        c = np.empty(len(o.data.vertices) * 4, np.float32); at.data.foreach_get("color", c); c = c.reshape(-1, 4)
        x = np.clip(c[:, :3] / ref, 0, None)
        c[:, :3] = np.clip(piso + (1 - piso) * np.log1p(a * x) / np.log1p(a), 0, 1.0); c[:, 3] = 1
        at.data.foreach_set("color", c.ravel())
    return ref
ref_dia = normalizar("DIA", 0.30); ref_noite = normalizar("_NOITE", 0.10)
for o in alvos:
    o.data.color_attributes.active_color = o.data.color_attributes["DIA"]
n_v = sum(len(o.data.vertices) for o in alvos)
print(f"bake: {len(alvos)} objetos, {n_v} vértices, passo {BAKE_PASSO} m, {BAKE_AMOSTRAS} amostras, {BAKE_SUAVIZAR} suavizações (ref dia {ref_dia:.3f}, noite {ref_noite:.3f})")

# ---------------------------------------------------------------- exportar
blend = os.path.join(SAI, "apartamento.blend"); glb = os.path.join(SAI, "apartamento.glb")
bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
# texturas em WebP; as malhas são comprimidas depois com meshopt (o bpy do PyPI não traz Draco nem meshopt)
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_yup=True, export_apply=True,
                          export_lights=False, export_cameras=False, use_selection=False,
                          export_image_format="WEBP", export_image_quality=85,
                          export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_attributes=True)  # COLOR_0 = luz do dia; _NOITE = noite
destino = os.path.join(WEB, "apartamento.glb")
try:  # EXT_meshopt_compression via gltf-transform (Node.js); o site decodifica com o MeshoptDecoder do three.js
    subprocess.run(["npx", "--yes", "@gltf-transform/cli@4.5.1", "meshopt", glb, destino, "--level", "medium"],
                   check=True, capture_output=True, text=True)
except (OSError, subprocess.CalledProcessError) as e:
    print("AVISO: compressão meshopt falhou; copiando o .glb sem comprimir as malhas.", getattr(e, "stderr", e))
    shutil.copy(glb, destino)
for j in ("planta_geometria.json", "planta_materiais.json"): shutil.copy(os.path.join(ENT, j), os.path.join(WEB, j))
n_obj = len([o for o in bpy.data.objects if o.type == "MESH"])
print(f"modelo 3D: {n_obj} malhas · .glb {os.path.getsize(glb) / 1e3:.0f} KB · site {os.path.getsize(destino) / 1e3:.0f} KB · {blend}")
