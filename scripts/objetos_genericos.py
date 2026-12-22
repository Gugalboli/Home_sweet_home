"""Objetos genéricos (sem foto de referência) para o menu Objetos do site: eletrodomésticos, plantas, luminárias e quadros.

É chamado por scripts/gerar_objetos.py (`montar(globals())`) e usa as funções de lá (M, caixa, cil, tubo, raiz, item...).
As medidas são de modelos comuns no mercado brasileiro (ver docs/objetos.md). As artes dos quadros são ORIGINAIS,
desenhadas aqui com Pillow/numpy, inspiradas nos estilos de parede "aesthetic" que mais aparecem no Pinterest
(arcos boho, sol de meio de século, recortes orgânicos, linha contínua, Bauhaus, xadrez ondulado, botânico).

Luminárias (contrato com o site/luzes.js):
  - item com categoria "luminaria" e lista "luz": [{tipo "ponto"|"spot", pos [x, y, z] no sistema do glTF do objeto
    (y = altura, frente para -z), dir, lumens, kelvin, angulo (abertura total, graus), penumbra, sombra}];
  - materiais que brilham começam com "Emissor"; malhas que deixam a luz passar (cúpula de tecido, vidro, palha)
    começam com "Cupula";
  - um nó vazio "Luz_<id>_<n>" marca cada posição no .glb (só referência).
Tipo "teto": a origem é o ponto de fixação no teto e o objeto cresce para baixo.
"""
import math, os, sys

import bpy

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from mathutils import Matrix, Vector

FONTES = "/usr/share/fonts/opentype/inter/"
SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf"
_m = lambda: sys.modules["__main__"]  # para ler a coleção atual (COL) do gerar_objetos.py

def montar(ns):
    globals().update({k: v for k, v in ns.items() if not k.startswith("__")})
    for args in ITENS_GENERICOS:
        item(*args[:4], **args[4])

# ================================================================ malha acumulada (folhas, caules, tornos)
class Acc:
    def __init__(s): s.v, s.f, s.uv = [], [], []
    def add(s, pts, uvs):
        i0 = len(s.v); s.v += [tuple(p) for p in pts]
        return i0
    def face(s, idx, uvs): s.f.append(idx); s.uv.append(uvs)

def criar(nome, acc, mat, pai, liso=True):
    import bpy
    me = bpy.data.meshes.new(nome); me.from_pydata(acc.v, [], acc.f)
    uvl = me.uv_layers.new(name="UV")
    for p in me.polygons:
        for k, li in enumerate(p.loop_indices): uvl.data[li].uv = acc.uv[p.index][k]
    me.materials.append(mat)
    if liso: me.shade_smooth()
    ob = bpy.data.objects.new(nome, me); _m().COL.objects.link(ob); ob.parent = pai
    return ob

def folha(acc, base, yaw, elev, L, W, perfil, curva=0.25, dobra=0.15, torcao=0.0, n=16):
    """Folha plana com nervura central (dobra em V), curvada para baixo. u = comprimento, v = largura."""
    R = Matrix.Rotation(yaw, 3, "Z") @ Matrix.Rotation(-elev, 3, "Y")
    base = Vector(base); linhas = []
    for i in range(n + 1):
        t = i / n; w = W * max(0.0, perfil(t)); a = torcao * t
        lin = []
        for s in (-1, 0, 1):
            y = s * w; z = abs(y) * dobra
            y, z = y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)
            p = base + R @ Vector((L * t, y, z)) + Vector((0, 0, -curva * L * t * t))
            lin.append(len(acc.v)); acc.v.append(tuple(p))
        linhas.append(lin)
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        a, b = linhas[i], linhas[i + 1]
        acc.face([a[0], a[1], b[1], b[0]], [(t0, 0), (t0, 0.5), (t1, 0.5), (t1, 0)])
        acc.face([a[1], a[2], b[2], b[1]], [(t0, 0.5), (t0, 1), (t1, 1), (t1, 0.5)])
    return base + R @ Vector((0, 0, 0))

def caule(acc, pts, r, seg=6):
    """Tubo simples (anéis) passando pelos pontos."""
    pts = [Vector(p) for p in pts]; aneis = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        u = t.cross(a).normalized(); v = t.cross(u)
        rr = r * (1 - 0.4 * i / max(1, len(pts) - 1))
        anel = []
        for k in range(seg):
            ang = 2 * math.pi * k / seg
            anel.append(len(acc.v)); acc.v.append(tuple(p + (u * math.cos(ang) + v * math.sin(ang)) * rr))
        aneis.append(anel)
    for i in range(len(pts) - 1):
        for k in range(seg):
            j = (k + 1) % seg
            acc.face([aneis[i][k], aneis[i][j], aneis[i + 1][j], aneis[i + 1][k]], [(0, 0), (1, 0), (1, 1), (0, 1)])

def torno(acc, perfil, centro=(0, 0, 0), seg=40, fechar_base=False, sx=1.0, sy=1.0):
    """Superfície de revolução: perfil = [(raio, z), ...] de baixo para cima. u = volta, v = posição no perfil."""
    c = Vector(centro); aneis = []
    for j, (r, z) in enumerate(perfil):
        anel = []
        for k in range(seg + 1):
            a = 2 * math.pi * k / seg
            anel.append(len(acc.v)); acc.v.append((c.x + r * math.cos(a) * sx, c.y + r * math.sin(a) * sy, c.z + z))
        aneis.append(anel)
    nv = len(perfil) - 1
    for j in range(nv):
        for k in range(seg):
            acc.face([aneis[j][k], aneis[j][k + 1], aneis[j + 1][k + 1], aneis[j + 1][k]],
                     [(k / seg, j / nv), ((k + 1) / seg, j / nv), ((k + 1) / seg, (j + 1) / nv), (k / seg, (j + 1) / nv)])
    if fechar_base:
        r0, z0 = perfil[0]
        ic = len(acc.v); acc.v.append((c.x, c.y, c.z + z0))
        for k in range(seg):
            acc.face([ic, aneis[0][k + 1], aneis[0][k]], [(0.5, 0.5), (0.5, 0.5), (0.5, 0.5)])

def solido(nome, perfil, mat, pai, centro=(0, 0, 0), seg=40, liso=True, **kw):
    a = Acc(); torno(a, perfil, centro, seg, **kw); return criar(nome, a, mat, pai, liso)

def esfera_perfil(r, z0=0.0, n=16, de=0.0, ate=math.pi):
    """Perfil de esfera (raio r, centro em z0) do ângulo `de` (base) até `ate` (topo), ângulos a partir de baixo."""
    return [(r * math.sin(de + (ate - de) * i / n) + 1e-4, z0 - r * math.cos(de + (ate - de) * i / n)) for i in range(n + 1)]

def mat2(nome, hex_, rug=0.6, metal=0.0, tex=None, dupla=True):
    m = M(nome, hex_, rug, metal, tex=tex); m.use_backface_culling = not dupla
    return m

def emissor(nome, hex_="#FFF3DC", rug=0.35):
    """Material da parte que brilha (o site/luzes.js acende quando a luz está ligada)."""
    return mat2(f"Emissor_{nome}", hex_, rug)

LUZES = []  # luzes do item em construção
def luz(pai_raiz, pos, tipo="ponto", dir_=(0, 0, -1), lumens=800, kelvin=2700, angulo=None, penumbra=0.5, sombra=True):
    """pos/dir em coordenadas do Blender (relativas à raiz); gravadas no catálogo no sistema do glTF (x, z, -y)."""
    import bpy
    e = bpy.data.objects.new(f"Luz_{pai_raiz.name}_{len(LUZES) + 1}", None); e.empty_display_size = 0.05
    _m().COL.objects.link(e); e.parent = pai_raiz; e.location = pos
    d = dict(tipo=tipo, pos=[round(pos[0], 3), round(pos[2], 3), round(-pos[1], 3)], lumens=lumens, kelvin=kelvin, sombra=sombra)
    if tipo == "spot":
        d.update(dir=[round(dir_[0], 3), round(dir_[2], 3), round(-dir_[1], 3)], angulo=angulo or 60, penumbra=penumbra)
    LUZES.append(d)

def com_luzes(fn):
    def f(r):
        LUZES.clear(); fn(r); return dict(luz=[dict(x) for x in LUZES])
    return f

