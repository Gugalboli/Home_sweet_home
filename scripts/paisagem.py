"""Vista da varanda: camadas de árvores pintadas proceduralmente (RGBA, fundo transparente).

Referência: foto da vista tirada da varanda (15/12/2026). Na frente, um flamboyant (copa larga em
guarda-chuva, folhagem miúda verde-clara e cachos vermelho-alaranjados) e, embaixo à direita, folhagem
verde-clara. No meio, uma araucária alta (Araucaria heterophylla, em camadas) à esquerda e uma árvore
alta de flores amarelas à direita. Ao fundo, mata densa e um prédio branco entre as copas.

Cada camada é um plano no modelo (gerar_modelo_3d.py); as dimensões em metros ficam em CAMADAS.
Não é uma reconstrução exata: a ideia é dar a cara da vista (espécies, cores, alturas).
"""
import math

import numpy as np
from PIL import Image, ImageDraw

# nome -> (y da planta, x0, x1, z0, z1, largura px, altura px)   (y < 0 = fora da fachada; z = altura a partir do piso do apto)
CAMADAS = {
    "perto": (-6.0, -10.0, 14.0, -9.0, 3.0, 2048, 1024),
    "meio": (-16.0, -30.0, 32.0, -12.0, 17.0, 2048, 1024),
    "longe": (-32.0, -62.0, 66.0, -16.0, 12.0, 2048, 512),
}


def _tom(cor, f):
    return tuple(int(max(0, min(255, c * f))) for c in cor)


def _mistura(cor, alvo, t):
    return tuple(int(c * (1 - t) + a * t) for c, a in zip(cor, alvo))


class Tela:
    """Pinta em coordenadas do mundo (x em metros, z em metros) com superamostragem."""

    def __init__(self, x0, x1, z0, z1, w, h, ss=2):
        self.x0, self.x1, self.z0, self.z1, self.w, self.h = x0, x1, z0, z1, w, h
        self.W, self.H = w * ss, h * ss
        self.kx, self.kz = self.W / (x1 - x0), self.H / (z1 - z0)
        self.im = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
        self.dr = ImageDraw.Draw(self.im)

    def p(self, x, z):
        return ((x - self.x0) * self.kx, (self.z1 - z) * self.kz)

    def bola(self, x, z, r, cor, rz=None):
        px, pz = self.p(x, z); rx, ry = max(0.6, r * self.kx), max(0.6, (rz or r) * self.kz)
        self.dr.ellipse((px - rx, pz - ry, px + rx, pz + ry), fill=cor + (255,))

    def linha(self, pts, larg, cor):
        self.dr.line([self.p(x, z) for x, z in pts], fill=cor + (255,), width=max(1, int(larg * self.kx)), joint="curve")

    def poligono(self, pts, cor):
        self.dr.polygon([self.p(x, z) for x, z in pts], fill=cor + (255,))

    def final(self):
        return np.asarray(self.im.resize((self.w, self.h), Image.LANCZOS), np.float32)


# ---------------------------------------------------------------- elementos
def galhos(t, rng, x, z, ang, comp, larg, nivel, cor, pontas, abre=0.45, enc=0.72):
    """Galho recursivo (ângulo em rad, 0 = para cima). Guarda as pontas (onde nascem os tufos de folhas)."""
    pts = [(x, z)]
    a = ang
    for _ in range(4):  # levemente torto
        a += rng.normal(0, 0.10)
        x += comp / 4 * math.sin(a); z += comp / 4 * math.cos(a); pts.append((x, z))
    t.linha(pts, larg, cor)
    if nivel == 0 or comp < 0.35:
        pontas.append((x, z, larg)); return
    for k in range(rng.integers(2, 4)):
        na = a + rng.uniform(-abre, abre) + (k - 1) * abre * 0.6
        galhos(t, rng, x, z, na, comp * rng.uniform(enc - 0.1, enc + 0.08), larg * 0.68, nivel - 1, cor, pontas, abre, enc)


