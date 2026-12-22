"""Gera a biblioteca de objetos do Gustavo (móveis e decoração que vão para o apartamento), no Blender (bpy).

Fonte: fotos em referencias/objetos/ (medidas estimadas; ver docs/objetos.md).
Saída: modelo3d/objetos/
  objetos.blend            todos os objetos, um por coleção, lado a lado
  <id>.glb                 um arquivo por item, com a origem no ponto de encaixe
  previews/<id>.png        render de cada item (Cycles) e catalogo.png
  texturas/                texturas tiradas das fotos (perspectiva corrigida) ou desenhadas
  objetos.json             medidas e origem de cada item

Uso:    pip install -r scripts/requirements-3d.txt && python scripts/gerar_objetos.py
        SEM_RENDER=1 pula os previews (mais rápido); PREVIEWS=id1,id2 renderiza só os previews desses itens.

Convenção (Blender, Z para cima; no glTF/three.js: x = x, y = altura, z = -Y do Blender):
  - Objetos de PAREDE: origem no centro da face de trás (y = 0, encostada na parede); a frente olha para -Y.
  - Objetos de PISO: origem no piso (z = 0), centrada em X; a face que vai na parede fica em y = 0 e o
    objeto cresce para -Y. A cadeira (solta no ambiente) tem a origem no centro da base, com a frente para -Y.
Os objetos NÃO entram no apartamento: isso é feito depois, no gerar_modelo_3d.py.
"""
import json, math, os, sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
REF = os.path.join(RAIZ, "referencias", "objetos")
SAI = os.path.join(RAIZ, "modelo3d", "objetos")
TEXD = os.path.join(SAI, "texturas")
PREV = os.path.join(SAI, "previews")
for d in (SAI, TEXD, PREV): os.makedirs(d, exist_ok=True)
FONTE = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
SEM_RENDER = os.environ.get("SEM_RENDER") == "1"
SO_PREVIEWS = set(filter(None, os.environ.get("PREVIEWS", "").split(",")))  # PREVIEWS=id1,id2 renderiza só esses

bpy.ops.wm.read_factory_settings(use_empty=True)
cena = bpy.context.scene
cena.unit_settings.system = "METRIC"
rng = np.random.default_rng(7)

# ================================================================ texturas
def retificar(arq, quad, w, h):
    """Corrige a perspectiva: quad = cantos (sup-esq, sup-dir, inf-dir, inf-esq) na foto -> retângulo w × h."""
    im = Image.open(os.path.join(REF, arq)).convert("RGB")
    a, b, c, d = quad
    return im.transform((w, h), Image.QUAD, a + d + c + b, Image.BICUBIC)

def balanco_branco(im, caixa, alvo):
    """Escala os canais para que a região `caixa` (o passe-partout branco) fique com a cor `alvo`."""
    a = np.asarray(im).astype(np.float32)
    x0, y0, x1, y1 = caixa
    m = a[y0:y1, x0:x1].reshape(-1, 3).mean(0)
    return Image.fromarray(np.clip(a * (np.array(alvo, np.float32) / m), 0, 255).astype(np.uint8))

def salvar(im, nome, q=92):
    p = os.path.join(TEXD, nome)
    if nome.endswith(".jpg"): im.convert("RGB").save(p, quality=q)
    else: im.save(p)
    return p

def rgb(h):
    h = h.lstrip("#"); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def madeira_arr(w, h, base, escuro, veio=1.0, ripas=0, seed=0):
    """Madeira procedural (numpy): veios ondulados ao longo de x e, opcionalmente, ripas (butcher block)."""
    r = np.random.default_rng(seed)
    y = np.arange(h, dtype=np.float32)[:, None]; x = np.arange(w, dtype=np.float32)[None, :]
    n = np.zeros((h, w), np.float32)
    for _ in range(7):
        f = r.uniform(0.02, 0.12) * veio; ph = r.uniform(0, 6.28); amp = r.uniform(3, 18); fx = r.uniform(0.002, 0.01)
        n += np.sin((y + amp * np.sin(x * fx + ph)) * f + ph)
    n += r.normal(0, 0.6, (h, w)).astype(np.float32)
    n = (n - n.min()) / (n.max() - n.min())
    t = n ** 1.6 * 0.75
    if ripas:
        alt = h / ripas; faixa = (y // alt).astype(int).clip(0, ripas - 1)
        tom = r.uniform(-0.12, 0.12, ripas)[faixa]
        junta = (np.abs((y % alt)) < 1.5).astype(np.float32) * 0.35
        t = np.clip(t + tom + junta, 0, 1)
    b = np.array(rgb(base), np.float32); e = np.array(rgb(escuro), np.float32)
    return (b * (1 - t[..., None]) + e * t[..., None]).clip(0, 255).astype(np.uint8)

def tex_madeira(nome, base, escuro, tam=1024, **kw):
    return salvar(Image.fromarray(madeira_arr(tam, tam, base, escuro, **kw)), nome)

# --- quadros: a imagem de dentro da moldura (passe-partout + obra) sai da própria foto
def tex_gravura(nome, quad):
    g = retificar("01_quadros_gravuras_coloridas.jpg", quad, 500, 700).crop((24, 24, 476, 676))
    g = balanco_branco(g, (8, 8, 40, 640), (238, 236, 230))
    g = g.resize((904, 1304), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 60, 2))
    return salvar(g, nome)

def tex_foto_pb(nome, quad):
    g = retificar("03_quadros_pb.jpg", quad, 600, 600).crop((16, 16, 584, 584)).convert("L").convert("RGB")
    g = balanco_branco(g, (8, 8, 36, 560), (240, 240, 240))
    g = g.resize((1136, 1136), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 50, 2))
    return salvar(g, nome)

# --- placas: redesenhadas (a foto está tremida); texto e proporções medidos na foto 05
def tex_placa(nome, linhas, cor_txt, larg_ref, centros):
    W, H = 1200, 900
    im = Image.new("RGB", (W, H), rgb("#16171B")); dr = ImageDraw.Draw(im)
    cor = rgb(cor_txt); m = 34; esp = 18; r = 78
    # moldura com cantos côncavos (estilo placa de rua) e um ponto em cada canto
    for (cx, cy, sx, sy) in ((m, m, 1, 1), (W - m, m, -1, 1), (W - m, H - m, -1, -1), (m, H - m, 1, -1)):
        dr.ellipse((cx + sx * 22 - 16, cy + sy * 22 - 16, cx + sx * 22 + 16, cy + sy * 22 + 16), fill=cor)
    mask = Image.new("L", (W, H), 0); dm = ImageDraw.Draw(mask)
    dm.rectangle((m, m, W - m, H - m), fill=255)
    for (cx, cy) in ((m, m), (W - m, m), (W - m, H - m), (m, H - m)):
        dm.ellipse((cx - r, cy - r, cx + r, cy + r), fill=0)
    mi = Image.new("L", (W, H), 0); di = ImageDraw.Draw(mi)
    di.rectangle((m + esp, m + esp, W - m - esp, H - m - esp), fill=255)
    for (cx, cy) in ((m, m), (W - m, m), (W - m, H - m), (m, H - m)):
        di.ellipse((cx - r - esp, cy - r - esp, cx + r + esp, cy + r + esp), fill=0)
    borda = Image.fromarray(np.clip(np.asarray(mask, np.int16) - np.asarray(mi, np.int16), 0, 255).astype(np.uint8))
    im.paste(Image.new("RGB", (W, H), cor), (0, 0), borda)
    # texto: tamanho ajustado para a linha de referência ter a largura medida
    ref_txt, ref_w = larg_ref
    tam = 100
    while ImageFont.truetype(FONTE, tam).getlength(ref_txt) < ref_w: tam += 2
    f = ImageFont.truetype(FONTE, tam)
    for txt, cy in zip(linhas, centros):
        dr.text((W / 2, cy), txt, font=f, fill=cor, anchor="mm")
    return salvar(im.filter(ImageFilter.GaussianBlur(0.6)), nome)