# ================================================================ texturas procedurais
def tex_escovado(nome, base="#C9CCCF", W=512, H=1024, seed=1):
    r = np.random.default_rng(seed)
    n = r.normal(0, 1, (H, 24)).astype(np.float32)
    n = np.asarray(Image.fromarray(((n - n.min()) / np.ptp(n) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
    fino = r.normal(0, 1, (H, W)).astype(np.float32)
    fino = np.asarray(Image.fromarray(((fino - fino.min()) / np.ptp(fino) * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(0)).resize((W, H)), np.float32) / 255
    fino = np.asarray(Image.fromarray((fino * 255).astype(np.uint8)).resize((W // 16, H), Image.BILINEAR).resize((W, H), Image.BILINEAR), np.float32) / 255
    t = 0.75 * n + 0.25 * fino
    b = np.array(rgb(base), np.float32)
    a = b[None, None, :] * (0.92 + 0.14 * t[..., None])
    return salvar(Image.fromarray(a.clip(0, 255).astype(np.uint8)), nome)

def tex_trama(nome, cor="#C8A673", escuro="#8C6A3C", W=512, fios=24):
    """Palha / vime: trama de tiras alternadas."""
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
    p = W / fios
    cx, cy = (xx // p).astype(int), (yy // p).astype(int)
    horiz = (cx + cy) % 2 == 0
    fase = np.where(horiz, (yy % p) / p, (xx % p) / p)
    sombra = 1 - 0.55 * (np.abs(fase - 0.5) * 2) ** 3
    ao = np.where(horiz, (xx % p) / p, (yy % p) / p); sombra *= 0.85 + 0.15 * np.sin(math.pi * ao)
    c, e = np.array(rgb(cor), np.float32), np.array(rgb(escuro), np.float32)
    a = e + (c - e) * sombra[..., None]
    a += np.random.default_rng(3).normal(0, 6, a.shape)
    return salvar(Image.fromarray(a.clip(0, 255).astype(np.uint8)), nome)

def tex_tecido(nome, cor="#EDE6D8", W=256):
    r = np.random.default_rng(5)
    yy, xx = np.mgrid[0:W, 0:W]
    t = 0.5 + 0.25 * np.sin(xx * 1.7) * np.sin(yy * 1.7) + r.normal(0, 0.12, (W, W))
    a = np.array(rgb(cor), np.float32)[None, None, :] * (0.94 + 0.08 * t[..., None])
    return salvar(Image.fromarray(a.clip(0, 255).astype(np.uint8)), nome)

def tex_papel_arroz(nome, W=512, H=1024, faixas=22):
    r = np.random.default_rng(8)
    base = np.array(rgb("#F3EEE3"), np.float32)
    fib = r.normal(0, 1, (H // 4, W // 4)).astype(np.float32)
    fib = np.asarray(Image.fromarray(((fib - fib.min()) / np.ptp(fib) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
    a = base[None, None, :] * (0.95 + 0.07 * fib[..., None])
    y = np.arange(H)
    linha = (np.abs((y % (H / faixas)) - 1) < 3)[:, None]
    a = np.where(linha[..., None], a * 0.82, a)
    return salvar(Image.fromarray(a.clip(0, 255).astype(np.uint8)), nome)

def tex_marmore(nome, W=512):
    r = np.random.default_rng(13)
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32) / W
    n = np.zeros((W, W), np.float32)
    for k in range(5):
        f = 2 ** k; n += np.sin((xx * 3 + yy * 1.5) * f * 2 + r.uniform(0, 6)) / f
    v = np.abs(np.sin((xx * 4 + yy * 2 + 0.35 * n) * math.pi))
    veio = (1 - v) ** 12
    a = np.array(rgb("#EEEDEA"), np.float32)[None, None, :] - veio[..., None] * np.array([70, 70, 72], np.float32)
    return salvar(Image.fromarray(a.clip(0, 255).astype(np.uint8)), nome)

def tex_espada(nome, W=1024, H=128):
    """Espada-de-são-jorge: faixas verde-escuras transversais e borda amarela."""
    xx = np.arange(W, dtype=np.float32)[None, :]; yy = np.arange(H, dtype=np.float32)[:, None]
    r = np.random.default_rng(4)
    ondas = np.sin(xx * 0.09 + 2 * np.sin(yy * 0.05 + xx * 0.01)) + 0.4 * r.normal(0, 1, (H, W))
    esc, cla = np.array(rgb("#1F3A22"), np.float32), np.array(rgb("#4E7A45"), np.float32)
    t = (ondas > 0.3).astype(np.float32)[..., None]
    a = esc + (cla - esc) * t
    borda = (np.minimum(yy, H - 1 - yy) < H * 0.09)[..., None]
    a = np.where(borda, np.array(rgb("#C9B84A"), np.float32), a)
    return salvar(Image.fromarray(a.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)), nome)

def tex_folha(nome, cor, nervura, W=512, H=256, nervuras=9):
    """Folha: cor com nervura central e secundárias (u = comprimento, v = largura)."""
    im = Image.new("RGB", (W, H), rgb(cor)); d = ImageDraw.Draw(im)
    d.line([(0, H / 2), (W, H / 2)], fill=rgb(nervura), width=5)
    for i in range(1, nervuras):
        x = W * i / nervuras
        d.line([(x, H / 2), (x + W * 0.12, 0)], fill=rgb(nervura), width=2)
        d.line([(x, H / 2), (x + W * 0.12, H)], fill=rgb(nervura), width=2)
    a = np.asarray(im, np.float32) * (0.95 + 0.1 * np.random.default_rng(2).random((H, W, 1)))
    return salvar(Image.fromarray(a.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), nome)

# ================================================================ eletrodomésticos
def geladeira(r):
    """Duplex frost free, inox escovado: 0,70 × 0,72 × 1,86 m (freezer em cima)."""
    inox = M("Inox_escovado", "#C9CCCF", 0.32, 0.9, tex=tex_escovado("inox_escovado.jpg"))
    lateral = M("Geladeira_lateral", "#B9BCBF", 0.4, 0.6)
    preto = M("Preto_fosco", "#161616", 0.55)
    W, D, H = 0.70, 0.66, 1.86
    caixa("Gel_corpo", -W / 2, W / 2, -D, 0.0, 0.07, H, lateral, r, bev=0.012)
    caixa("Gel_rodape", -W / 2 + 0.03, W / 2 - 0.03, -D + 0.02, -0.05, 0.0, 0.07, preto, r)
    caixa("Gel_porta_freezer", -W / 2, W / 2, -D - 0.06, -D, 1.335, H, inox, r, bev=0.01, uvf=uv_caixa(1.0))
    caixa("Gel_porta_refrig", -W / 2, W / 2, -D - 0.06, -D, 0.08, 1.32, inox, r, bev=0.01, uvf=uv_caixa(1.0))
    for nome, z0, z1 in (("freezer", 1.42, 1.72), ("refrig", 0.75, 1.25)):
        caixa(f"Gel_puxador_{nome}", -W / 2 + 0.035, -W / 2 + 0.06, -D - 0.10, -D - 0.08, z0, z1, inox, r, bev=0.008)
        for z in (z0 + 0.03, z1 - 0.03):
            caixa(f"Gel_puxador_{nome}_{z:.2f}", -W / 2 + 0.04, -W / 2 + 0.055, -D - 0.08, -D - 0.06, z - 0.015, z + 0.015, inox, r)
    caixa("Gel_painel", 0.12, 0.27, -D - 0.062, -D - 0.06, 1.18, 1.25, M("Painel_lcd", "#0C0D10", 0.15), r, bev=0.002)

def geladeira_pequena(r):
    """Geladeira retrô de 1 porta, creme: 0,55 × 0,65 × 1,50 m (com pés)."""
    creme = M("Retro_creme", "#EADFC8", 0.3)
    cromo = M("Cromado", "#C8CACC", 0.2, 1.0)
    W, D, H = 0.55, 0.58, 1.50
    caixa("Retro_corpo", -W / 2, W / 2, -D, 0.0, 0.10, H, creme, r, bev=0.07, seg=8)
    caixa("Retro_porta", -W / 2 + 0.01, W / 2 - 0.01, -D - 0.05, -D + 0.02, 0.13, H - 0.03, creme, r, bev=0.06, seg=8)
    caixa("Retro_frisa", -W / 2 + 0.02, W / 2 - 0.02, -D - 0.052, -D - 0.045, 0.28, 0.29, cromo, r)
    caixa("Retro_puxador", W / 2 - 0.09, W / 2 - 0.06, -D - 0.10, -D - 0.05, 0.95, 1.25, cromo, r, bev=0.012, seg=4)
    for s in (-1, 1):
        caixa(f"Retro_dobradica_{s}", -W / 2 + 0.02, -W / 2 + 0.06, -D - 0.06, -D - 0.02, 0.28 if s < 0 else H - 0.12, (0.28 if s < 0 else H - 0.12) + 0.05, cromo, r, bev=0.008)
    for sx in (-1, 1):
        for sy in (0, 1):
            cil(f"Retro_pe_{sx}_{sy}", (sx * (W / 2 - 0.06), -0.08 - sy * (D - 0.18), 0.05), 0.022, 0.10, cromo, r, r2=0.014)

def frigobar(r):
    """Frigobar preto fosco: 0,48 × 0,52 × 0,85 m."""
    preto = M("Frigobar_preto", "#1A1B1D", 0.45)
    friso = M("Frigobar_friso", "#2A2B2E", 0.35, 0.3)
    W, D, H = 0.48, 0.48, 0.85
    caixa("Fb_corpo", -W / 2, W / 2, -D, 0.0, 0.02, H, preto, r, bev=0.01)
    caixa("Fb_porta", -W / 2 + 0.005, W / 2 - 0.005, -D - 0.04, -D, 0.04, H - 0.01, preto, r, bev=0.012)
    caixa("Fb_puxador", W / 2 - 0.045, W / 2 - 0.025, -D - 0.06, -D - 0.035, 0.45, 0.75, friso, r, bev=0.005)
    caixa("Fb_grade", -W / 2 + 0.05, W / 2 - 0.05, -D - 0.042, -D - 0.04, 0.05, 0.09, friso, r)
    for sx in (-1, 1):
        for sy in (0, 1):
            cil(f"Fb_pe_{sx}_{sy}", (sx * (W / 2 - 0.05), -0.06 - sy * (D - 0.14), 0.01), 0.018, 0.02, preto, r)

def micro_ondas(r):
    """Micro-ondas de 20 L, preto com porta espelhada: 0,46 × 0,36 × 0,27 m."""
    preto = M("Micro_preto", "#1C1D20", 0.4)
    vidro = M("Micro_vidro", "#0A0B0D", 0.06, 0.2)
    inox = M("Inox_escovado", "#C9CCCF", 0.32, 0.9)
    W, D, H = 0.46, 0.34, 0.27
    caixa("Mo_corpo", -W / 2, W / 2, -D, 0.0, 0.012, H, preto, r, bev=0.01)
    caixa("Mo_porta", -W / 2 + 0.008, 0.08, -D - 0.022, -D, 0.022, H - 0.01, vidro, r, bev=0.004)
    caixa("Mo_puxador", 0.06, 0.075, -D - 0.045, -D - 0.022, 0.05, H - 0.04, inox, r, bev=0.004)
    caixa("Mo_painel", 0.09, W / 2 - 0.008, -D - 0.01, -D, 0.022, H - 0.01, preto, r, bev=0.003)
    caixa("Mo_visor", 0.115, 0.205, -D - 0.012, -D - 0.01, H - 0.06, H - 0.03, M("Micro_visor", "#0B2A22", 0.2), r)
    for i in range(4):
        for j in range(3):
            caixa(f"Mo_botao_{i}_{j}", 0.112 + j * 0.033, 0.137 + j * 0.033, -D - 0.014, -D - 0.01, 0.07 + i * 0.03, 0.09 + i * 0.03, M("Micro_botao", "#3A3C40", 0.5), r, bev=0.002)
    for sx in (-1, 1):
        for sy in (0, 1):
            cil(f"Mo_pe_{sx}_{sy}", (sx * (W / 2 - 0.04), -0.04 - sy * (D - 0.08), 0.006), 0.012, 0.012, preto, r)

# ================================================================ plantas
P_OVAL = lambda t: math.sin(math.pi * min(t, 1)) ** 0.7
P_CORACAO = lambda t: math.sin(math.pi * t ** 0.72) * (1 - 0.15 * t)
P_LIRA = lambda t: math.sin(math.pi * t ** 1.35) ** 0.75
P_ESPADA = lambda t: min(1, t * 10) ** 0.5 * (1 - t ** 2.5)
P_REDONDA = lambda t: math.sqrt(max(0.0, 1 - (2 * t - 1) ** 2))
def P_MONSTERA(t):
    b = math.sin(math.pi * t ** 0.8)
    if 0.12 < t < 0.92: b *= 1 - 0.72 * max(0.0, math.cos(2 * math.pi * 5.5 * t)) ** 6
    return b
def P_FRONDE(t):
    b = math.sin(math.pi * t ** 0.9) * (1 - t) ** 0.3
    return b * (1 - 0.8 * max(0.0, math.cos(2 * math.pi * 16 * t)) ** 4)

def vaso(r, nome, rb, rt, h, mat, z0=0.0, terra=True, borda=0.0):
    perfil = [(rb * 0.92, z0), (rb, z0 + 0.01), (rt, z0 + h)]
    if borda: perfil += [(rt + borda, z0 + h), (rt + borda, z0 + h - 0.03)]
    solido(f"{nome}_vaso", perfil, mat, r, fechar_base=True, seg=48)
    solido(f"{nome}_vaso_dentro", [(rt * 0.97, z0 + h), (rt * 0.92, z0 + h - 0.06)], mat, r, seg=48)
    if terra:
        solido(f"{nome}_terra", [(rt * 0.93, z0 + h - 0.035), (0.001, z0 + h - 0.03)], M("Terra", "#3B2A1E", 0.95), r, seg=32)
    return z0 + h - 0.035

def costela_adao(r):
    """Costela-de-adão (Monstera) num cesto de palha: ~0,85 m de altura, 0,90 m de copa."""
    rng = np.random.default_rng(21)
    topo = vaso(r, "Monstera", 0.17, 0.20, 0.32, M("Cesto_palha", "#C8A673", 0.85, tex=tex_trama("cesto_palha.jpg")))
    folhas, caules = Acc(), Acc()
    for k in range(9):
        yaw = 2 * math.pi * k / 9 + rng.uniform(-0.3, 0.3)
        h = rng.uniform(0.35, 0.65); dist = rng.uniform(0.08, 0.22)
        b = Vector((math.cos(yaw) * dist, math.sin(yaw) * dist, topo + h))
        caule(caules, [(math.cos(yaw) * 0.02, math.sin(yaw) * 0.02, topo), (b.x * 0.4, b.y * 0.4, topo + h * 0.6), tuple(b)], 0.009)
        folha(folhas, b, yaw, rng.uniform(0.15, 0.55), rng.uniform(0.30, 0.40), rng.uniform(0.15, 0.19), P_MONSTERA, curva=0.35, dobra=0.12, n=70)
    criar("Monstera_folhas", folhas, mat2("Folha_monstera", "#2F5A2C", 0.55, tex=tex_folha("folha_monstera.jpg", "#2F5A2C", "#5E8A4E")), r)
    criar("Monstera_caules", caules, M("Caule_verde", "#4F6E3A", 0.6), r)

def figueira_lira(r):
    """Figueira-lira (Ficus lyrata) num vaso de cerâmica branca: ~1,60 m."""
    rng = np.random.default_rng(31)
    topo = vaso(r, "Lyrata", 0.14, 0.17, 0.34, M("Ceramica_branca", "#EFEDE8", 0.3))
    tronco = [(0, 0, topo), (0.02, 0.01, topo + 0.4), (-0.01, 0.02, topo + 0.8), (0.01, 0.0, 1.45)]
    folhas, caules = Acc(), Acc()
    caule(caules, tronco, 0.018, seg=8)
    for k in range(20):
        t = 0.30 + 0.70 * k / 19
        zc = topo + 0.25 + (1.45 - topo - 0.25) * t
        yaw = k * 2.4 + rng.uniform(-0.2, 0.2)
        b = Vector((math.cos(yaw) * 0.03, math.sin(yaw) * 0.03, zc))
        folha(folhas, b, yaw, rng.uniform(0.0, 0.6), rng.uniform(0.22, 0.30), rng.uniform(0.09, 0.12), P_LIRA, curva=0.25, dobra=0.2, n=14)
    criar("Lyrata_folhas", folhas, mat2("Folha_lyrata", "#2E5530", 0.35, tex=tex_folha("folha_lyrata.jpg", "#335C33", "#8FAF6E", nervuras=7)), r)
    criar("Lyrata_tronco", caules, M("Tronco", "#6B5A45", 0.85), r)

def espada_sao_jorge(r):
    """Espada-de-são-jorge num vaso de cimento: ~0,95 m."""
    rng = np.random.default_rng(41)
    topo = vaso(r, "Espada", 0.13, 0.15, 0.28, M("Cimento", "#9C9A95", 0.9))
    folhas = Acc()
    for k in range(13):
        yaw = rng.uniform(0, 2 * math.pi); d = rng.uniform(0, 0.08)
        b = (math.cos(yaw) * d, math.sin(yaw) * d, topo - 0.02)
        folha(folhas, b, yaw, math.radians(rng.uniform(75, 88)), rng.uniform(0.45, 0.68), rng.uniform(0.025, 0.04), P_ESPADA,
              curva=0.03, dobra=0.5, torcao=rng.uniform(-0.8, 0.8), n=12)
    criar("Espada_folhas", folhas, mat2("Folha_espada", "#2B4A2E", 0.45, tex=tex_espada("folha_espada.jpg")), r)

def pilea(r):
    """Pilea (planta-dinheiro-chinesa) num vasinho terracota, para mesa ou prateleira: ~0,28 m."""
    rng = np.random.default_rng(51)
    topo = vaso(r, "Pilea", 0.055, 0.07, 0.10, M("Terracota", "#B86A45", 0.8))
    folhas, caules = Acc(), Acc()
    for k in range(16):
        yaw = k * 2.4; h = rng.uniform(0.06, 0.17); d = rng.uniform(0.04, 0.10)
        b = Vector((math.cos(yaw) * d, math.sin(yaw) * d, topo + h))
        caule(caules, [(0, 0, topo), (b.x * 0.5, b.y * 0.5, topo + h * 0.8), tuple(b)], 0.003, seg=5)
        s = rng.uniform(0.045, 0.065)
        folha(folhas, b - Vector((math.cos(yaw), math.sin(yaw), 0)) * s * 0.5, yaw, rng.uniform(0.1, 0.5), s, s * 0.5, P_REDONDA, curva=0.1, dobra=0.05, n=10)
    criar("Pilea_folhas", folhas, mat2("Folha_pilea", "#4C7A3A", 0.45), r)
    criar("Pilea_caules", caules, M("Caule_verde", "#4F6E3A", 0.6), r)

def ramas(folhas, caules, rng, origem, n, comp, esp=0.11):
    """Ramas pendentes (jiboia): descem da borda do vaso, com folhas-coração alternadas."""
    for k in range(n):
        ang = rng.uniform(-1.2, 1.2) - math.pi / 2  # para a frente (−Y), espalhadas
        L = comp * rng.uniform(0.5, 1.0)
        pts = []
        for i in range(12):
            t = i / 11
            pts.append(Vector((origem[0] + math.cos(ang) * (0.06 + 0.10 * t) + 0.04 * math.sin(7 * t + k),
                               origem[1] + math.sin(ang) * (0.06 + 0.08 * t),
                               origem[2] + 0.03 - L * t ** 1.2)))
        caule(caules, pts, 0.004, seg=5)
        for i in range(1, 11):
            p = pts[i]; lado = 1 if i % 2 else -1
            yaw = ang + lado * 1.2 + rng.uniform(-0.3, 0.3)
            folha(folhas, p, yaw, rng.uniform(-0.6, 0.1), esp * rng.uniform(0.6, 1.0), esp * 0.42, P_CORACAO, curva=0.1, dobra=0.15, n=8)

def jiboia_parede(r):
    """Jiboia num vaso meia-lua de parede (cerâmica branca), com ramas de ~0,8 m."""
    rng = np.random.default_rng(61)
    ceramica = M("Ceramica_branca", "#EFEDE8", 0.3)
    a = Acc()
    for j, (R, z) in enumerate([(0.10, -0.12), (0.13, 0.0)]):
        pass
    # meia-lua: semicírculo encostado na parede (y = 0), boca em cima
    seg = 24; perfil = [(0.085, -0.13), (0.11, -0.05), (0.12, 0.05)]
    aneis = []
    for rr, z in perfil:
        anel = []
        for k in range(seg + 1):
            t = math.pi + math.pi * k / seg  # de 180° a 360°: frente (−Y)
            anel.append(len(a.v)); a.v.append((rr * math.cos(t), rr * math.sin(t) * 0.8, z))
        aneis.append(anel)
    for j in range(len(perfil) - 1):
        for k in range(seg):
            a.face([aneis[j][k], aneis[j][k + 1], aneis[j + 1][k + 1], aneis[j + 1][k]], [(0, 0), (1, 0), (1, 1), (0, 1)])
    ic = len(a.v); a.v.append((0, 0, -0.13))
    for k in range(seg): a.face([ic, aneis[0][k + 1], aneis[0][k]], [(0, 0), (1, 0), (0, 1)])
    criar("Jiboia_vaso", a, mat2("Ceramica_branca_vaso", "#EFEDE8", 0.3), r)
    caixa("Jiboia_placa", -0.12, 0.12, -0.012, 0.0, -0.13, 0.05, ceramica, r, bev=0.004)
    criar_terra = Acc(); torno(criar_terra, [(0.11, 0.03), (0.001, 0.035)], (0, -0.045, 0), seg=24, sy=0.5)
    criar("Jiboia_terra", criar_terra, M("Terra", "#3B2A1E", 0.95), r)
    folhas, caules = Acc(), Acc()
    ramas(folhas, caules, rng, (0, -0.05, 0.04), 7, 0.85)
    for k in range(6):  # folhas no topo do vaso
        yaw = rng.uniform(-math.pi, 0)
        folha(folhas, (0.05 * math.cos(yaw), -0.05 + 0.03 * math.sin(yaw), 0.04), yaw, rng.uniform(0.3, 0.9), 0.11, 0.05, P_CORACAO, curva=0.15, n=8)
    criar("Jiboia_folhas", folhas, mat2("Folha_jiboia", "#3F7A35", 0.45, tex=tex_folha("folha_jiboia.jpg", "#3F7A35", "#B7C76A", nervuras=6)), r)
    criar("Jiboia_ramas", caules, M("Caule_verde", "#4F6E3A", 0.6), r)

def samambaia_parede(r):
    """Samambaia num cachepô de madeira preso à parede (prateleira): ~0,7 m de largura."""
    rng = np.random.default_rng(71)
    madeira = M("Madeira_clara", "#C9A070", 0.6, tex=tex_madeira("madeira_clara.jpg", "#CDA474", "#9C7246", seed=17))
    caixa("Samambaia_placa", -0.15, 0.15, -0.015, 0.0, -0.18, 0.10, madeira, r, bev=0.003)
    caixa("Samambaia_suporte", -0.10, 0.10, -0.17, -0.015, -0.12, -0.105, madeira, r, bev=0.002)
    topo = vaso(r, "Samambaia", 0.07, 0.085, 0.12, M("Terracota", "#B86A45", 0.8), z0=-0.105)
    for o in _m().COL.objects:
        if o.name.startswith("Samambaia_vaso") or o.name.startswith("Samambaia_terra"): o.location.y = -0.09
    folhas = Acc()
    for k in range(22):
        yaw = rng.uniform(-math.pi, 0); elev = rng.uniform(-0.2, 0.9)
        folha(folhas, (0.03 * math.cos(yaw), -0.09 + 0.03 * math.sin(yaw), topo), yaw, elev, rng.uniform(0.35, 0.55), rng.uniform(0.05, 0.07),
              P_FRONDE, curva=0.6, dobra=0.1, n=64)
    criar("Samambaia_frondes", folhas, mat2("Folha_samambaia", "#4D7F36", 0.5), r)

def macrame(r):
    """Jiboia num vaso pendurado no teto por um macramê de algodão cru: ~1,1 m de altura."""
    rng = np.random.default_rng(81)
    algodao = M("Algodao_cru", "#E8DFCC", 0.95)
    zv = -0.75
    caule(acc := Acc(), [(0, 0, 0), (0, 0, -0.08)], 0.012)
    cil("Macrame_gancho", (0, 0, -0.01), 0.025, 0.02, M("Latao", "#B8955A", 0.3, 1.0), r)
    cil("Macrame_argola", (0, 0, -0.10), 0.03, 0.006, M("Madeira_clara", "#C9A070", 0.6), r, eixo=(1, 0, 0))
    cordas = Acc()
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        p = lambda rr, z: (rr * math.cos(a), rr * math.sin(a), z)
        caule(cordas, [p(0.0, -0.12), p(0.04, -0.35), p(0.08, -0.55), p(0.11, zv + 0.12), p(0.12, zv + 0.02), p(0.05, zv - 0.06), p(0.0, zv - 0.10)], 0.005, seg=5)
    solido("Macrame_no", [(0.015, -0.16), (0.02, -0.12), (0.012, -0.10)], algodao, r, seg=12)
    criar("Macrame_cordas", cordas, algodao, r)
    cil("Macrame_franja", (0, 0, zv - 0.22), 0.025, 0.24, algodao, r, r2=0.012)
    topo = vaso(r, "Macrame", 0.09, 0.11, 0.15, M("Ceramica_terracota_clara", "#D9A47F", 0.5), z0=zv - 0.08)
    folhas, caules = Acc(), Acc()
    ramas(folhas, caules, rng, (0, 0.0, topo), 6, 0.55, esp=0.09)
    criar("Macrame_folhas", folhas, mat2("Folha_jiboia", "#3F7A35", 0.45), r)
    criar("Macrame_ramas", caules, M("Caule_verde", "#4F6E3A", 0.6), r)

# ================================================================ luminárias
def cupula(nome, perfil, mat, pai, **kw):
    return solido(f"Cupula_{nome}", perfil, mat, pai, **kw)

def lampada(nome, pai, centro, r=0.03):
    return solido(f"{nome}_lampada", esfera_perfil(r, 0.0, 10), emissor("lampada"), pai, centro=centro, seg=20)

@com_luzes
def lum_arco(r):
    """Luminária de arco: base de mármore, haste em arco e cúpula metálica; alcance de 1,5 m, altura 2,0 m."""
    preto = M("Metal_preto", "#1A1A1A", 0.35, 0.8)
    caixa("Arco_base", -0.15, 0.15, -0.15, 0.15, 0.0, 0.06, M("Marmore", "#EEEDEA", 0.25, tex=tex_marmore("marmore.jpg")), r, bev=0.006)
    tubo("Arco_haste", [(0, 0, 0.06), (0, 0, 0.9), (0, -0.2, 1.75), (0, -0.8, 2.05), (0, -1.35, 1.95), (0, -1.5, 1.78)], 0.012, preto, r)
    c = Vector((0, -1.5, 1.62))
    cupula("arco", [(0.005, 0.18), (0.05, 0.17), (0.12, 0.11), (0.17, 0.02), (0.18, 0.0)], preto, r, centro=c, seg=48)
    lampada("Arco", r, c + Vector((0, 0, 0.07)))
    luz(r, tuple(c + Vector((0, 0, 0.02))), "spot", (0, 0, -1), lumens=806, kelvin=2700, angulo=90, penumbra=0.6)

@com_luzes
def lum_tripe(r):
    """Luminária de chão tripé de madeira com cúpula de linho: 1,55 m."""
    madeira = M("Madeira_nogueira", "#7A4E2D", 0.5, tex=tex_madeira("madeira_nogueira_lum.jpg", "#7E512F", "#4A2C15", seed=23))
    for k in range(3):
        a = math.radians(90 + 120 * k)
        tubo(f"Tripe_perna_{k}", [(0.30 * math.cos(a), 0.30 * math.sin(a), 0.0), (0.12 * math.cos(a), 0.12 * math.sin(a), 0.8), (0.015 * math.cos(a), 0.015 * math.sin(a), 1.25)], 0.013, madeira, r)
    cil("Tripe_topo", (0, 0, 1.26), 0.022, 0.06, M("Latao", "#B8955A", 0.3, 1.0), r)
    linho = mat2("Emissor_linho", "#EDE6D8", 0.95, tex=tex_tecido("linho.jpg"))
    cupula("tripe", [(0.23, 1.22), (0.23, 1.55)], linho, r, seg=48)
    lampada("Tripe", r, (0, 0, 1.36))
    luz(r, (0, 0, 1.30), "ponto", lumens=806, kelvin=2700)

@com_luzes
def lum_coluna_papel(r):
    """Luminária de chão em coluna de papel de arroz (estilo japonês): 1,25 m."""
    preto = M("Metal_preto", "#1A1A1A", 0.35, 0.8)
    for k in range(3):
        a = math.radians(90 + 120 * k)
        tubo(f"Coluna_pe_{k}", [(0.10 * math.cos(a), 0.10 * math.sin(a), 0.0), (0.12 * math.cos(a), 0.12 * math.sin(a), 0.10)], 0.004, preto, r)
    papel = mat2("Emissor_papel_arroz", "#F3EEE3", 0.9, tex=tex_papel_arroz("papel_arroz.jpg"))
    perfil = [(0.13 + 0.006 * math.sin(i * math.pi * 11), 0.10 + 1.15 * i / 44) for i in range(45)]
    a = Acc(); torno(a, perfil, seg=40)
    criar("Cupula_coluna_papel", a, papel, r)
    lampada("Coluna", r, (0, 0, 0.62))
    luz(r, (0, 0, 0.45), "ponto", lumens=400, kelvin=2700)
    luz(r, (0, 0, 0.85), "ponto", lumens=400, kelvin=2700)

@com_luzes
def lum_cogumelo(r):
    """Luminária de mesa cogumelo, vidro leitoso âmbar: 0,32 m."""
    vidro = mat2("Emissor_vidro_ambar", "#E9C9A0", 0.2)
    solido("Cogumelo_pe", [(0.09, 0.0), (0.09, 0.012), (0.05, 0.03), (0.03, 0.08), (0.028, 0.22), (0.001, 0.22)], vidro, r, seg=48, fechar_base=True)
    cupula("cogumelo", [(0.03, 0.215), (0.16, 0.22), (0.17, 0.235)] + [(0.17 * math.cos(a), 0.235 + 0.085 * math.sin(a)) for a in np.linspace(0.1, math.pi / 2, 10)],
           vidro, r, seg=48)
    luz(r, (0, 0, 0.25), "ponto", lumens=450, kelvin=2700)

@com_luzes
def lum_globo_mesa(r):
    """Abajur de mesa com globo de vidro opalino sobre base de latão: 0,48 m."""
    latao = M("Latao", "#B8955A", 0.3, 1.0)
    cil("Globo_base", (0, 0, 0.01), 0.07, 0.02, latao, r, bev=0.004)
    cil("Globo_haste", (0, 0, 0.13), 0.008, 0.22, latao, r)
    cil("Globo_colar", (0, 0, 0.245), 0.03, 0.02, latao, r)
    cupula("globo_mesa", esfera_perfil(0.12, 0.37, 18, de=0.6), mat2("Emissor_opalino", "#F6F4EF", 0.25), r, seg=40)
    luz(r, (0, 0, 0.37), "ponto", lumens=450, kelvin=2700)

@com_luzes
def lum_articulada(r):
    """Luminária articulada de escrivaninha, preta: braço de 0,70 m."""
    preto = M("Metal_preto", "#1A1A1A", 0.35, 0.8)
    cil("Artic_base", (0, 0, 0.012), 0.08, 0.024, preto, r, bev=0.005)
    tubo("Artic_braco_1", [(0, 0.0, 0.024), (0, -0.05, 0.30), (0, -0.08, 0.40)], 0.008, preto, r)
    tubo("Artic_braco_2", [(0, -0.08, 0.40), (0, -0.25, 0.43), (0, -0.33, 0.40)], 0.008, preto, r)
    for p in ((0, 0, 0.03), (0, -0.08, 0.40)): cil(f"Artic_junta_{p[2]}", p, 0.016, 0.03, preto, r, eixo=(1, 0, 0))
    c = Vector((0, -0.38, 0.33)); d = Vector((0, -0.35, -1)).normalized()
    cab = raiz("Artic_cabeca", r); cab.location = c; cab.rotation_euler = Vector((0, 0, -1)).rotation_difference(d).to_euler()
    cupula("articulada", [(0.075, -0.09), (0.07, -0.06), (0.04, 0.0), (0.02, 0.03), (0.001, 0.035)], preto, cab, seg=40)
    lampada("Artic", cab, (0, 0, -0.03), r=0.022)
    luz(r, tuple(c + d * 0.07), "spot", tuple(d), lumens=450, kelvin=3000, angulo=70, penumbra=0.4)

@com_luzes
def pendente_palha(r):
    """Pendente de palha (domo de 0,50 m), fio de 0,70 m; origem no teto."""
    preto = M("Metal_preto", "#1A1A1A", 0.35, 0.8)
    cil("Palha_canopla", (0, 0, -0.015), 0.055, 0.03, preto, r, bev=0.004)
    cil("Palha_fio", (0, 0, -0.38), 0.003, 0.70, preto, r, seg=8)
    palha = mat2("Palha_trama", "#C8A673", 0.85, tex=tex_trama("palha_luminaria.jpg", "#D2B080", "#8C6A3C", fios=36))
    cupula("palha", [(0.25, -0.98), (0.245, -0.93), (0.21, -0.85), (0.13, -0.77), (0.04, -0.73), (0.012, -0.73)], palha, r, seg=56)
    lampada("Palha", r, (0, 0, -0.84))
    luz(r, (0, 0, -0.90), "ponto", lumens=806, kelvin=2700)

@com_luzes
def pendente_globo(r):
    """Pendente com globo de vidro opalino de 0,30 m, fio de 0,80 m; origem no teto."""
    latao = M("Latao", "#B8955A", 0.3, 1.0)
    cil("Globo_canopla", (0, 0, -0.015), 0.05, 0.03, latao, r, bev=0.004)
    cil("Globo_fio", (0, 0, -0.42), 0.0025, 0.80, M("Metal_preto", "#1A1A1A", 0.35, 0.8), r, seg=8)
    cil("Globo_soquete", (0, 0, -0.84), 0.03, 0.05, latao, r)
    cupula("globo_pendente", esfera_perfil(0.15, -1.0, 20, ate=math.pi - 0.45), mat2("Emissor_opalino", "#F6F4EF", 0.25), r, seg=40)
    luz(r, (0, 0, -1.0), "ponto", lumens=806, kelvin=2700)

@com_luzes
def plafon(r):
    """Plafon redondo de LED, 0,40 m, sobrepor; origem no teto."""
    caixa_ = M("Plafon_branco", "#F2F2F0", 0.4)
    cil("Plafon_corpo", (0, 0, -0.025), 0.20, 0.05, caixa_, r, bev=0.006)
    solido("Plafon_difusor", [(0.19, -0.05), (0.15, -0.07), (0.001, -0.075)], mat2("Emissor_acrilico", "#FBFAF7", 0.3), r, seg=56)
    luz(r, (0, 0, -0.095), "spot", (0, 0, -1), lumens=1600, kelvin=4000, angulo=150, penumbra=1.0)

@com_luzes
def trilho_spots(r):
    """Trilho eletrificado de 1,0 m com 3 spots pretos (GU10); origem no centro do trilho, no teto."""
    preto = M("Metal_preto", "#1A1A1A", 0.35, 0.8)
    caixa("Trilho", -0.5, 0.5, -0.0175, 0.0175, -0.035, 0.0, preto, r, bev=0.002)
    for i, (x, inc) in enumerate(((-0.35, 25), (0.0, 20), (0.35, 25))):
        s = raiz(f"Spot_{i}", r); s.location = (x, 0, -0.035)
        d = Vector((0, -math.sin(math.radians(inc)), -math.cos(math.radians(inc))))
        caixa(f"Spot_{i}_adaptador", -0.02, 0.02, -0.015, 0.015, -0.03, 0.0, preto, s)
        cab = raiz(f"Spot_{i}_cabeca", s); cab.location = (0, 0, -0.06); cab.rotation_euler = Vector((0, 0, -1)).rotation_difference(d).to_euler()
        cil(f"Spot_{i}_corpo", (0, 0, -0.05), 0.033, 0.10, preto, cab, bev=0.003)
        solido(f"Spot_{i}_lente", [(0.026, -0.098), (0.001, -0.099)], emissor("spot"), cab, seg=24)
        p = Vector((x, 0, -0.035 - 0.06)) + d * 0.12
        luz(r, tuple(p), "spot", tuple(d), lumens=400, kelvin=3000, angulo=36, penumbra=0.35)

@com_luzes
def arandela(r):
    """Arandela de parede com braço de latão e globo opalino de 0,15 m; origem no centro da canopla."""
    latao = M("Latao", "#B8955A", 0.3, 1.0)
    cil("Arandela_canopla", (0, -0.01, 0), 0.055, 0.02, latao, r, eixo=(0, 1, 0), bev=0.004)
    tubo("Arandela_braco", [(0, -0.02, 0), (0, -0.10, 0.0), (0, -0.16, 0.04), (0, -0.17, 0.07)], 0.007, latao, r)
    cil("Arandela_soquete", (0, -0.17, 0.085), 0.022, 0.03, latao, r)
    cupula("arandela", esfera_perfil(0.075, 0.17, 16, de=0.55), mat2("Emissor_opalino", "#F6F4EF", 0.25), r, centro=(0, -0.17, 0), seg=36)
    luz(r, (0, -0.17, 0.17), "ponto", lumens=450, kelvin=2700)

# ================================================================ quadros (artes originais)
def _f(nome, tam): return ImageFont.truetype(os.path.join(FONTES, nome), tam)

def papel(im, forca=7, seed=0):
    a = np.asarray(im, np.float32)
    g = np.random.default_rng(seed).normal(0, forca, a.shape[:2])[..., None]
    return Image.fromarray((a + g).clip(0, 255).astype(np.uint8))

def com_passepartout(arte, margem=0.09, cor="#F4F1EA"):
    w, h = arte.size; m = int(min(w, h) * margem)
    im = Image.new("RGB", (w + 2 * m, h + 2 * m), rgb(cor)); im.paste(arte, (m, m))
    d = ImageDraw.Draw(im); d.rectangle([m - 2, m - 2, m + w + 1, m + h + 1], outline=(205, 200, 190), width=3)
    return im

def arte_arcos(w=900, h=1260):
    im = Image.new("RGB", (w, h), rgb("#EFE4D3")); d = ImageDraw.Draw(im)
    cores = ["#C2643D", "#E6B38A", "#8A9A78", "#D99B4E", "#B9785A", "#EFE4D3"]
    cx, base, R, b = w / 2, h * 0.70, w * 0.40, w * 0.062
    for i, c in enumerate(cores):
        r_ = R - i * b
        d.pieslice([cx - r_, base - r_, cx + r_, base + r_], 180, 360, fill=rgb(c))
        d.rectangle([cx - r_, base, cx + r_, base + h * 0.12], fill=rgb(c))
    d.ellipse([w * 0.70, h * 0.12, w * 0.82, h * 0.12 + w * 0.12], fill=rgb("#D99B4E"))
    d.text((w / 2, h * 0.92), "terra & sol", font=_f("Inter-Light.otf", 30), fill=rgb("#6B4E3D"), anchor="mm")
    return papel(im, seed=1)

def arte_sol(w=900, h=1260):
    im = Image.new("RGB", (w, h), rgb("#F1E7D6")); d = ImageDraw.Draw(im)
    horiz = h * 0.56; R = w * 0.27
    d.ellipse([w / 2 - R, horiz - R * 1.25, w / 2 + R, horiz + R * 0.75], fill=rgb("#D9822B"))
    d.rectangle([0, horiz, w, h], fill=rgb("#F1E7D6"))
    cores = ["#2F4858", "#7A9E9F", "#2F4858", "#E8B07A", "#7A9E9F", "#2F4858"]
    for i in range(14):
        y0 = horiz + 12 + i * 38
        pts = [(x, y0 + 7 * math.sin(x / 55 + i)) for x in range(0, w + 10, 10)]
        d.line(pts, fill=rgb(cores[i % len(cores)]), width=14)
    d.text((w / 2, h * 0.08), "VERÃO", font=_f("Inter-Medium.otf", 44), fill=rgb("#2F4858"), anchor="mm")
    return papel(im, seed=2)

def blob(d, cx, cy, R, cor, seed, k=(3, 5)):
    r = np.random.default_rng(seed); fases = r.uniform(0, 6.3, 3)
    pts = []
    for i in range(120):
        t = 2 * math.pi * i / 120
        rr = R * (1 + 0.14 * math.sin(k[0] * t + fases[0]) + 0.08 * math.sin(k[1] * t + fases[1]))
        pts.append((cx + rr * math.cos(t), cy + rr * math.sin(t) * 1.1))
    d.polygon(pts, fill=rgb(cor))

def arte_linha(w=900, h=1125):
    im = Image.new("RGB", (w, h), rgb("#F3EFE7")); d = ImageDraw.Draw(im)
    blob(d, w * 0.38, h * 0.42, w * 0.22, "#D7A58A", 4)
    blob(d, w * 0.63, h * 0.62, w * 0.16, "#A8B59A", 9)
    pts = []
    for i in range(900):
        t = 2 * math.pi * i / 899
        x = w / 2 + w * 0.30 * math.sin(t) + w * 0.08 * math.sin(3 * t + 1) + w * 0.04 * math.cos(5 * t)
        y = h / 2 + h * 0.26 * math.sin(2 * t + 0.6) + h * 0.06 * math.cos(3 * t)
        pts.append((x, y))
    d.line(pts, fill=rgb("#1E1C1A"), width=6, joint="curve")
    return papel(im, seed=3)

def alga(d, x0, y0, comp, larg, cor, seed, k=4, inclina=0.0):
    r = np.random.default_rng(seed); ph = r.uniform(0, 6)
    esq, dir_ = [], []
    for i in range(60):
        t = i / 59
        ax = x0 + inclina * comp * t + 0.06 * comp * math.sin(3 * t + ph); ay = y0 - comp * t
        wt = larg * (0.25 + 0.75 * abs(math.sin(k * math.pi * t + ph))) * (1 - t) ** 0.4
        esq.append((ax - wt, ay)); dir_.append((ax + wt, ay))
    d.polygon(esq + dir_[::-1], fill=rgb(cor))

def arte_recortes(w=900, h=1260):
    im = Image.new("RGB", (w, h), rgb("#F2EBDD")); d = ImageDraw.Draw(im)
    alga(d, w * 0.30, h * 0.92, h * 0.62, w * 0.09, "#2D4B9A", 1, 4, 0.1)
    alga(d, w * 0.66, h * 0.90, h * 0.50, w * 0.08, "#E07A5F", 2, 3, -0.15)
    alga(d, w * 0.50, h * 0.95, h * 0.30, w * 0.06, "#2F6B4F", 3, 2, 0.05)
    for i, (x, y) in enumerate(((0.18, 0.2), (0.78, 0.22), (0.55, 0.12), (0.85, 0.55))):
        blob(d, w * x, h * y, w * 0.035, "#E3A72F" if i % 2 else "#2D4B9A", 30 + i, k=(5, 7))
    return papel(im, seed=4)

def arte_botanica(w=900, h=1200):
    im = Image.new("RGB", (w, h), rgb("#F1ECE0")); d = ImageDraw.Draw(im)
    cx, base, L, W = w / 2, h * 0.86, h * 0.62, w * 0.30
    esq, dir_ = [], []
    for i in range(301):
        t = i / 300; wt = W * P_MONSTERA(t)
        x = cx + 0.08 * L * math.sin(t * 2.2); y = base - L * t
        esq.append((x - wt, y)); dir_.append((x + wt, y))
    d.polygon(esq + dir_[::-1], fill=rgb("#41634A"))
    d.line([((esq[i][0] + dir_[i][0]) / 2, esq[i][1]) for i in range(0, 301, 5)], fill=rgb("#9DB592"), width=5)
    d.line([(cx, base), (cx - 10, base + h * 0.08)], fill=rgb("#41634A"), width=8)
    d.text((w / 2, h * 0.07), "Monstera deliciosa", font=ImageFont.truetype(SERIF, 46), fill=rgb("#41634A"), anchor="mm")
    d.text((w / 2, h * 0.955), "Nº 04 · ARACEAE", font=_f("Inter-Light.otf", 24), fill=rgb("#6E7B6A"), anchor="mm")
    return papel(im, seed=5)

def arte_montanhas(w=1400, h=1000):
    y = np.arange(h, dtype=np.float32)[:, None] / h
    ceu = (np.array(rgb("#F6D9BE"), np.float32) * (1 - y) + np.array(rgb("#EFB894"), np.float32) * y)
    a = np.repeat(ceu[:, None, :], w, axis=1).reshape(h, w, 3)
    im = Image.fromarray(a.astype(np.uint8)); d = ImageDraw.Draw(im)
    d.ellipse([w * 0.62, h * 0.18, w * 0.62 + 170, h * 0.18 + 170], fill=rgb("#F4F0E6"))
    cores = ["#E3BFA0", "#CF936A", "#A8623F", "#6B3E2E"]
    for i, c in enumerate(cores):
        r = np.random.default_rng(10 + i); ph = r.uniform(0, 6, 3)
        topo = h * (0.42 + 0.13 * i)
        pts = [(x, topo - 90 * math.sin(x / w * 2.4 + ph[0]) - 40 * math.sin(x / w * 6.1 + ph[1]) - 14 * math.sin(x / w * 17 + ph[2])) for x in range(0, w + 20, 20)]
        d.polygon(pts + [(w, h), (0, h)], fill=rgb(c))
    return papel(im, seed=6)

def arte_bauhaus(w=900, h=1260):
    im = Image.new("RGB", (w, h), rgb("#EDE4D3")); d = ImageDraw.Draw(im)
    m, cw, ch = 60, (w - 120) / 2, (h - 220) / 3
    C = {k: rgb(v) for k, v in dict(am="#E0A526", fe="#B5502E", az="#22385C", pr="#1D1B19", sa="#9AA58B").items()}
    cel = lambda i, j: (m + i * cw, m + j * ch, m + (i + 1) * cw, m + (j + 1) * ch)
    x0, y0, x1, y1 = cel(0, 0); d.rectangle(cel(0, 0), fill=C["az"]); d.ellipse([x0 + 30, y0 + 30, x1 - 30, y1 - 30], fill=C["am"])
    x0, y0, x1, y1 = cel(1, 0); d.pieslice([x0, y0, x1 + cw, y1 + ch], 180, 270, fill=C["fe"])
    x0, y0, x1, y1 = cel(0, 1); d.pieslice([x0, y0 + ch / 2 - cw / 2, x1, y0 + ch / 2 + cw / 2], 270, 90, fill=C["pr"])
    x0, y0, x1, y1 = cel(1, 1); d.rectangle(cel(1, 1), fill=C["sa"]); d.pieslice([x0 - cw / 2, y0, x0 + cw / 2, y1], 270, 90, fill=C["am"])
    x0, y0, x1, y1 = cel(0, 2); d.rectangle(cel(0, 2), fill=C["fe"]); d.pieslice([x0, y0, x1, y1 + ch], 180, 360, fill=C["az"])
    x0, y0, x1, y1 = cel(1, 2); d.ellipse([x0 + 40, y0 + 40, x0 + 40 + (x1 - x0) * 0.45, y0 + 40 + (x1 - x0) * 0.45], fill=C["pr"]); d.rectangle([x0 + cw * 0.5, y0 + ch * 0.5, x1 - 20, y1 - 20], fill=C["am"])
    d.text((m, h - 90), "forma e cor", font=_f("Inter-Bold.otf", 40), fill=C["pr"], anchor="ls")
    d.text((w - m, h - 90), "1919 — 1933", font=_f("Inter-Light.otf", 30), fill=C["pr"], anchor="rs")
    return papel(im, seed=7)

def arte_jardim(w=900, h=1260):
    im = Image.new("RGB", (w, h), rgb("#EEE7DA")); d = ImageDraw.Draw(im)
    verde, chao = rgb("#3E5641"), rgb("#D9C9AE")
    fuga, hz = (w / 2, h * 0.52), h * 0.52
    d.polygon([(w * 0.42, h), (w * 0.58, h), fuga], fill=chao)
    for lado in (-1, 1):
        for i in range(7):
            s = 0.72 ** i
            x = w / 2 + lado * (w * 0.40) * s; base = hz + (h * 0.88 - hz) * s
            topo = base - h * 0.62 * s
            d.polygon([(x - 8 * s, base), (x + 8 * s, base), (x + 4 * s, topo), (x - 4 * s, topo)], fill=verde)
            L = 125 * s
            for k in range(11):
                ang = math.radians(-180 + 18 * k + 4 * math.sin(k + i))
                pts = [(x + L * t * math.cos(ang), topo + L * t * math.sin(ang) + L * 0.75 * t * t) for t in np.linspace(0, 1, 12)]
                d.line(pts, fill=verde, width=max(1, int(5 * s)))
                for j in range(2, 12):  # folíolos pendentes
                    px, py = pts[j]; ll = L * 0.22 * (1 - j / 14)
                    for sgn in (-1, 1):
                        d.line([(px, py), (px + sgn * ll * 0.35, py + ll)], fill=verde, width=max(1, int(3 * s)))
    d.text((w / 2, h * 0.085), "JARDIM  BOTÂNICO", font=_f("Inter-SemiBold.otf", 52), fill=verde, anchor="mm")
    d.text((w / 2, h * 0.135), "RIO DE JANEIRO · 1808", font=_f("Inter-Light.otf", 26), fill=verde, anchor="mm")
    return papel(im, seed=8)

def arte_xadrez(w=900, h=1125):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    f = 2 * math.pi / 150
    u = xx * f + 0.9 * np.sin(yy * f * 0.5); v = yy * f + 0.9 * np.sin(xx * f * 0.5)
    m = (np.sin(u) * np.sin(v)) > 0
    a = np.where(m[..., None], np.array(rgb("#C9B8E0"), np.float32), np.array(rgb("#F3E3A6"), np.float32))
    return papel(Image.fromarray(a.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)), seed=9)

def arte_abstrato(w=1500, h=1000):
    r = np.random.default_rng(12)
    im = Image.new("RGB", (w, h), rgb("#E9E0D2")).convert("RGBA")
    for cor, n, larg in (("#D8C8AE", 6, 220), ("#B89F80", 4, 160), ("#8C7A62", 3, 90), ("#2B2620", 2, 26)):
        for _ in range(n):
            ov = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
            x0, y0 = r.uniform(0, w), r.uniform(0, h); ang = r.uniform(-0.6, 0.6); L = r.uniform(300, 900)
            pts = [(x0 + L * t * math.cos(ang), y0 + L * t * math.sin(ang) + 60 * math.sin(t * 4 + x0)) for t in np.linspace(0, 1, 30)]
            d.line(pts, fill=rgb(cor) + (int(r.uniform(150, 230)),), width=int(larg * r.uniform(0.6, 1.0)), joint="curve")
            im.alpha_composite(ov.filter(ImageFilter.GaussianBlur(2)))
    a = np.asarray(im.convert("RGB"), np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    tela = (((xx % 6) < 1) | ((yy % 6) < 1)).astype(np.float32)[..., None] * -10
    return papel(Image.fromarray((a + tela).clip(0, 255).astype(np.uint8)), forca=5, seed=10)

def arte_lua(w=600, h=800):
    im = Image.new("RGB", (w, h), rgb("#22252B")); d = ImageDraw.Draw(im)
    R = 38
    for i in range(7):
        cy = 110 + i * 97; cx = w / 2; f = i / 6
        d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=rgb("#E9DFC9"))
        off = (f - 0.5) * 4 * R
        if abs(f - 0.5) > 1e-3 and i not in (3,):
            d.ellipse([cx - R + off, cy - R, cx + R + off, cy + R], fill=rgb("#22252B"))
    return papel(im, seed=11)

def arte_vaso(w=600, h=800):
    im = Image.new("RGB", (w, h), rgb("#EADCC8")); d = ImageDraw.Draw(im)
    d.rectangle([0, h * 0.72, w, h], fill=rgb("#D8C3A5"))
    blob(d, w * 0.5, h * 0.62, w * 0.16, "#C2643D", 40, k=(2, 3))
    d.rectangle([w * 0.45, h * 0.45, w * 0.55, h * 0.56], fill=rgb("#C2643D"))
    for a, L in ((-0.4, 300), (0.15, 340), (0.5, 260)):
        x1, y1 = w / 2 + L * math.sin(a), h * 0.46 - L * math.cos(a)
        d.line([(w / 2, h * 0.47), (x1, y1)], fill=rgb("#3E5641"), width=5)
        d.ellipse([x1 - 18, y1 - 30, x1 + 18, y1 + 30], fill=rgb("#3E5641"))
    return papel(im, seed=12)

def arte_ondas(w=600, h=800):
    im = Image.new("RGB", (w, h), rgb("#F2ECE2")); d = ImageDraw.Draw(im)
    for i in range(16):
        y0 = 80 + i * 42
        d.line([(x, y0 + 16 * math.sin(x / 40 + i * 0.5)) for x in range(40, w - 39, 6)], fill=rgb("#C2643D" if i % 4 == 0 else "#7A8C83"), width=6)
    return papel(im, seed=13)

def tex_arte(nome, arte, passe=None):
    im = arte if passe is None else com_passepartout(arte, passe)
    return salvar(im, nome, q=90)

MOLD = {
    "preta": ("Moldura_preta", "#1C1B1A", 0.5, None),
    "carvalho": ("Moldura_carvalho_claro", "#C9A070", 0.5, ("moldura_carvalho_claro.jpg", "#CDA474", "#9C7246")),
    "dourada": ("Moldura_dourada", "#B99A5B", 0.3, None),
    "branca": ("Moldura_branca", "#F2F1EE", 0.45, None),
}
def mat_moldura(k):
    nome, cor, rug, t = MOLD[k]
    if t: return M(nome, cor, rug, tex=tex_madeira(t[0], t[1], t[2], veio=1.4, seed=19))
    return M(nome, cor, rug, 1.0 if k == "dourada" else 0.0)

def quadro_fn(arq, arte, L, A, mold="preta", barra=0.02, prof=0.025, passe=None):
    def fn(r):
        tex = tex_arte(arq, arte(), passe)
        moldura(arq.split(".")[0].title(), r, L, A, barra, prof, mat_moldura(mold), tex, "Arte_" + arq.split(".")[0])
    return fn

def tela_abstrata(r):
    tex = tex_arte("arte_abstrato_neutro.jpg", arte_abstrato())
    caixa("Tela_abstrata", -0.60, 0.60, -0.035, 0.0, -0.40, 0.40, M("Arte_abstrato", "#E9E0D2", 0.85, tex=tex), r,
          uvf=uv_frente(-0.60, 0.60, -0.40, 0.40))

def trio_galeria(r):
    artes = (("trio_lua.jpg", arte_lua), ("trio_vaso.jpg", arte_vaso), ("trio_ondas.jpg", arte_ondas))
    for i, (arq, fn) in enumerate(artes):
        p = raiz(f"trio_{i}", r); p.location.x = (i - 1) * 0.38
        moldura(f"Trio{i}", p, 0.30, 0.40, 0.012, 0.02, mat_moldura("carvalho" if i != 1 else "preta"), tex_arte(arq, fn(), 0.10), f"Arte_trio_{i}")

# ================================================================ móveis e têxteis das propostas de design (16/12/2026)
# Linha "quente e baixa": madeira clara (freijó) e escura (nogueira), linho cru, palhinha, juta. Medidas de modelos
# comuns no mercado brasileiro (confiança baixa; servem para planejar). Ver docs/design_interiores.md.
def mat_freijo(): return M("Madeira_freijo", "#B58A5E", 0.55, tex=tex_madeira("madeira_freijo.jpg", "#BF9467", "#7E5634", seed=61))
def mat_nogueira(): return M("Madeira_nogueira_movel", "#6E4529", 0.5, tex=tex_madeira("madeira_nogueira_movel.jpg", "#74492B", "#3E2312", seed=62))
def mat_linho(nome="Linho_cru", cor="#D8CDBB"): return M(nome, cor, 0.95, tex=tex_tecido(f"{nome.lower()}.jpg", cor))

def pe_palito(nome, pai, x, y, z1, r0=0.017, r1=0.011, mat=None, inclina=(0.0, 0.0)):
    """Pé cônico de madeira, do piso (z = 0) até z1, levemente aberto para fora."""
    topo = Vector((x, y, z1)); base = Vector((x + inclina[0], y + inclina[1], 0.0))
    d = topo - base
    cil(nome, tuple((topo + base) / 2), r1, d.length, mat or mat_nogueira(), pai, eixo=tuple(d), r2=r0, seg=16)

def sofa(r):
    """Sofá de 2 lugares em linho cru, base de madeira com pés palito: 1,50 × 0,82 × 0,78 m (assento a 0,43)."""
    L, P = 1.50, 0.82; x = L / 2
    linho, madeira = mat_linho(), mat_nogueira()
    caixa("Sofa_base", -x + 0.03, x - 0.03, -P + 0.04, -0.03, 0.13, 0.20, madeira, r, bev=0.01)
    for sx in (-1, 1):
        for y in (-0.10, -P + 0.12): pe_palito(f"Sofa_pe_{sx}_{y:.2f}", r, sx * (x - 0.10), y, 0.13, inclina=(sx * 0.02, 0))
        caixa(f"Sofa_braco_{sx}", sx * x - (0.15 if sx > 0 else 0), sx * x + (0 if sx > 0 else 0.15), -P, 0.0, 0.20, 0.62, linho, r, bev=0.05, seg=5)
    caixa("Sofa_encosto_base", -x + 0.14, x - 0.14, -0.20, 0.0, 0.20, 0.70, linho, r, bev=0.04, seg=4)
    for i, cx in enumerate((-0.30, 0.30)):
        caixa(f"Sofa_assento_{i}", cx - 0.30, cx + 0.30, -P + 0.02, -0.18, 0.20, 0.43, linho, r, bev=0.06, seg=6)
        a = raiz(f"Sofa_almofada_raiz_{i}", r); a.location = (cx, -0.24, 0.44); a.rotation_euler = (math.radians(-12), 0, 0)
        caixa(f"Sofa_almofada_{i}", -0.30, 0.30, -0.08, 0.08, 0.0, 0.36, linho, a, bev=0.07, seg=6)
    t = raiz("Sofa_manta_raiz", r); t.location = (0.55, -0.45, 0.43); t.rotation_euler = (0, math.radians(8), 0)
    caixa("Sofa_almofada_terracota", -0.20, 0.0, -0.10, 0.08, 0.0, 0.36, M("Linho_terracota", "#A9573A", 0.95), t, bev=0.07, seg=6)

def mesa_lateral(r):
    """Mesa lateral redonda de madeira, Ø 0,40 × 0,52 m, três pés palito."""
    cil("Lateral_tampo", (0, 0, 0.505), 0.20, 0.03, mat_nogueira(), r, bev=0.006, seg=48)
    for k in range(3):
        a = 2 * math.pi * k / 3
        pe_palito(f"Lateral_pe_{k}", r, 0.12 * math.cos(a), 0.12 * math.sin(a), 0.49, r0=0.012, r1=0.016, inclina=(0.05 * math.cos(a), 0.05 * math.sin(a)))

def mesa_jantar(r):
    """Mesa de jantar redonda de freijó, Ø 0,75 × 0,75 m, pé central (2 lugares, até 3)."""
    fr = mat_freijo()
    cil("Jantar_tampo", (0, 0, 0.735), 0.375, 0.03, fr, r, bev=0.006, seg=64)
    solido("Jantar_pe", [(0.24, 0.0), (0.24, 0.02), (0.06, 0.05), (0.045, 0.40), (0.07, 0.70), (0.15, 0.72), (0.001, 0.72)], fr, r, seg=48, fechar_base=True)

def cadeira_madeira(r):
    """Cadeira de madeira com assento de palhinha: 0,45 × 0,50 × 0,80 m (assento a 0,45). Frente para −Y."""
    fr, palha = mat_freijo(), M("Palhinha", "#D9BF8C", 0.8, tex=tex_trama("palhinha.jpg", "#E2C99A", "#9C7A48", fios=40))
    for sx in (-1, 1):
        pe_palito(f"Cad_pe_frente_{sx}", r, sx * 0.19, -0.21, 0.44, r0=0.013, r1=0.016, inclina=(sx * 0.015, -0.02))
        tubo(f"Cad_pe_tras_{sx}", [(sx * 0.19, 0.22, 0.0), (sx * 0.19, 0.20, 0.44), (sx * 0.19, 0.24, 0.80)], 0.015, fr, r)
    caixa("Cad_quadro", -0.21, 0.21, -0.23, 0.21, 0.40, 0.44, fr, r, bev=0.006)
    caixa("Cad_assento", -0.195, 0.195, -0.215, 0.195, 0.44, 0.455, palha, r, bev=0.003)
    a = raiz("Cad_encosto_raiz", r); a.location = (0, 0.235, 0.70); a.rotation_euler = (math.radians(-8), 0, 0)
    caixa("Cad_encosto", -0.20, 0.20, -0.012, 0.012, -0.06, 0.06, fr, a, bev=0.008)

def criado_mudo(r):
    """Criado-mudo de nogueira com gaveta e nicho, pés palito: 0,45 × 0,35 × 0,50 m."""
    nog, fr = mat_nogueira(), mat_freijo()
    caixa("Criado_corpo", -0.225, 0.225, -0.35, 0.0, 0.18, 0.50, nog, r, bev=0.008)
    caixa("Criado_nicho", -0.20, 0.20, -0.36, -0.03, 0.20, 0.33, M("Nicho_escuro", "#2E1E13", 0.8), r)
    caixa("Criado_gaveta", -0.205, 0.205, -0.36, -0.34, 0.35, 0.48, fr, r, bev=0.004)
    cil("Criado_puxador", (0, -0.365, 0.415), 0.012, 0.02, M("Latao", "#B8955A", 0.3, 1.0), r, eixo=(0, 1, 0))
    for sx in (-1, 1):
        for y in (-0.05, -0.30): pe_palito(f"Criado_pe_{sx}_{y}", r, sx * 0.19, y, 0.18, r0=0.011, r1=0.014, inclina=(sx * 0.015, 0))

@com_luzes
def cabeceira_ripada(r):
    """Painel ripado de freijó para a cabeceira, 1,80 × 1,10 m, com fita de LED escondida no topo (luz para a parede).
    Tipo parede: a origem fica no centro da face de trás."""
    fr = mat_freijo()
    L, A = 1.80, 1.10; x, z = L / 2, A / 2
    caixa("Cabeceira_fundo", -x, x, -0.018, 0.0, -z, z, mat_nogueira(), r)
    n = 30; passo = L / n
    for i in range(n):
        x0 = -x + i * passo + 0.006
        caixa(f"Cabeceira_ripa_{i:02d}", x0, x0 + passo - 0.012, -0.045, -0.018, -z, z - 0.04, fr, r, bev=0.002)
    caixa("Cabeceira_topo", -x, x, -0.07, 0.0, z - 0.04, z, fr, r, bev=0.003)
    caixa("Emissor_fita_led", -x + 0.03, x - 0.03, -0.06, -0.05, z - 0.046, z - 0.040, emissor("fita_led", "#FFD9A8"), r)
    for k, sx in enumerate((-0.55, 0.0, 0.55)):
        luz(r, (sx, -0.12, z + 0.02), "spot", (0, 0.2, 1), lumens=220, kelvin=2400, angulo=120, penumbra=0.9, sombra=k == 1)

def guarda_roupa(r):
    """Guarda-roupa de 2 portas de correr: freijó com faixa de palhinha, 1,50 × 0,58 × 2,20 m."""
    fr, palha = mat_freijo(), M("Palhinha", "#D9BF8C", 0.8, tex=tex_trama("palhinha.jpg", "#E2C99A", "#9C7A48", fios=40))
    L, P, H = 1.50, 0.58, 2.20; x = L / 2
    caixa("Guarda_corpo", -x, x, -P + 0.06, 0.0, 0.06, H, M("Guarda_corpo", "#E9E3D8", 0.6), r, bev=0.006)
    caixa("Guarda_rodape", -x + 0.02, x - 0.02, -P + 0.08, -0.02, 0.0, 0.06, mat_nogueira(), r)
    for i, (x0, x1, y0) in enumerate(((-x + 0.005, 0.02, -P + 0.03), (-0.02, x - 0.005, -P))):
        caixa(f"Guarda_porta_{i}", x0, x1, y0, y0 + 0.028, 0.07, H - 0.01, fr, r, bev=0.004)
        caixa(f"Guarda_palha_{i}", x0 + 0.06, x1 - 0.06, y0 - 0.002, y0 + 0.01, 1.05, 1.95, palha, r)
        xc = x1 - 0.05 if i == 0 else x0 + 0.05
        caixa(f"Guarda_puxador_{i}", xc - 0.012, xc + 0.012, y0 - 0.006, y0, 0.85, 1.25, M("Nicho_escuro", "#2E1E13", 0.8), r)

def tapete(L, C, cor, escuro, arq, fios, borda=None):
    def fn(r):
        """Tapete (0,012 m de altura); origem no centro, no piso."""
        m = M(f"Tapete_{arq}", cor, 0.98, tex=tex_trama(f"{arq}.jpg", cor, escuro, fios=fios))
        caixa("Tapete", -L / 2, L / 2, -C / 2, C / 2, 0.0, 0.012, m, r, bev=0.004, uvf=uv_caixa(0.5))
        if borda:
            mb = M(f"Tapete_borda_{arq}", borda, 0.98)
            for s in (-1, 1):
                caixa(f"Tapete_borda_{s}", -L / 2 + 0.06, L / 2 - 0.06, s * (C / 2 - 0.09) - 0.02, s * (C / 2 - 0.09) + 0.02, 0.0, 0.0125, mb, r)
    fn.__doc__ = f"Tapete {L:.2f} × {C:.2f} m"
    return fn

def estante_parede(r):
    """Prateleiras de parede em freijó (3 níveis, 1,00 × 0,24 m) com livros, vasinhos e um porta-retrato. Origem no centro de trás."""
    fr = mat_freijo(); rng = np.random.default_rng(71)
    cores = ["#8C3B2A", "#2F4A3A", "#D8CBB3", "#1F2A3A", "#B9893E", "#5B5149", "#EDE6D8", "#7A6A4F"]
    for k, z in enumerate((-0.40, 0.0, 0.40)):
        caixa(f"Prateleira_{k}", -0.50, 0.50, -0.24, 0.0, z - 0.0125, z + 0.0125, fr, r, bev=0.003)
        caixa(f"Prateleira_suporte_{k}", -0.38, -0.35, -0.20, 0.0, z - 0.06, z - 0.0125, M("Metal_preto", "#1A1A1A", 0.35, 0.8), r)
        caixa(f"Prateleira_suporte_b{k}", 0.35, 0.38, -0.20, 0.0, z - 0.06, z - 0.0125, M("Metal_preto", "#1A1A1A", 0.35, 0.8), r)
        x = -0.46 if k != 1 else 0.05
        for j in range(int(rng.integers(6, 11))):
            e = rng.uniform(0.022, 0.045); h = rng.uniform(0.18, 0.27); d = rng.uniform(0.14, 0.19)
            caixa(f"Livro_{k}_{j}", x, x + e, -d - 0.02, -0.02, z + 0.0125, z + 0.0125 + h, M(f"Livro_{cores[(j + 3 * k) % len(cores)]}", cores[(j + 3 * k) % len(cores)], 0.85), r, bev=0.002)
            x += e + 0.003
            if x > (-0.05 if k != 1 else 0.45): break
        if k != 1:
            solido(f"Vasinho_{k}", [(0.045, z + 0.0125), (0.055, z + 0.04), (0.06, z + 0.13), (0.03, z + 0.16), (0.02, z + 0.19)], M("Ceramica_areia", "#CBB79A", 0.5), r, centro=(0.25, -0.12, 0), seg=32, fechar_base=True)
    caixa("Porta_retrato", -0.42, -0.26, -0.10, -0.08, 0.0125, 0.21, M("Moldura_preta", "#1C1C1C", 0.4), r)

def cortina_linho(r):
    """Cortina de linho (onda), 1,60 × 2,50 m, num trilho de teto; origem no centro de trás (a 1,30 m do piso)."""
    L, A = 1.60, 2.50; z0, z1 = -A / 2, A / 2
    a = Acc(); nx, nz = 96, 8
    for i in range(nx + 1):
        for j in range(nz + 1):
            u, v = i / nx, j / nz
            x = -L / 2 + L * u; y = -0.08 - 0.035 * (1 + math.sin(2 * math.pi * u * 14)) ; z = z0 + 0.03 + (A - 0.06) * v
            a.v.append((x, y, z))
    for i in range(nx):
        for j in range(nz):
            k = lambda ii, jj: ii * (nz + 1) + jj
            a.face([k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j + 1)], [(i / nx * 6, j / nz * 9), ((i + 1) / nx * 6, j / nz * 9), ((i + 1) / nx * 6, (j + 1) / nz * 9), (i / nx * 6, (j + 1) / nz * 9)])
    criar("Cupula_cortina", a, mat2("Cortina_linho", "#EEE6D6", 0.95, tex=tex_tecido("cortina_linho.jpg", "#EEE6D6")), r)
    caixa("Cortina_trilho", -L / 2 - 0.05, L / 2 + 0.05, -0.13, -0.03, z1 - 0.01, z1 + 0.02, M("Trilho_branco", "#EDEDEB", 0.4), r)

def zamioculca(r):
    """Zamioculca (aguenta pouca luz) em vaso de cerâmica escura: ~0,75 m."""
    rng = np.random.default_rng(81)
    topo = vaso(r, "Zamio", 0.12, 0.14, 0.26, M("Ceramica_grafite", "#3A3733", 0.45))
    folhas, caules = Acc(), Acc()
    for k in range(11):
        yaw = k * 2.4 + rng.uniform(-0.2, 0.2); inc = rng.uniform(0.05, 0.45); comp = rng.uniform(0.35, 0.50)
        dirv = Vector((math.cos(yaw) * math.sin(inc), math.sin(yaw) * math.sin(inc), math.cos(inc)))
        base = Vector((0, 0, topo)); fim = base + dirv * comp
        caule(caules, [tuple(base), tuple(base + dirv * comp * 0.5), tuple(fim)], 0.008, seg=6)
        for j in range(7):
            t = 0.25 + 0.75 * j / 6; p = base + dirv * comp * t
            for s in (-1, 1):
                folha(folhas, p, yaw + s * 1.25, math.radians(25 + 35 * t), 0.075, 0.025, P_LIRA, curva=0.1, dobra=0.1, n=6)
    criar("Zamio_folhas", folhas, mat2("Folha_zamio", "#1F4A26", 0.25, tex=tex_folha("folha_zamio.jpg", "#24502A", "#3D6B3A", nervuras=4)), r)
    criar("Zamio_caules", caules, M("Caule_zamio", "#3E5A2C", 0.5), r)


# ================================================================ ar e ventilação (split e ventiladores)
# Contrato com o site/vento.js (simulação do vento): o campo "vento" do catálogo diz o tipo e a vazão; a geometria
# vem de nós vazios do .glb, para acompanhar a rotação, o tamanho e a posição que o usuário escolher:
#   - "Rotor_<id>": pás que giram; o eixo é o Z local do Blender (= y local no three.js) e aponta para onde o ar vai;
#   - "Cabeca_<id>": cabeça do ventilador de coluna, que oscila em torno do eixo vertical;
#   - "Aleta_<id>": aleta do split, que gira em torno do X local (o site a inclina conforme a direção escolhida);
#   - "Vento_<id>": ponto de saída do ar do split (o jato sai para a frente, inclinado pela aleta).

def vazio(nome, pai, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = raiz(nome, pai); e.location = loc; e.rotation_euler = rot
    return e

def pa(nome, pai, ang, r0, r1, w0, w1, z, esp, inclina, mat):
    """Pá plana de ventilador no plano XY local (eixo = Z), inclinada `inclina` rad em torno do raio."""
    ca, sa = math.cos(ang), math.sin(ang)
    rad = Vector((ca, sa, 0)); tg = Vector((-sa, ca, 0)); ax = Vector((0, 0, 1))
    t = tg * math.cos(inclina) + ax * math.sin(inclina); n = ax * math.cos(inclina) - tg * math.sin(inclina)
    pts = []
    for dz in (-esp / 2, esp / 2):
        for rr, ww, sgn in ((r0, w0, -1), (r1, w1, -1), (r1, w1, 1), (r0, w0, 1)):
            p = rad * rr + t * (sgn * ww / 2) + n * dz + Vector((0, 0, z))
            pts.append(tuple(p))
    # hexa: 4 de baixo (anti-horário) e os 4 de cima
    return hexa(nome, pts, mat, pai, bev=0.003)

def fios(nome, segmentos, r, mat, pai, lados=5):
    """Vários fios finos (grade do ventilador) numa malha só, com poucos polígonos: cada segmento é um prisma."""
    import bmesh
    bm = bmesh.new()
    for a, b in segmentos:
        a, b = Vector(a), Vector(b); d = b - a
        rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        bmesh.ops.create_cone(bm, cap_ends=False, segments=lados, radius1=r, radius2=r, depth=d.length,
                              matrix=Matrix.Translation((a + b) / 2) @ rot)
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    ob = bpy.data.objects.new(nome, me); _m().COL.objects.link(ob); ob.parent = pai
    return ob

def aro(r, y, z, n=48):
    pts = [(r * math.cos(2 * math.pi * k / n), y, z + r * math.sin(2 * math.pi * k / n)) for k in range(n + 1)]
    return list(zip(pts[:-1], pts[1:]))

def split_9000(r):
    """Split hi-wall de 9.000 BTU (unidade interna): 0,80 × 0,20 × 0,28 m, branco. Origem no centro da face de trás."""
    branco = M("Split_branco", "#F3F4F2", 0.28)
    frente = M("Split_frente", "#F7F8F6", 0.18)
    escuro = M("Split_saida", "#2B2D30", 0.6)
    W, D, H = 0.80, 0.20, 0.28
    caixa("Split_corpo", -W / 2, W / 2, -D + 0.02, 0.0, -H / 2 + 0.03, H / 2, branco, r, bev=0.03, seg=4)
    caixa("Split_tampa", -W / 2 + 0.005, W / 2 - 0.005, -D, -D + 0.03, -H / 2 + 0.07, H / 2 - 0.01, frente, r, bev=0.012, seg=3)
    caixa("Split_base", -W / 2 + 0.01, W / 2 - 0.01, -D + 0.01, -0.02, -H / 2, -H / 2 + 0.04, branco, r, bev=0.015)
    caixa("Split_saida", -0.33, 0.33, -D + 0.012, -D + 0.07, -H / 2 + 0.012, -H / 2 + 0.05, escuro, r, bev=0.004)
    for k in range(9):  # direcionadores verticais dentro da saída
        x = -0.30 + 0.075 * k
        caixa(f"Split_direcionador_{k}", x - 0.002, x + 0.002, -D + 0.02, -D + 0.065, -H / 2 + 0.014, -H / 2 + 0.048, M("Split_cinza", "#BFC2C4", 0.5), r)
    caixa("Split_visor", 0.25, 0.32, -D - 0.0015, -D, -H / 2 + 0.085, -H / 2 + 0.105, M("Split_visor", "#1E2A2E", 0.15), r, bev=0.002)
    caixa("Split_led", 0.30, 0.31, -D - 0.002, -D - 0.001, -H / 2 + 0.09, -H / 2 + 0.10, M("Emissor_led_split", "#7FD4FF", 0.3, emissao=2.0), r)
    al = vazio("Aleta_split_9000", r, (0, -D + 0.015, -H / 2 + 0.03))
    caixa("Split_aleta", -0.33, 0.33, -0.065, 0.0, -0.004, 0.004, frente, al, bev=0.003)
    vazio("Vento_split_9000", r, (0, -D + 0.02, -H / 2 + 0.03))
    return dict(vento=dict(tipo="split", btu=9000, vazao_m3h=520, velocidade_saida=3.2, largura_saida=0.66, altura_padrao=2.2))

def ventilador_teto(r):
    """Ventilador de teto de 3 pás de madeira, Ø 1,10 m, corpo branco, haste de 0,30 m; origem no teto."""
    branco = M("Ventilador_branco", "#EDEBE6", 0.35)
    madeira = mat_freijo()
    cil("Vt_canopla", (0, 0, -0.03), 0.075, 0.06, branco, r, r2=0.05, bev=0.004)
    cil("Vt_haste", (0, 0, -0.17), 0.012, 0.24, branco, r, seg=12)
    cil("Vt_motor", (0, 0, -0.33), 0.11, 0.09, branco, r, bev=0.02, seg=40)
    rot = vazio("Rotor_ventilador_teto", r, (0, 0, -0.36), (math.pi, 0, 0))  # eixo (Z local) para baixo
    cil("Vt_cubo", (0, 0, 0.0), 0.095, 0.03, branco, rot, seg=40)
    for k in range(3):
        a = 2 * math.pi * k / 3
        caixa_braco = cil(f"Vt_braco_{k}", (0.13 * math.cos(a), 0.13 * math.sin(a), -0.01), 0.012, 0.09, M("Metal_preto", "#1A1A1A", 0.35, 0.8), rot, eixo=(math.cos(a), math.sin(a), 0), seg=8)
        pa(f"Vt_pa_{k}", rot, a, 0.16, 0.55, 0.11, 0.135, -0.015, 0.009, math.radians(12), madeira)
    return dict(vento=dict(tipo="teto", vazao_m3h=8400, velocidade_saida=2.4, diametro=1.10))

def ventilador_coluna(r):
    """Ventilador de coluna de 40 cm, grafite, 1,25 m de altura, cabeça que oscila. Origem no centro da base, no piso."""
    graf = M("Ventilador_grafite", "#2A2C2F", 0.45)
    grade = M("Ventilador_grade", "#3A3D41", 0.35, 0.6)
    pas = M("Ventilador_pas", "#D9DBDC", 0.35)
    solido("Vc_base", [(0.17, 0.0), (0.175, 0.012), (0.16, 0.035), (0.04, 0.05), (0.025, 0.06)], graf, r, seg=48, fechar_base=True)
    cil("Vc_coluna", (0, 0, 0.58), 0.018, 1.06, M("Cromado", "#C8CACC", 0.2, 1.0), r, seg=16)
    cab = vazio("Cabeca_ventilador_coluna", r, (0, 0, 1.13))
    cil("Vc_articulacao", (0, 0, 0.02), 0.03, 0.06, graf, cab, seg=16)
    cil("Vc_motor", (0, 0.06, 0.08), 0.075, 0.14, graf, cab, eixo=(0, 1, 0), bev=0.02, seg=32)
    cil("Vc_tampa_motor", (0, 0.135, 0.08), 0.05, 0.02, graf, cab, eixo=(0, 1, 0), bev=0.008, seg=24)
    rot = vazio("Rotor_ventilador_coluna", cab, (0, -0.06, 0.08), (math.pi / 2, 0, 0))  # eixo (Z local) para a frente (-Y)
    cil("Vc_cubo", (0, 0, 0.0), 0.04, 0.035, pas, rot, seg=24)
    for k in range(5):
        pa(f"Vc_pa_{k}", rot, 2 * math.pi * k / 5, 0.035, 0.18, 0.07, 0.11, 0.0, 0.004, math.radians(28), pas)
    seg = []
    for y, rr in ((-0.015, 0.21), (-0.10, 0.205), (-0.12, 0.14), (-0.13, 0.07)):
        seg += aro(rr, y, 0.08)
    for k in range(24):  # raios da grade, da frente
        a = 2 * math.pi * k / 24; c, sn = math.cos(a), math.sin(a)
        pts = [(0.035 * c, -0.135, 0.08 + 0.035 * sn), (0.15 * c, -0.122, 0.08 + 0.15 * sn), (0.205 * c, -0.10, 0.08 + 0.205 * sn), (0.21 * c, -0.015, 0.08 + 0.21 * sn)]
        seg += list(zip(pts[:-1], pts[1:]))
    fios("Vc_grade", seg, 0.0025, grade, cab)
    cil("Vc_emblema", (0, -0.137, 0.08), 0.035, 0.006, graf, cab, eixo=(0, 1, 0), seg=24)
    return dict(vento=dict(tipo="coluna", vazao_m3h=3600, velocidade_saida=4.0, diametro=0.40, oscila=True))

# ================================================================ lista
EL, PL, LU, QD, MV, TX, AR = "eletrodomestico", "planta", "luminaria", "quadro", "movel", "textil", "clima"
ITENS_GENERICOS = [
    ("geladeira", "Geladeira duplex inox", "piso", geladeira, dict(categoria=EL)),
    ("geladeira_pequena", "Geladeira pequena retrô", "piso", geladeira_pequena, dict(categoria=EL)),
    ("frigobar", "Frigobar", "piso", frigobar, dict(categoria=EL)),
    ("micro_ondas", "Micro-ondas", "piso", micro_ondas, dict(categoria=EL, apoiavel=True)),
    ("planta_costela_adao", "Costela-de-adão (cesto de palha)", "piso_solto", costela_adao, dict(categoria=PL)),
    ("planta_figueira_lira", "Figueira-lira (1,6 m)", "piso_solto", figueira_lira, dict(categoria=PL)),
    ("planta_espada", "Espada-de-são-jorge", "piso_solto", espada_sao_jorge, dict(categoria=PL)),
    ("planta_pilea", "Pilea em vasinho (mesa)", "piso_solto", pilea, dict(categoria=PL, apoiavel=True)),
    ("planta_jiboia_parede", "Jiboia em vaso de parede", "parede", jiboia_parede, dict(categoria=PL)),
    ("planta_samambaia_parede", "Samambaia em suporte de parede", "parede", samambaia_parede, dict(categoria=PL)),
    ("planta_macrame", "Jiboia no macramê (teto)", "teto", macrame, dict(categoria=PL)),
    ("luminaria_arco", "Luminária de chão em arco", "piso_solto", lum_arco, dict(categoria=LU)),
    ("luminaria_tripe", "Luminária de chão tripé", "piso_solto", lum_tripe, dict(categoria=LU)),
    ("luminaria_coluna_papel", "Luminária de chão de papel", "piso_solto", lum_coluna_papel, dict(categoria=LU)),
    ("luminaria_cogumelo", "Luminária de mesa cogumelo", "piso_solto", lum_cogumelo, dict(categoria=LU, apoiavel=True)),
    ("luminaria_globo_mesa", "Abajur de globo (mesa)", "piso_solto", lum_globo_mesa, dict(categoria=LU, apoiavel=True)),
    ("luminaria_articulada", "Luminária articulada (mesa)", "piso_solto", lum_articulada, dict(categoria=LU, apoiavel=True)),
    ("pendente_palha", "Pendente de palha (teto)", "teto", pendente_palha, dict(categoria=LU)),
    ("pendente_globo", "Pendente globo de vidro (teto)", "teto", pendente_globo, dict(categoria=LU)),
    ("plafon", "Plafon de LED (teto)", "teto", plafon, dict(categoria=LU)),
    ("trilho_spots", "Trilho com 3 spots (teto)", "teto", trilho_spots, dict(categoria=LU)),
    ("arandela", "Arandela de parede", "parede", arandela, dict(categoria=LU)),
    ("quadro_arcos", "Quadro arcos boho (50 × 70)", "parede", quadro_fn("arte_arcos.jpg", arte_arcos, 0.50, 0.70, "carvalho", passe=0.08), dict(categoria=QD)),
    ("quadro_sol", "Quadro sol e mar (50 × 70)", "parede", quadro_fn("arte_sol.jpg", arte_sol, 0.50, 0.70, "preta", barra=0.015), dict(categoria=QD)),
    ("quadro_linha", "Quadro linha contínua (40 × 50)", "parede", quadro_fn("arte_linha.jpg", arte_linha, 0.40, 0.50, "dourada", barra=0.012, passe=0.1), dict(categoria=QD)),
    ("quadro_recortes", "Quadro recortes orgânicos (50 × 70)", "parede", quadro_fn("arte_recortes.jpg", arte_recortes, 0.50, 0.70, "branca"), dict(categoria=QD)),
    ("quadro_botanico", "Quadro botânico (30 × 40)", "parede", quadro_fn("arte_botanica.jpg", arte_botanica, 0.30, 0.40, "carvalho", barra=0.015), dict(categoria=QD)),
    ("quadro_montanhas", "Quadro montanhas (70 × 50)", "parede", quadro_fn("arte_montanhas.jpg", arte_montanhas, 0.70, 0.50, "preta", barra=0.015), dict(categoria=QD)),
    ("quadro_bauhaus", "Quadro Bauhaus (50 × 70)", "parede", quadro_fn("arte_bauhaus.jpg", arte_bauhaus, 0.50, 0.70, "preta", barra=0.015), dict(categoria=QD)),
    ("quadro_jardim_botanico", "Pôster Jardim Botânico (50 × 70)", "parede", quadro_fn("arte_jardim.jpg", arte_jardim, 0.50, 0.70, "carvalho", passe=0.06), dict(categoria=QD)),
    ("quadro_xadrez", "Quadro xadrez ondulado (40 × 50)", "parede", quadro_fn("arte_xadrez.jpg", arte_xadrez, 0.40, 0.50, "branca", barra=0.015), dict(categoria=QD)),
    ("quadro_abstrato_grande", "Tela abstrata neutra (120 × 80)", "parede", tela_abstrata, dict(categoria=QD)),
    ("quadro_trio_galeria", "Trio de quadros pequenos (galeria)", "parede", trio_galeria, dict(categoria=QD)),
    ("sofa_linho", "Sofá 2 lugares de linho (1,50 m)", "piso", sofa, dict(categoria=MV)),
    ("mesa_lateral", "Mesa lateral redonda (Ø 40)", "piso_solto", mesa_lateral, dict(categoria=MV, apoiavel=False)),
    ("mesa_jantar_redonda", "Mesa de jantar redonda (Ø 75)", "piso_solto", mesa_jantar, dict(categoria=MV, apoiavel=False)),
    ("cadeira_madeira", "Cadeira de madeira e palhinha", "piso_solto", cadeira_madeira, dict(categoria=MV, apoiavel=False)),
    ("criado_mudo", "Criado-mudo de nogueira", "piso", criado_mudo, dict(categoria=MV, apoiavel=False)),
    ("guarda_roupa", "Guarda-roupa 2 portas de correr (1,50 m)", "piso", guarda_roupa, dict(categoria=MV)),
    ("cabeceira_ripada", "Cabeceira ripada com LED (1,80 m)", "parede", cabeceira_ripada, dict(categoria=LU)),
    ("estante_parede", "Prateleiras de parede com livros", "parede", estante_parede, dict(categoria=MV)),
    ("tapete_sala", "Tapete de juta (1,40 × 2,00)", "piso_solto", tapete(1.40, 2.00, "#CDB48C", "#8E7550", "tapete_juta", 70), dict(categoria=TX, tapete=True, apoiavel=False)),
    ("tapete_quarto", "Tapete de lã cru (1,60 × 2,30)", "piso_solto", tapete(1.60, 2.30, "#E6DDCC", "#C4B59C", "tapete_la", 110, borda="#8C6E4E"), dict(categoria=TX, tapete=True, apoiavel=False)),
    ("cortina_linho", "Cortina de linho (1,60 × 2,50)", "parede", cortina_linho, dict(categoria=TX)),
    ("planta_zamioculca", "Zamioculca (pouca luz)", "piso_solto", zamioculca, dict(categoria=PL)),
    ("split_9000", "Ar-condicionado split 9.000 BTU", "parede", split_9000, dict(categoria=AR)),
    ("ventilador_teto", "Ventilador de teto de madeira (Ø 1,10)", "teto", ventilador_teto, dict(categoria=AR)),
    ("ventilador_coluna", "Ventilador de coluna (40 cm)", "piso_solto", ventilador_coluna, dict(categoria=AR)),
]