def tufo(t, rng, cx, cz, rc, paleta, folha, luz=0.9, sombra=0.55, densidade=1.2, achatado=0.8, flores=None):
    """Tufo de folhas (um "repolho" da copa): base escura e folhas miúdas mais claras em cima à esquerda."""
    t.bola(cx + rc * 0.08, cz - rc * 0.12, rc * 0.92, _tom(paleta[0], sombra), rz=rc * 0.92 * achatado)
    n = int(densidade * (rc / folha) ** 2)
    ang = rng.uniform(0, 2 * math.pi, n); rr = rc * np.sqrt(rng.uniform(0, 1, n))
    dx, dz = rr * np.cos(ang), rr * np.sin(ang) * achatado
    claro = (-dx * 0.45 + dz * 0.9) / rc  # luz vem de cima e um pouco da esquerda
    ordem = np.argsort(claro + rng.normal(0, 0.25, n))
    for i in ordem:
        f = sombra + (luz - sombra + 0.35) * (0.5 + 0.5 * claro[i]) + rng.normal(0, 0.06)
        cor = _tom(paleta[rng.integers(len(paleta))], f)
        r = folha * rng.uniform(0.6, 1.3)
        t.bola(cx + dx[i], cz + dz[i], r, cor, rz=r * rng.uniform(0.6, 1.0))
    if flores:
        cores, quant, tam = flores
        for _ in range(quant):
            a = rng.uniform(0.15 * math.pi, 0.85 * math.pi); r0 = rc * math.sqrt(rng.uniform(0.1, 1.0))
            fx, fz = cx + r0 * math.cos(a), cz + r0 * math.sin(a) * achatado
            for _ in range(rng.integers(4, 12)):  # cacho
                c = cores[rng.integers(len(cores))]
                t.bola(fx + rng.normal(0, tam * 1.6), fz + rng.normal(0, tam * 1.2), tam * rng.uniform(0.6, 1.2), _tom(c, rng.uniform(0.8, 1.1)))


def arvore_folhosa(t, rng, x, z, altura_tronco, ang_abertura, comp, larg, niveis, paleta, folha, rc, flores=None,
                   cor_galho=(92, 82, 72), densidade=1.2, achatado=0.8, luz=0.95, sombra=0.5):
    pontas = []
    t.linha([(x, z), (x + rng.normal(0, 0.1), z + altura_tronco)], larg, cor_galho)
    z += altura_tronco
    for k in range(rng.integers(3, 5)):  # pernadas
        a = rng.uniform(-ang_abertura, ang_abertura)
        galhos(t, rng, x, z, a, comp * rng.uniform(0.8, 1.1), larg * 0.7, niveis, cor_galho, pontas)
    rng.shuffle(pontas)
    pontas.sort(key=lambda p: p[1])  # de baixo para cima: tufos de cima ficam na frente
    for px, pz, _ in pontas:
        tufo(t, rng, px, pz, rc * rng.uniform(0.7, 1.15), paleta, folha, luz=luz, sombra=sombra,
             densidade=densidade, achatado=achatado, flores=flores)