# --- remo: desenho da face (madeira, pá branca com filetes cobre, chevron colorido, ponta de madeira)
L_REMO = 1.20; LARG_TEX = 0.15
def meia_larg(t):
    """Meia largura do remo (m) na distância t (m) a partir da ponta do cabo. Proporções da foto 02."""
    if t < 0.034: return 0.034 * math.sqrt(max(0.0, 1 - ((0.034 - t) / 0.034) ** 2))
    if t < 0.064: s = (t - 0.034) / 0.03; return 0.034 - (0.034 - 0.0135) * (0.5 - 0.5 * math.cos(math.pi * s))
    if t < 0.70: return 0.0135
    if t < 0.79: s = (t - 0.70) / 0.09; return 0.0135 + (0.029 - 0.0135) * (0.5 - 0.5 * math.cos(math.pi * s))
    if t < 0.98: s = (t - 0.79) / 0.19; return 0.029 + (0.0655 - 0.029) * math.sin(math.pi / 2 * s)
    if t < 1.143: return 0.0655
    s = (t - 1.143) / 0.057; return 0.0655 * max(0.0, 1 - s ** 4) ** 0.25

def tex_remo(nome, cor_chevron, faixas, seed):
    W, H = 4096, 512
    def P(t, w): return (t * W / L_REMO, (LARG_TEX / 2 - w) * H / LARG_TEX)
    base = Image.fromarray(madeira_arr(W, H, "#C4732F", "#8A461A", veio=0.6, seed=seed)).convert("RGBA")
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    e = 0.0655; k = (LARG_TEX / 2) / e  # estende as linhas inclinadas até a borda da textura
    def chev(t_borda, t_centro, lado):  # ponto da linha do chevron na borda da textura
        return P(t_centro + (t_borda - t_centro) * k, lado * LARG_TEX / 2)
    branco = (242, 240, 234, 255); cc = rgb(cor_chevron) + (255,)
    # pá branca a partir da linha inclinada da garganta
    d.polygon([P(0.758, LARG_TEX / 2), P(1.3, LARG_TEX / 2), P(1.3, -LARG_TEX / 2), P(0.79, -LARG_TEX / 2)], fill=branco)
    # chevron colorido e a ponta de madeira (transparente = mostra a madeira)
    d.polygon([P(0.94, 0), chev(1.0, 0.94, 1), chev(1.144, 1.09, 1), P(1.09, 0), chev(1.144, 1.09, -1), chev(1.0, 0.94, -1)], fill=cc)
    d.polygon([P(1.09, 0), chev(1.144, 1.09, 1), P(1.3, LARG_TEX / 2), P(1.3, -LARG_TEX / 2), chev(1.144, 1.09, -1)], fill=(0, 0, 0, 0))
    # filetes cor de cobre
    cobre = (176, 112, 82, 255); lw = 7
    d.line([P(0.775, 0), P(0.94, 0)], fill=cobre, width=lw)
    d.line([P(0.94, 0), P(0.888, e)], fill=cobre, width=lw)
    d.line([P(0.94, 0), P(0.888, -e)], fill=cobre, width=lw)
    # anéis pintados no cabo
    t = 0.47
    for cor, larg in faixas:
        d.rectangle([P(t, LARG_TEX / 2), P(t + larg, -LARG_TEX / 2)], fill=rgb(cor) + (255,)); t += larg
    # corda (sisal) enrolada junto à empunhadura
    sisal = (205, 184, 140, 255)
    d.rectangle([P(0.064, LARG_TEX / 2), P(0.098, -LARG_TEX / 2)], fill=sisal)
    for i in range(14):
        x0 = 0.064 + i * 0.0025
        d.line([P(x0, 0.02), P(x0 + 0.004, -0.02)], fill=(160, 138, 98, 255), width=3)
    base.alpha_composite(ov)
    return salvar(base.convert("RGB"), nome)

def tex_listras(nome):
    """Edredom branco com listras finas cinza-azuladas: 1 período = 1 tile (escala na UV)."""
    W, H = 512, 64
    im = Image.new("RGB", (W, H), rgb("#F1EFEA")); d = ImageDraw.Draw(im)
    d.rectangle((250, 0, 262, H), fill=rgb("#5D6470"))
    return salvar(im.filter(ImageFilter.GaussianBlur(1.2)), nome)

def tex_tela(nome):
    """Tela (mesh) do encosto: trama fina escura."""
    W = 256; a = np.full((W, W, 3), 40, np.uint8)
    yy, xx = np.mgrid[0:W, 0:W]
    a[((xx // 4 + yy // 4) % 2) == 0] = 58
    a[(yy % 16) < 2] = 28
    return salvar(Image.fromarray(a), nome)

# ================================================================ materiais
def lin(h):
    c = [v / 255 for v in rgb(h)]
    return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c] + [1.0]

_mats = {}
def M(nome, hex_, rug=0.6, metal=0.0, tex=None, emissao=0.0):
    if nome in _mats: return _mats[nome]
    m = bpy.data.materials.new(nome); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(hex_)
    b.inputs["Roughness"].default_value = rug
    b.inputs["Metallic"].default_value = metal
    if tex:
        img = bpy.data.images.load(tex); img.pack()
        tn = m.node_tree.nodes.new("ShaderNodeTexImage"); tn.image = img
        m.node_tree.links.new(tn.outputs["Color"], b.inputs["Base Color"])
    if emissao:
        b.inputs["Emission Color"].default_value = lin(hex_); b.inputs["Emission Strength"].default_value = emissao
    m.diffuse_color = lin(hex_)
    _mats[nome] = m
    return m

# ================================================================ geometria
COL = None  # coleção do item em construção

def uv_caixa(s=1.0):
    def f(co, n):
        if abs(n.z) >= max(abs(n.x), abs(n.y)): return co.x / s, co.y / s
        if abs(n.x) > abs(n.y): return co.y / s, co.z / s
        return co.x / s, co.z / s
    return f

def uv_frente(x0, x1, z0, z1):
    return lambda co, n: ((co.x - x0) / (x1 - x0), (co.z - z0) / (z1 - z0))

def _ob(nome, bm, mat, pai, bev=0.0, seg=3, uvf=None, liso=True, angulo=35):
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    uv = me.uv_layers.new(name="UV"); f = uvf or uv_caixa(1.0)
    for p in me.polygons:
        for li in p.loop_indices:
            uv.data[li].uv = f(me.vertices[me.loops[li].vertex_index].co, p.normal)
    if liso:
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angulo))
    ob = bpy.data.objects.new(nome, me); COL.objects.link(ob); ob.parent = pai
    if bev:
        b = ob.modifiers.new("Chanfro", "BEVEL"); b.width = bev; b.segments = seg
        b.limit_method = "ANGLE"; b.harden_normals = liso
    return ob

def caixa(nome, x0, x1, y0, y1, z0, z1, mat, pai, bev=0.0, seg=3, uvf=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((x0 + (v.co.x + 0.5) * (x1 - x0), y0 + (v.co.y + 0.5) * (y1 - y0), z0 + (v.co.z + 0.5) * (z1 - z0)))
    return _ob(nome, bm, mat, pai, bev, seg, uvf)

def cil(nome, centro, r, comp, mat, pai, eixo=(0, 0, 1), r2=None, seg=32, bev=0.0, seg_bev=2):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=comp)
    rot = Vector((0, 0, 1)).rotation_difference(Vector(eixo).normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(centro)) @ rot, verts=bm.verts)
    return _ob(nome, bm, mat, pai, bev, seg_bev)

def hexa(nome, pts, mat, pai, bev=0.0, seg=3):
    """Sólido de 8 vértices: 4 de baixo (anti-horário visto de cima) e os 4 de cima correspondentes."""
    bm = bmesh.new(); v = [bm.verts.new(p) for p in pts]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _ob(nome, bm, mat, pai, bev, seg)

def tubo(nome, pts, r, mat, pai):
    """Tubo liso (NURBS) passando pelos pontos, convertido em malha."""
    cu = bpy.data.curves.new(nome, "CURVE"); cu.dimensions = "3D"
    cu.bevel_depth = r; cu.bevel_resolution = 4; cu.use_fill_caps = True; cu.resolution_u = 16
    sp = cu.splines.new("NURBS"); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (*p, 1)
    sp.use_endpoint_u = True; sp.order_u = min(4, len(pts))
    tmp = bpy.data.objects.new("tmp", cu); COL.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp); bpy.data.curves.remove(cu)
    me.name = nome; me.materials.clear(); me.materials.append(mat); me.shade_smooth()
    me.uv_layers.new(name="UV")
    ob = bpy.data.objects.new(nome, me); COL.objects.link(ob); ob.parent = pai
    return ob

def raiz(nome, pai=None):
    e = bpy.data.objects.new(nome, None); e.empty_display_size = 0.1
    COL.objects.link(e); e.parent = pai
    return e

ITENS = []
def item(id_, nome, tipo, fn, **extra):
    """extra: categoria, apoiavel, luz (ver objetos_genericos.py). `fn` pode devolver mais campos (ex.: luz)."""
    global COL
    COL = bpy.data.collections.new(id_); cena.collection.children.link(COL)
    r = raiz(id_)
    extra = {"categoria": "gustavo", **extra}
    extra.update(fn(r) or {})
    ITENS.append(dict(id=id_, nome=nome, tipo=tipo, raiz=r, col=COL, extra=extra))

# ================================================================ 1. quadros com gravuras coloridas (par, um sobre o outro)
def moldura(prefixo, pai, L, A, barra, prof, mat_mold, tex, mat_nome):
    x, z = L / 2, A / 2
    caixa(f"{prefixo}_moldura_sup", -x, x, -prof, 0, z - barra, z, mat_mold, pai, bev=0.002)
    caixa(f"{prefixo}_moldura_inf", -x, x, -prof, 0, -z, -z + barra, mat_mold, pai, bev=0.002)
    caixa(f"{prefixo}_moldura_esq", -x, -x + barra, -prof, 0, -z + barra, z - barra, mat_mold, pai, bev=0.002)
    caixa(f"{prefixo}_moldura_dir", x - barra, x, -prof, 0, -z + barra, z - barra, mat_mold, pai, bev=0.002)
    xi, zi = x - barra, z - barra
    caixa(f"{prefixo}_imagem", -xi, xi, -prof * 0.45, -0.003, -zi, zi, M(mat_nome, "#EEEEEE", 0.55, tex=tex), pai,
          uvf=uv_frente(-xi, xi, -zi, zi))

def quadros_gravuras(r):
    nogueira = M("Moldura_nogueira", "#5B3B27", 0.55, tex=tex_madeira("moldura_nogueira.jpg", "#5E3D28", "#36210F", veio=1.4, seed=3))
    L, A, gap = 0.50, 0.70, 0.06
    t1 = tex_gravura("gravura_1.jpg", ((213, 125), (662, 133), (660, 755), (217, 755)))
    t2 = tex_gravura("gravura_2.jpg", ((220, 812), (668, 822), (660, 1452), (206, 1452)))
    for i, (tex, dz) in enumerate(((t1, (A + gap) / 2), (t2, -(A + gap) / 2)), 1):
        p = raiz(f"quadro_gravura_{i}", r); p.location.z = dz
        moldura(f"Gravura{i}", p, L, A, 0.022, 0.028, nogueira, tex, f"Gravura_{i}")