def araucaria(t, rng, x, zb, altura, larg_base, paleta):
    """Araucaria heterophylla: tronco reto e andares de galhos horizontais que encurtam até a ponta."""
    zt = zb + altura
    t.linha([(x, zb), (x, zt)], 0.35, (78, 62, 50))
    z = zb + altura * 0.12
    andar = 0
    while z < zt - 0.3:
        frac = (z - zb) / altura
        L = larg_base * (1 - frac) ** 0.95 + 0.35
        for lado in (-1, 1):
            Ls = L * rng.uniform(0.75, 1.1)
            n = int(Ls / 0.06) + 3
            for i in range(n):  # galho com tufos de agulhas, levemente caído na ponta
                u = i / n
                gx = x + lado * Ls * u
                gz = z + 0.25 * u - 0.55 * u ** 2 * Ls / 3
                for _ in range(3):
                    r = rng.uniform(0.10, 0.22) * (1.1 - 0.5 * u)
                    f = 0.75 + 0.5 * rng.random() + (0.15 if rng.random() < 0.3 else 0)
                    t.bola(gx + rng.normal(0, 0.06), gz + rng.normal(0, 0.10) + 0.04, r, _tom(paleta[rng.integers(len(paleta))], f), rz=r * 0.7)
        # miolo (galhos apontando para nós): um pouco de verde escuro junto ao tronco
        for _ in range(int(14 * (1 - frac)) + 4):
            r = rng.uniform(0.15, 0.3)
            t.bola(x + rng.normal(0, L * 0.18), z + rng.normal(0, 0.12), r, _tom(paleta[0], rng.uniform(0.55, 0.8)), rz=r * 0.6)
        andar += 1
        z += rng.uniform(0.55, 0.85) * (1 - 0.35 * frac)
    for i in range(10):  # ponta
        t.bola(x + rng.normal(0, 0.05), zt - 0.5 + i * 0.05, 0.10 - i * 0.006, _tom(paleta[1], 0.9))


def macico(t, rng, x0, x1, z_topo, z_base, paletas, rc_min, rc_max, folha, nevoa=0.0, ceu=(170, 205, 235)):
    """Mata ao fundo: várias copas redondas lado a lado, com o topo ondulado em z_topo(x)."""
    x = x0
    while x < x1:
        rc = rng.uniform(rc_min, rc_max)
        topo = z_topo(x)
        pal = [_mistura(c, ceu, nevoa) for c in paletas[rng.integers(len(paletas))]]
        cz = topo - rc * 0.8
        while cz > z_base - rc:
            tufo(t, rng, x + rng.normal(0, rc * 0.2), cz, rc * rng.uniform(0.85, 1.15), pal, folha,
                 luz=0.95, sombra=0.55, densidade=0.9)
            cz -= rc * rng.uniform(0.9, 1.3)
        x += rc * rng.uniform(0.9, 1.4)


# ---------------------------------------------------------------- paletas (tiradas da foto)
VERDE_FLAMBOYANT = [(112, 168, 58), (132, 186, 70), (96, 150, 48), (150, 198, 84), (80, 128, 42)]
VERMELHO = [(214, 52, 30), (232, 78, 38), (196, 38, 26), (240, 104, 52)]
VERDE_CLARO = [(140, 200, 70), (160, 214, 88), (118, 182, 58), (176, 222, 104)]
VERDE_ARAUCARIA = [(30, 66, 40), (40, 82, 48), (26, 54, 34), (54, 98, 58)]
VERDE_MEDIO = [(78, 120, 52), (96, 138, 60), (64, 104, 44), (110, 150, 70)]
AMARELO = [(226, 202, 72), (240, 216, 96), (214, 186, 60)]
MATAS = [
    [(58, 98, 44), (72, 114, 52), (48, 84, 38), (86, 126, 60)],
    [(70, 112, 40), (88, 130, 50), (60, 98, 36)],
    [(44, 80, 42), (56, 94, 50), (36, 68, 36)],
    [(92, 136, 58), (104, 148, 66), (80, 122, 50)],
]


def camada_longe(seed=7):
    y, x0, x1, z0, z1, w, h = CAMADAS["longe"]
    rng = np.random.default_rng(seed); t = Tela(x0, x1, z0, z1, w, h)
    for bx, bw, bt in [(-6, 7, 4.0), (9, 9, 2.5), (30, 12, 5.5)]:  # prédios brancos entre as copas
        t.poligono([(bx, z0), (bx + bw, z0), (bx + bw, bt), (bx, bt)], (222, 224, 220))
        for k in range(int(bt - z0) // 3):
            zz = z0 + 3 * k + 2
            t.linha([(bx + 0.5, zz), (bx + bw - 0.5, zz)], 0.25, (180, 186, 188))
    topo = lambda x: 6.5 + 2.2 * math.sin(x * 0.11) + 1.5 * math.sin(x * 0.31 + 1) + 0.8 * math.sin(x * 0.9)
    macico(t, rng, x0, x1, topo, z0, MATAS, 1.6, 3.0, 0.22, nevoa=0.28)
    return t.final()


def camada_meio(seed=11):
    y, x0, x1, z0, z1, w, h = CAMADAS["meio"]
    rng = np.random.default_rng(seed); t = Tela(x0, x1, z0, z1, w, h)
    # árvore alta de flores amarelas, centro-direita (atrás do flamboyant)
    arvore_folhosa(t, rng, 6.0, z0, 12.0, 0.6, 3.0, 0.45, 4, VERDE_MEDIO, 0.07, 1.2,
                   flores=(AMARELO, 8, 0.07), cor_galho=(96, 88, 78), densidade=0.8, achatado=0.85)
    arvore_folhosa(t, rng, 18.0, z0, 10.0, 0.9, 3.0, 0.4, 3, MATAS[0], 0.08, 1.4, densidade=1.0)
    # araucária à esquerda
    araucaria(t, rng, -4.0, z0, 28.0, 3.4, VERDE_ARAUCARIA)
    # copas médias embaixo, enchendo a base
    topo = lambda x: 2.5 + 1.5 * math.sin(x * 0.4) + 1.0 * math.sin(x * 1.1 + 2)
    macico(t, rng, x0, x1, topo, z0, MATAS, 1.0, 1.9, 0.10, nevoa=0.08)
    return t.final()


def camada_perto(seed=3):
    y, x0, x1, z0, z1, w, h = CAMADAS["perto"]
    rng = np.random.default_rng(seed); t = Tela(x0, x1, z0, z1, w, h)
    # flamboyant: tronco baixo e copa larga em guarda-chuva, cheia de cachos vermelhos
    for bx, alt in [(-1.5, 4.2), (4.5, 4.0)]:
        arvore_folhosa(t, rng, bx, z0, alt, 1.25, 2.0, 0.38, 4, VERDE_FLAMBOYANT, 0.035, 0.62,
                       flores=(VERMELHO, 7, 0.045), cor_galho=(110, 100, 92), densidade=1.0, achatado=0.7, sombra=0.62)
    # folhagem verde-clara na frente, embaixo à direita (folhas grandes, palmadas)
    for _ in range(26):
        cx, cz = rng.uniform(4.0, 14.0), rng.uniform(z0 + 0.5, -2.6)
        tufo(t, rng, cx, cz, rng.uniform(0.6, 1.0), VERDE_CLARO, 0.07, luz=1.0, sombra=0.6, densidade=1.1, achatado=0.8,
             flores=(VERMELHO, 2, 0.04) if rng.random() < 0.5 else None)
    return t.final()


def rede(n=512, tam=0.50, malha=0.05, fio=0.003):
    """Tela de proteção de nylon branca em losangos (RGBA; alpha = fio). Repete sem emenda a cada `tam` m."""
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) * (tam / n)
    f1, f2 = (xx + yy) / malha, (xx - yy) / malha
    dist = np.minimum(np.abs(f1 - np.round(f1)), np.abs(f2 - np.round(f2))) * malha / math.sqrt(2)
    a = np.clip(1.5 - dist / (fio / 2), 0, 1)
    img = np.zeros((n, n, 4), np.float32)
    img[..., :3] = np.array([242, 242, 238]); img[..., 3] = a * 255
    return img


if __name__ == "__main__":  # prévia: python scripts/paisagem.py <pasta>
    import sys
    pasta = sys.argv[1] if len(sys.argv) > 1 else "."
    for nome, f in [("longe", camada_longe), ("meio", camada_meio), ("perto", camada_perto)]:
        Image.fromarray(f().astype(np.uint8)).save(f"{pasta}/arvores_{nome}.png")
    Image.fromarray(rede().astype(np.uint8)).save(f"{pasta}/rede.png")