# ================================================================ 2. remos (verde e azul)
def remo(nome, pai, tex):
    n = 240
    ts = [L_REMO * i / n for i in range(n + 1)]
    sup = [(t, meia_larg(t)) for t in ts if meia_larg(t) > 1e-4]
    contorno = [(0.0, 0.0)] + sup + [(L_REMO, 0.0)] + [(t, -w) for t, w in reversed(sup)]
    def esp(t):  # espessura: cabo 24 mm, pá 12 mm
        if t < 0.70: return 0.024
        if t > 0.86: return 0.012
        return 0.024 - 0.012 * (t - 0.70) / 0.16
    bm = bmesh.new(); fr, tr = [], []
    for t, w in contorno:
        e = esp(t); yc = -0.016
        fr.append(bm.verts.new((t - L_REMO / 2, yc - e / 2, w)))
        tr.append(bm.verts.new((t - L_REMO / 2, yc + e / 2, w)))
    bm.faces.new(fr); bm.faces.new(tr[::-1])
    k = len(fr)
    for i in range(k):
        j = (i + 1) % k; bm.faces.new((fr[i], fr[j], tr[j], tr[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    mat = M(f"{nome}_mat", "#C4732F", 0.45, tex=tex)
    uvf = lambda co, nrm: ((co.x + L_REMO / 2) / L_REMO, (co.z + LARG_TEX / 2) / LARG_TEX)
    ob = _ob(nome, bm, mat, pai, bev=0.0045, seg=3, uvf=uvf, angulo=60)
    ob.modifiers["Chanfro"].use_clamp_overlap = True
    # dois suportes discretos na parede
    for x in (-0.30, 0.30):
        caixa(f"{nome}_suporte_{'e' if x < 0 else 'd'}", x - 0.01, x + 0.01, -0.006, 0, -0.03, -0.012, M("Suporte_metal", "#8C8C8C", 0.4, 0.8), pai)

def remos(r):
    tv = tex_remo("remo_verde.jpg", "#7EA63A", [("#F2F0EA", 0.004), ("#7EA63A", 0.010), ("#F2F0EA", 0.004)], seed=11)
    ta = tex_remo("remo_azul.jpg", "#141A3A", [("#141A3A", 0.006), ("#F2F0EA", 0.006), ("#141A3A", 0.006)], seed=12)
    v = raiz("remo_verde", r); v.location.z = 0.125
    remo("Remo_verde", v, tv)
    a = raiz("remo_azul", r); a.location.z = -0.125; a.rotation_euler.y = math.pi  # cabo para a direita
    remo("Remo_azul", a, ta)

# ================================================================ 3. quadros preto e branco (lado a lado)
def quadros_pb(r):
    carvalho = M("Moldura_carvalho", "#BD8A4E", 0.5, tex=tex_madeira("moldura_carvalho.jpg", "#C38E52", "#8E5A2A", veio=1.4, seed=5))
    L, gap = 0.40, 0.22
    t1 = tex_foto_pb("foto_pb_palafitas.jpg", ((70, 668), (383, 670), (381, 983), (66, 982)))
    t2 = tex_foto_pb("foto_pb_arvore.jpg", ((560, 673), (851, 676), (852, 972), (560, 972)))
    for i, (tex, dx) in enumerate(((t1, -(L + gap) / 2), (t2, (L + gap) / 2)), 1):
        p = raiz(f"quadro_pb_{i}", r); p.location.x = dx
        moldura(f"PB{i}", p, L, L, 0.010, 0.022, carvalho, tex, f"Foto_pb_{i}")

# ================================================================ 4. mesa com gaveteiro, PC, 2 monitores e PS5
def mesa(r):
    tampo_m = M("Mesa_tampo", "#C68A4C", 0.5, tex=tex_madeira("mesa_tampo.jpg", "#CC9154", "#9A5E2C", veio=0.8, ripas=22, seed=9, tam=2048))
    branco = M("Mesa_branco", "#ECEAE5", 0.6)
    preto = M("Preto_fosco", "#161616", 0.55)
    tela = M("Tela_monitor", "#0A0B0C", 0.12)
    cromo = M("Cromado", "#C8CACC", 0.25, 1.0)
    Z = 0.76  # altura do tampo
    # tampo 1,64 × 0,60 (de x -0,84 a 0,80; fundo em y = 0): 1,56 m da ponta esquerda até a lateral direita do
    # gaveteiro (app Medida, 20/12/2026) + 8 cm de balanço à direita
    caixa("Mesa_tampo", -0.84, 0.80, -0.60, 0.0, Z - 0.025, Z, tampo_m, r, bev=0.002, uvf=uv_caixa(1.6))
    # mão francesa preta sob a ponta esquerda (fixada na parede)
    sx0, sx1 = -0.83, -0.80
    caixa("Mesa_suporte_parede", sx0, sx1, -0.025, 0.0, Z - 0.30, Z - 0.025, preto, r, bev=0.002)
    caixa("Mesa_suporte_braco", sx0, sx1, -0.40, 0.0, Z - 0.055, Z - 0.025, preto, r, bev=0.002)
    hexa("Mesa_suporte_diagonal", [(sx0, -0.02, Z - 0.29), (sx1, -0.02, Z - 0.29), (sx1, -0.025, Z - 0.25), (sx0, -0.025, Z - 0.25),
                                   (sx0, -0.36, Z - 0.055), (sx1, -0.36, Z - 0.055), (sx1, -0.32, Z - 0.055), (sx0, -0.32, Z - 0.055)], preto, r)
    # gaveteiro branco: nicho aberto (PC) à esquerda, gaveta + porta à direita
    gx0, gm, gx1, gy0, gy1, e = 0.10, 0.37, 0.72, -0.58, -0.06, 0.018
    caixa("Gaveteiro_lateral_esq", gx0, gx0 + e, gy0, gy1, 0.0, Z - 0.025, branco, r, bev=0.0015)
    caixa("Gaveteiro_divisoria", gm - e / 2, gm + e / 2, gy0, gy1, 0.0, Z - 0.025, branco, r, bev=0.0015)
    caixa("Gaveteiro_lateral_dir", gx1 - e, gx1, gy0, gy1, 0.0, Z - 0.025, branco, r, bev=0.0015)
    caixa("Gaveteiro_fundo", gx0, gx1, gy1 - 0.008, gy1, 0.03, Z - 0.025, branco, r)
    caixa("Gaveteiro_base", gx0, gx1, gy0 + 0.02, gy1, 0.0, 0.03, branco, r)
    caixa("Gaveteiro_piso_nicho", gx0 + e, gm - e / 2, gy0, gy1, 0.03, 0.048, branco, r, bev=0.0015)
    caixa("Gaveteiro_prateleira", gx0 + e, gm - e / 2, gy0, gy1, 0.565, 0.583, branco, r, bev=0.0015)
    caixa("Gaveteiro_gaveta", gm + e / 2 + 0.002, gx1 - e - 0.002, gy0 - 0.018, gy0, 0.588, Z - 0.03, branco, r, bev=0.0025)
    caixa("Gaveteiro_porta", gm + e / 2 + 0.002, gx1 - e - 0.002, gy0 - 0.018, gy0, 0.035, 0.583, branco, r, bev=0.0025)
    caixa("Gaveteiro_interno", gm + e / 2, gx1 - e, gy0 + 0.01, gy1, 0.03, Z - 0.03, branco, r)
    for nome, x, z in (("gaveta", (gm + gx1) / 2, 0.66), ("porta", gm + 0.06, 0.53)):
        cil(f"Puxador_{nome}", (x, gy0 - 0.03, z), 0.011, 0.025, cromo, r, eixo=(0, 1, 0), bev=0.003)
    # PC (gabinete branco com logo vermelho e adesivos)
    pcx0, pcx1, pcy0, pcy1 = 0.13, 0.33, -0.53, -0.09
    caixa("PC_gabinete", pcx0, pcx1, pcy0, pcy1, 0.05, 0.51, M("PC_branco", "#F1F0EC", 0.45), r, bev=0.006)
    caixa("PC_logo", pcx0 + 0.04, pcx1 - 0.10, pcy0 - 0.002, pcy0, 0.07, 0.13, M("PC_logo_vermelho", "#C3122C", 0.4), r)
    for i, (cor, x, z) in enumerate((("#2E7D4F", 0.16, 0.45), ("#C3122C", 0.205, 0.45), ("#E2A417", 0.25, 0.45), ("#1F4E8C", 0.16, 0.40))):
        caixa(f"PC_adesivo_{i}", x, x + 0.035, pcy0 - 0.002, pcy0, z, z + 0.035, M(f"Adesivo_{i}", cor, 0.5), r)
    caixa("PC_painel_lateral", pcx0 - 0.001, pcx0, pcy0 + 0.03, pcy1 - 0.03, 0.08, 0.48, M("PC_grade", "#D9D8D3", 0.6), r)
    # mousepad grande, mouse e controle
    caixa("Mesa_deskpad", -0.82, 0.10, -0.52, -0.12, Z, Z + 0.003, M("Deskpad", "#151517", 0.85), r, bev=0.001)
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((-0.02, -0.37, Z + 0.003)) @ Matrix.Diagonal((0.032, 0.062, 0.038, 1)), verts=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < Z + 0.0029], context="VERTS")
    _ob("Mouse", bm, preto, r)
    ctl = M("Controle_branco", "#F3F2EE", 0.4)
    caixa("Controle_corpo", 0.02, 0.17, -0.43, -0.37, Z, Z + 0.035, ctl, r, bev=0.015, seg=4)
    for x in (0.035, 0.155):
        cil(f"Controle_pegada_{x}", (x, -0.43, Z + 0.02), 0.022, 0.07, ctl, r, eixo=(0, 1, 0), bev=0.008)
    caixa("Controle_touchpad", 0.065, 0.125, -0.41, -0.375, Z + 0.035, Z + 0.038, preto, r, bev=0.002)
    # braço articulado preto com os dois monitores
    cil("Braco_base", (-0.08, -0.06, Z + 0.01), 0.045, 0.02, preto, r, bev=0.004)
    cil("Braco_poste", (-0.08, -0.06, Z + 0.22), 0.016, 0.42, preto, r)
    # monitor horizontal (~24")
    mh = raiz("monitor_horizontal", r); mh.location = (-0.33, -0.18, 1.025)
    caixa("MonitorH_corpo", -0.27, 0.27, 0.0, 0.018, -0.165, 0.165, preto, mh, bev=0.004)
    caixa("MonitorH_tela", -0.262, 0.262, -0.001, 0.0, -0.148, 0.157, tela, mh)
    caixa("MonitorH_traseira", -0.15, 0.15, 0.018, 0.045, -0.10, 0.08, preto, mh, bev=0.01)
    caixa("MonitorH_lightbar", -0.22, 0.22, -0.01, 0.03, 0.165, 0.19, preto, mh, bev=0.006)
    cil("MonitorH_webcam", (0.0, -0.012, 0.178), 0.006, 0.004, tela, mh, eixo=(0, 1, 0))
    tubo("Braco_esq", [(-0.08, -0.06, 0.98), (-0.20, -0.07, 0.99), (-0.33, -0.12, 1.0)], 0.014, preto, r)
    # monitor vertical (~18,5", girado para o usuário)
    mv = raiz("monitor_vertical", r); mv.location = (0.10, -0.20, 1.04); mv.rotation_euler.z = math.radians(-25)
    caixa("MonitorV_corpo", -0.125, 0.125, 0.0, 0.016, -0.20, 0.20, preto, mv, bev=0.004)
    caixa("MonitorV_tela", -0.118, 0.118, -0.001, 0.0, -0.185, 0.193, tela, mv)
    caixa("MonitorV_traseira", -0.08, 0.08, 0.016, 0.04, -0.12, 0.12, preto, mv, bev=0.01)
    tubo("Braco_dir", [(-0.08, -0.06, 0.98), (0.02, -0.07, 0.99), (0.09, -0.15, 1.0)], 0.014, preto, r)
    # PS5 em pé (39 × 10,4 × 26 cm) com o headset pendurado
    ps = raiz("ps5", r); ps.location = (0.33, -0.25, Z)
    nucleo = M("PS5_nucleo", "#101012", 0.25)
    placa = M("PS5_placa", "#F4F4F2", 0.35)
    cil("PS5_base", (0, 0, 0.006), 0.05, 0.012, nucleo, ps, bev=0.003)
    caixa("PS5_nucleo", -0.024, 0.024, -0.122, 0.122, 0.012, 0.382, nucleo, ps, bev=0.008)
    for s in (-1, 1):
        x0, x1 = (0.022, 0.046) if s > 0 else (-0.046, -0.022)
        hexa(f"PS5_placa_{'d' if s > 0 else 'e'}", [(x0, -0.11, 0.02), (x1, -0.11, 0.02), (x1, 0.11, 0.02), (x0, 0.11, 0.02),
                                                     (x0 + s * 0.006, -0.135, 0.39), (x1 + s * 0.006, -0.135, 0.39), (x1 + s * 0.006, 0.135, 0.39), (x0 + s * 0.006, 0.135, 0.39)],
             placa, ps, bev=0.006)
    fone = M("Headset", "#1B1B1D", 0.6)
    tubo("Headset_arco", [(-0.085, 0.02, 0.33), (-0.08, 0.02, 0.41), (0.0, 0.02, 0.455), (0.08, 0.02, 0.41), (0.085, 0.02, 0.33)], 0.012, fone, ps)
    for s in (-1, 1):
        cil(f"Headset_concha_{s}", (s * 0.085, 0.02, 0.29), 0.048, 0.035, fone, ps, eixo=(1, 0, 0), bev=0.01)

# ================================================================ 5. cadeira de escritório
def cadeira(r):
    cinza = M("Cadeira_estrutura", "#A6A8AB", 0.35, 0.5)
    preto = M("Cadeira_preto", "#151515", 0.55)
    tecido = M("Cadeira_tecido", "#3A3A3D", 0.95)
    tela = M("Cadeira_tela", "#2A2A2E", 0.8, tex=tex_tela("cadeira_tela.png"))
    cromo = M("Cadeira_pistao", "#C8CACC", 0.25, 1.0)
    # base estrela de 5 pés com rodízios duplos
    cil("Base_cubo", (0, 0, 0.095), 0.05, 0.07, cinza, r, bev=0.008)
    for k in range(5):
        a = math.radians(90 + 72 * k)
        d = Vector((math.cos(a), math.sin(a), 0)); p = Vector((-d.y, d.x, 0))
        p0, p1 = d * 0.035, d * 0.31
        pts = [p0 - p * 0.03 + Vector((0, 0, 0.065)), p1 - p * 0.018 + Vector((0, 0, 0.058)), p1 + p * 0.018 + Vector((0, 0, 0.058)), p0 + p * 0.03 + Vector((0, 0, 0.065)),
               p0 - p * 0.03 + Vector((0, 0, 0.125)), p1 - p * 0.018 + Vector((0, 0, 0.088)), p1 + p * 0.018 + Vector((0, 0, 0.088)), p0 + p * 0.03 + Vector((0, 0, 0.125))]
        hexa(f"Base_pe_{k}", pts, cinza, r, bev=0.008)
        c = d * 0.30
        cil(f"Rodizio_haste_{k}", (c.x, c.y, 0.062), 0.012, 0.012, cinza, r)
        caixa(f"Rodizio_carcaca_{k}", c.x - 0.02, c.x + 0.02, c.y - 0.02, c.y + 0.02, 0.035, 0.06, preto, r, bev=0.008)
        for s in (-1, 1):
            q = c + p * (s * 0.017)
            cil(f"Rodizio_roda_{k}_{s}", (q.x, q.y, 0.03), 0.03, 0.016, preto, r, eixo=tuple(p), bev=0.004)
    cil("Coluna_capa", (0, 0, 0.21), 0.028, 0.17, preto, r)
    cil("Coluna_pistao", (0, 0, 0.345), 0.019, 0.12, cromo, r)
    # mecanismo, concha e assento
    caixa("Mecanismo", -0.11, 0.11, -0.12, 0.10, 0.395, 0.445, cinza, r, bev=0.012)
    cil("Mecanismo_botao", (0.135, -0.03, 0.42), 0.024, 0.04, preto, r, eixo=(1, 0, 0), bev=0.006)
    caixa("Mecanismo_alavanca", 0.11, 0.19, -0.09, -0.07, 0.425, 0.435, preto, r, bev=0.004)
    caixa("Assento_concha", -0.235, 0.235, -0.245, 0.21, 0.44, 0.465, cinza, r, bev=0.012)
    caixa("Assento_estofado", -0.245, 0.245, -0.265, 0.225, 0.455, 0.525, tecido, r, bev=0.032, seg=6)
    # encosto em tela, curvo (abraça as costas) e com apoio lombar, inclinado 12°
    nx, nz, LX, AZ = 16, 20, 0.225, 0.60
    bm = bmesh.new(); vs = []
    incl = Matrix.Rotation(math.radians(-12), 4, "X"); base_enc = Vector((0, 0.245, 0.55))
    def ponto(u, s):
        x = -LX + 2 * LX * u; z = AZ * s
        y = -1.1 * x * x - 0.035 * math.exp(-((s - 0.3) / 0.2) ** 2)
        if s > 0.92:  # cantos de cima arredondados
            x *= 1 - 0.25 * ((s - 0.92) / 0.08) ** 2 * (abs(x) / LX) ** 4
        return base_enc + incl @ Vector((x, y, z))
    for j in range(nz + 1):
        vs.append([bm.verts.new(ponto(i / nx, j / nz)) for i in range(nx + 1)])
    for j in range(nz):
        for i in range(nx):
            bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
    ob = _ob("Encosto_tela", bm, tela, r, uvf=lambda co, n: (co.x * 8, co.z * 8))
    sol = ob.modifiers.new("Espessura", "SOLIDIFY"); sol.thickness = 0.012; sol.offset = 0
    # moldura cinza do encosto (laterais e topo) descendo até o mecanismo
    for s in (-1, 1):
        lat = [ponto(0 if s < 0 else 1, k / 6) for k in range(7)]
        tubo(f"Encosto_lateral_{'e' if s < 0 else 'd'}",
             [(s * 0.11, 0.06, 0.43), (s * 0.19, 0.17, 0.44), (s * 0.225, 0.245, 0.50)] + [tuple(p) for p in lat], 0.013, cinza, r)
    tubo("Encosto_topo", [tuple(ponto(i / 8, 0.985)) for i in range(9)], 0.011, cinza, r)
    # braços em "T" com apoio preto
    for s in (-1, 1):
        tubo(f"Braco_haste_{'e' if s < 0 else 'd'}", [(s * 0.10, 0.03, 0.425), (s * 0.24, 0.04, 0.44), (s * 0.255, 0.02, 0.55), (s * 0.25, -0.01, 0.645)], 0.016, cinza, r)
        x0, x1 = sorted((s * 0.215, s * 0.29))
        caixa(f"Braco_apoio_{'e' if s < 0 else 'd'}", x0, x1, -0.17, 0.09, 0.645, 0.675, preto, r, bev=0.012, seg=4)

# ================================================================ 6. cama de casal (1,31 × 1,86, app Medida 20/12/2026)
def cama(r):
    L, C = 1.31, 1.86
    box = M("Cama_box", "#E7E4DD", 0.95)
    colchao = M("Cama_colchao", "#F1EFEA", 0.95)
    edredom = M("Cama_edredom", "#F1EFEA", 0.95, tex=tex_listras("edredom_listras.png"))
    fronha = M("Cama_fronha", "#F6F5F1", 0.9)
    cinza = M("Cama_rolo", "#5C5E61", 0.95)
    x = L / 2
    caixa("Cama_box", -x + 0.02, x - 0.02, -C + 0.02, -0.02, 0.0, 0.30, box, r, bev=0.02, seg=3)
    caixa("Cama_colchao", -x, x, -C, 0.0, 0.30, 0.55, colchao, r, bev=0.04, seg=5)
    # edredom: cobre do pé até abaixo dos travesseiros e cai pelas laterais
    per = 0.085  # período das listras (m)
    def uv_edredom(co, n):
        if abs(n.x) > max(abs(n.y), abs(n.z)): return (0.55 - co.z) / per + (x + 0.06) / per, co.y
        return co.x / per, co.y
    caixa("Cama_edredom", -x - 0.06, x + 0.06, -C - 0.05, -0.42, 0.26, 0.585, edredom, r, bev=0.06, seg=6, uvf=uv_edredom)
    caixa("Cama_edredom_dobra", -x - 0.05, x + 0.05, -0.62, -0.40, 0.55, 0.615, edredom, r, bev=0.03, seg=5, uvf=uv_edredom)
    # dois travesseiros, um travesseiro solto e o rolo cinza
    for i, cx in enumerate((-0.32, 0.32)):
        caixa(f"Travesseiro_{i + 1}", cx - 0.31, cx + 0.31, -0.48, -0.04, 0.55, 0.69, fronha, r, bev=0.065, seg=6)
    t = raiz("travesseiro_solto", r); t.location = (0.05, -0.33, 0.70); t.rotation_euler = (math.radians(-35), 0, math.radians(8))
    caixa("Travesseiro_3", -0.30, 0.30, -0.10, 0.10, -0.06, 0.06, fronha, t, bev=0.055, seg=6)
    cil("Rolo", (0.39, -0.62, 0.68), 0.085, 0.52, cinza, r, eixo=(0.35, -1, 0.05), bev=0.03, seg_bev=4)

# ================================================================ 7. placas de samba (uma sobre a outra)
def placas(r):
    L, A, gap = 0.30, 0.225, 0.135
    t1 = tex_placa("placa_samba_reza.jpg", ["SAMBA", "TAMBÉM", "É REZA"], "#E4DECB", ("TAMBÉM", 715), (235, 450, 665))
    t2 = tex_placa("placa_vive_melhor.jpg", ["VIVE", "MELHOR", "QUEM", "SAMBA"], "#ECECE8", ("MELHOR", 600), (198, 362, 528, 694))
    for i, (tex, dz) in enumerate(((t1, (A + gap) / 2), (t2, -(A + gap) / 2)), 1):
        p = raiz(f"placa_{i}", r); p.location.z = dz
        caixa(f"Placa_{i}", -L / 2, L / 2, -0.004, 0.0, -A / 2, A / 2, M(f"Placa_{i}", "#16171B", 0.5, tex=tex), p,
              bev=0.0008, seg=1, uvf=uv_frente(-L / 2, L / 2, -A / 2, A / 2))

# ================================================================ 8. mesa preta (tampo preto, pés de madeira em L)
def mesa_preta(r):
    """Fotos 09 e 10. Tampo preto acetinado; cada pé é uma cantoneira de madeira (duas réguas em L) que sobe até o
    tampo; nas laterais, uma travessa de madeira emoldura o tampo. Frente e fundo do tampo ficam pretos."""
    L, P, A = 1.10, 0.70, 0.75   # largura, profundidade, altura
    t, a, h = 0.02, 0.045, 0.06  # espessura das réguas, largura de cada aba do pé, altura do tampo/travessa
    preto = M("MesaPreta_tampo", "#0B0C0E", 0.16)
    # laca preta: as fotos mostram o reflexo da luz e dos objetos no tampo, mas borrado (não é vidro)
    preto.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.5
    madeira = M("MesaPreta_madeira", "#6A3F22", 0.5,
                tex=tex_madeira("mesa_preta_madeira.jpg", "#734326", "#4A2810", veio=0.9, seed=21, tam=1024))
    x, s = L / 2, 0.6
    vert = lambda co, n: (co.z / s, (co.x + co.y) / s)   # veio ao longo do pé
    long = lambda co, n: (co.y / s, (co.x + co.z) / s)   # veio ao longo da travessa
    z0 = A - h
    # tampo: miolo entre as travessas + faixas da frente e do fundo entre as abas dos pés
    caixa("MesaPreta_tampo", -x + t, x - t, -P + t, -t, z0, A, preto, r, bev=0.002)
    caixa("MesaPreta_faixa_frente", -x + a, x - a, -P, -P + t, z0, A, preto, r, bev=0.002)
    caixa("MesaPreta_faixa_fundo", -x + a, x - a, -t, 0.0, z0, A, preto, r, bev=0.002)
    for lado, sx in (("e", -1), ("d", 1)):
        xe, xi = sx * x, sx * (x - t)
        caixa(f"MesaPreta_travessa_{lado}", min(xe, xi), max(xe, xi), -P + a, -a, z0, A, madeira, r, bev=0.002, uvf=long)
        xa = sx * (x - a)
        for pos, y_ext, sy in (("frente", -P, 1), ("fundo", 0.0, -1)):
            # aba de frente (ou de fundo): largura a em x, sobe até o tampo
            caixa(f"MesaPreta_pe_{lado}_{pos}_a", min(xe, xa), max(xe, xa), min(y_ext, y_ext + sy * t), max(y_ext, y_ext + sy * t),
                  0.0, A, madeira, r, bev=0.002, uvf=vert)
            # aba lateral: completa o L e também sobe até o tampo, encontrando a travessa
            y1, y2 = y_ext + sy * t, y_ext + sy * a
            caixa(f"MesaPreta_pe_{lado}_{pos}_b", min(xe, xi), max(xe, xi), min(y1, y2), max(y1, y2),
                  0.0, A, madeira, r, bev=0.002, uvf=vert)

# ================================================================ 9. armário de banheiro com espelho
def armario_banheiro(r):
    """Fotos 11 a 13 (20/12/2026). MDF branco, 0,90 × 0,80 m (app Medida: 89 e 91 cm de largura; 39 + 40 cm do
    topo à prateleira). À esquerda, nicho aberto com espelho no fundo, sanca em cima (com um spot embutido) e
    prateleira embaixo; à direita, uma porta com puxador de barra inox. Profundidade estimada (0,15 m)."""
    L, A, P = 0.90, 0.80, 0.15
    e, ep = 0.018, 0.018            # chapa do MDF, espessura da porta
    x0, x1, z0, z1 = -L / 2, L / 2, -A / 2, A / 2
    xm = x1 - 0.32                   # módulo da porta: 32 cm (proporção na foto 13)
    branco = M("Armario_branco", "#F1F0EC", 0.42)
    espelho = M("Espelho", "#E6E9EC", 0.03, 1.0)
    aluminio = M("Armario_aluminio", "#C9CBCD", 0.3, 1.0)
    inox = M("Inox_escovado", "#B9BCBF", 0.28, 1.0)
    # nicho do espelho
    caixa("Armario_lateral_esq", x0, x0 + e, -P, 0.0, z0, z1, branco, r, bev=0.0015)
    caixa("Armario_fundo", x0 + e, xm, -0.012, 0.0, z0 + 0.02, z1 - 0.02, branco, r)
    caixa("Armario_tampo", x0 + e, xm, -P, 0.0, z1 - e, z1, branco, r, bev=0.0015)
    caixa("Armario_sanca", x0 + e, xm, -P, -P + e, z1 - 0.10, z1 - e, branco, r, bev=0.0015)
    caixa("Armario_sanca_base", x0 + e, xm, -P + e, -0.012, z1 - 0.10, z1 - 0.10 + 0.012, branco, r)
    cil("Armario_spot", ((x0 + xm) / 2, -P / 2, z1 - 0.10 - 0.001), 0.022, 0.004, aluminio, r, bev=0.001)
    caixa("Armario_prateleira", x0 + e, xm, -P, 0.0, z0, z0 + 0.025, branco, r, bev=0.002)
    # espelho com perfil fino de alumínio, apoiado no fundo
    ex0, ex1, ez0, ez1 = x0 + e + 0.012, xm - 0.012, z0 + 0.035, z1 - 0.11
    caixa("Espelho", ex0 + 0.006, ex1 - 0.006, -0.019, -0.012, ez0 + 0.006, ez1 - 0.006, espelho, r)
    for nome, a0, a1, b0, b1 in (("sup", ex0, ex1, ez1 - 0.008, ez1), ("inf", ex0, ex1, ez0, ez0 + 0.008),
                                 ("esq", ex0, ex0 + 0.008, ez0, ez1), ("dir", ex1 - 0.008, ex1, ez0, ez1)):
        caixa(f"Espelho_perfil_{nome}", a0, a1, -0.022, -0.012, b0, b1, aluminio, r, bev=0.001)
    # módulo com porta
    caixa("Armario_divisoria", xm, xm + e, -P + ep, 0.0, z0, z1, branco, r, bev=0.0015)
    caixa("Armario_lateral_dir", x1 - e, x1, -P + ep, 0.0, z0, z1, branco, r, bev=0.0015)
    caixa("Armario_modulo_tampo", xm + e, x1 - e, -P + ep, 0.0, z1 - e, z1, branco, r)
    caixa("Armario_modulo_base", xm + e, x1 - e, -P + ep, 0.0, z0, z0 + e, branco, r)
    caixa("Armario_modulo_fundo", xm + e, x1 - e, -0.008, 0.0, z0 + e, z1 - e, branco, r)
    caixa("Armario_porta", xm + 0.002, x1 - 0.002, -P, -P + ep, z0 + 0.002, z1 - 0.002, branco, r, bev=0.002)
    # puxador de barra (perto da borda esquerda da porta: abre para a direita)
    hx, hz, hl = xm + 0.045, 0.02, 0.20
    cil("Armario_puxador", (hx, -P - 0.032, hz), 0.006, hl, inox, r, bev=0.002)
    for s in (-1, 1):
        cil(f"Armario_puxador_pe_{s}", (hx, -P - 0.016, hz + s * (hl / 2 - 0.02)), 0.005, 0.032, inox, r, eixo=(0, 1, 0))

# ================================================================ montar
item("quadros_gravuras", "Quadros com gravuras coloridas (par)", "parede", quadros_gravuras)
item("remos", "Remos verde e azul (par)", "parede", remos)
item("quadros_pb", "Quadros preto e branco (par)", "parede", quadros_pb)
item("mesa_computador", "Mesa, gaveteiro, PC, monitores e PS5", "piso", mesa)
item("cadeira_escritorio", "Cadeira de escritório", "piso_solto", cadeira)
item("cama_casal", "Cama de casal", "piso", cama)
item("placas_samba", "Placas de samba (par)", "parede", placas)
item("mesa_preta", "Mesa preta com pés de madeira", "piso", mesa_preta)
item("armario_banheiro", "Armário de banheiro com espelho", "parede", armario_banheiro)
# objetos genéricos, sem foto: eletrodomésticos, plantas, luminárias e quadros (scripts/objetos_genericos.py)
sys.path.insert(0, AQUI)
import objetos_genericos
objetos_genericos.montar(globals())
bpy.context.view_layer.update()

def bbox(it):
    pts = []
    for o in it["col"].objects:
        if o.type == "MESH":
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi

# ---------------------------------------------------------------- exportar um .glb por item
meta = []
for it in ITENS:
    bpy.ops.object.select_all(action="DESELECT")
    it["raiz"].select_set(True)
    for o in it["raiz"].children_recursive: o.select_set(True)
    bpy.context.view_layer.objects.active = it["raiz"]
    arq = os.path.join(SAI, f"{it['id']}.glb")
    bpy.ops.export_scene.gltf(filepath=arq, export_format="GLB", export_yup=True, export_apply=True, use_selection=True,
                              export_lights=False, export_cameras=False, export_image_format="AUTO")
    lo, hi = bbox(it); dim = hi - lo
    meta.append(dict(id=it["id"], nome=it["nome"], tipo=it["tipo"], arquivo=f"{it['id']}.glb",
                     largura_x=round(dim.x, 3), profundidade_y=round(dim.y, 3), altura_z=round(dim.z, 3),
                     bbox_min=[round(v, 3) for v in lo], bbox_max=[round(v, 3) for v in hi],
                     kb=round(os.path.getsize(arq) / 1e3), **it["extra"]))
    print(f"{it['id']:20s} {dim.x:.2f} × {dim.y:.2f} × {dim.z:.2f} m  {meta[-1]['kb']} KB")
json.dump(dict(convencao=__doc__.split("Convenção")[1].split("Os objetos")[0].strip(), itens=meta),
          open(os.path.join(SAI, "objetos.json"), "w"), ensure_ascii=False, indent=2)

# ---------------------------------------------------------------- previews (Cycles)
if not SEM_RENDER:
    apoio = bpy.data.collections.new("Apoio_render"); cena.collection.children.link(apoio)
    def plano(nome, verts, cor):
        me = bpy.data.meshes.new(nome); me.from_pydata(verts, [], [(0, 1, 2, 3)]); me.materials.append(M(nome, cor, 0.9))
        o = bpy.data.objects.new(nome, me); apoio.objects.link(o); return o
    piso = plano("Piso_render", [(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], "#CDB79A")
    parede = plano("Parede_render", [(-20, 0, -1), (20, 0, -1), (20, 0, 8), (-20, 0, 8)], "#EEEBE4")
    w = bpy.data.worlds.new("Mundo"); w.use_nodes = True; cena.world = w
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.85, 0.88, 0.92, 1)
    w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35
    ld = bpy.data.lights.new("Chave", "AREA"); ld.energy = 260; ld.size = 3.0; ld.color = (1.0, 0.95, 0.88)
    luz = bpy.data.objects.new("Chave", ld); apoio.objects.link(luz)
    cd = bpy.data.cameras.new("Cam"); cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd); apoio.objects.link(cam); cena.camera = cam
    cena.render.engine = "CYCLES"; cena.cycles.device = "CPU"; cena.cycles.samples = int(os.environ.get("AMOSTRAS", "96"))
    cena.cycles.use_denoising = True
    cena.render.resolution_x = cena.render.resolution_y = 900
    cena.render.film_transparent = False
    cena.view_settings.view_transform = "AgX"; cena.view_settings.look = "AgX - Medium High Contrast"; cena.view_settings.exposure = -0.3
    for it in ITENS:
        if SO_PREVIEWS and it["id"] not in SO_PREVIEWS: continue
        for o in ITENS: o["col"].hide_render = o is not it
        rz = it["raiz"]; parede_item = it["tipo"] == "parede"
        if parede_item: rz.location.z = 1.5
        if it["tipo"] == "teto": rz.location.z = 2.6
        bpy.context.view_layer.update()
        lo, hi = bbox(it); c = (lo + hi) / 2; R = (hi - lo).length / 2
        parede.location.y = max(0.0, hi.y) + 0.001
        az, el = (math.radians(18), math.radians(8)) if parede_item else (math.radians(32), math.radians(22))
        dv = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
        dist = R / math.sin(math.atan(18 / cd.lens)) * 1.02
        cam.location = c + dv * dist
        cam.rotation_euler = (-dv).to_track_quat("-Z", "Y").to_euler()
        luz.location = c + Vector((-1.2, -1.6, 1.8)) * max(1.0, R * 1.2)
        luz.rotation_euler = (c - luz.location).to_track_quat("-Z", "Y").to_euler()
        cena.render.filepath = os.path.join(PREV, f"{it['id']}.png")
        bpy.ops.render.render(write_still=True)
        rz.location.z = 0.0
        print("preview:", cena.render.filepath)
    for o in ITENS: o["col"].hide_render = False
    bpy.data.collections.remove(apoio)
    for o in ("Piso_render", "Parede_render", "Chave", "Cam"):
        if o in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[o])
    # catálogo
    fn = ImageFont.truetype(FONTE, 30)
    COLS = 6
    cat = Image.new("RGB", (COLS * 600, -(-len(ITENS) // COLS) * 660), "white"); d = ImageDraw.Draw(cat)
    for i, it in enumerate(ITENS):
        im = Image.open(os.path.join(PREV, f"{it['id']}.png")).convert("RGB").resize((600, 600), Image.LANCZOS)
        x, y = (i % COLS) * 600, (i // COLS) * 660
        cat.paste(im, (x, y)); d.text((x + 300, y + 630), f"{i + 1}. {it['nome']}"[:42], font=fn, fill=(40, 40, 40), anchor="mm")
    cat.save(os.path.join(PREV, "catalogo.png"))

# ---------------------------------------------------------------- .blend com os itens lado a lado
x = 0.0
for it, m in zip(ITENS, meta):
    larg = m["largura_x"]
    it["raiz"].location.x = x + larg / 2 - (m["bbox_min"][0] + m["bbox_max"][0]) / 2
    x += larg + 0.5
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SAI, "objetos.blend"), compress=True)
if os.path.exists(os.path.join(SAI, "objetos.blend1")): os.remove(os.path.join(SAI, "objetos.blend1"))
print("ok:", SAI)
