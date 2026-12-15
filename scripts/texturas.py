"""Texturas procedurais (PNG) para o modelo 3D, geradas a partir das cores de planta_materiais.json.

Cada textura repete sem emenda e cobre um tamanho conhecido no mundo (TAM_MUNDO, em metros),
usado pelo gerar_modelo_3d.py para fazer o mapeamento UV em escala real.
"""
import os
import numpy as np
from PIL import Image

RNG = np.random.default_rng(42)

# material -> tamanho (m) que a textura cobre no mundo
TAM_MUNDO = {"PV1": 1.20, "PV2": 1.20, "CR1": 0.90, "AZ1": 0.60, "AZ2": 1.20, "GR1": 0.40,
             "T2": 0.50, "CB1": 0.40, "MB1": 0.60}


def _rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def _ruido(n, escala, oitavas=4):
    """Ruído de valor periódico (tileável) n x n em [0,1]."""
    out = np.zeros((n, n), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(oitavas):
        g = max(2, int(escala * 2 ** o))
        grade = RNG.random((g, g)).astype(np.float32)
        # periodicidade: amplia a grade repetida 3x3 e recorta o centro
        big = np.tile(grade, (3, 3))
        img = Image.fromarray((big * 255).astype(np.uint8)).resize((3 * n, 3 * n), Image.BICUBIC)
        arr = np.asarray(img, np.float32)[n:2 * n, n:2 * n] / 255.0
        out += amp * arr
        tot += amp
        amp *= 0.5
    return out / tot


def _salvar(arr, caminho):
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    im.save(caminho, quality=90) if caminho.endswith(".jpg") else im.save(caminho)


def reguas(base, veio, n=1024, tam=1.20, larg=0.20, comp=1.20):
    """Piso vinílico amadeirado: réguas no sentido V (vertical da imagem), juntas desencontradas."""
    b, v = _rgb(base), _rgb(veio)
    px = n / tam
    img = np.zeros((n, n, 3), np.float32)
    nreg = int(round(tam / larg))
    # veio: ruído esticado no sentido do comprimento
    fibra = np.asarray(Image.fromarray((RNG.random((n, 48)) * 255).astype(np.uint8)).resize((n, n), Image.BILINEAR), np.float32).T / 255.0
    fibra = fibra * 0.6 + _ruido(n, 3) * 0.4
    for i in range(nreg):
        x0, x1 = int(i * larg * px), int((i + 1) * larg * px)
        desloc = (i % 3) * comp / 3 + RNG.random() * 0.1
        tom = 1.0 + (RNG.random() - 0.5) * 0.12
        bloco = b * tom
        f = fibra[:, x0:x1, None]
        img[:, x0:x1] = bloco * (1 - 0.35 * f) + v * (0.35 * f)
        img[:, x0:x0 + 2] = v * 0.9  # junta longitudinal
        # juntas de topo
        yj = int(((desloc % comp) / tam) * n) % n
        while yj < n:
            img[yj:yj + 2, x0:x1] = v * 0.85
            # leve variação de tom entre peças da mesma régua
            yj += int(comp * px)
    return img


def grade(base, rejunte, n, tam, w, h, junta=0.003, brilho_var=0.03):
    """Azulejo/porcelanato: peças w x h (m) com rejunte."""
    b, r = _rgb(base), _rgb(rejunte)
    px = n / tam
    img = np.tile(b, (n, n, 1)).astype(np.float32)
    nx, ny = int(round(tam / w)), int(round(tam / h))
    for i in range(nx):
        for j in range(ny):
            t = 1.0 + (RNG.random() - 0.5) * brilho_var
            img[int(j * h * px):int((j + 1) * h * px), int(i * w * px):int((i + 1) * w * px)] *= t
    jp = max(2, int(junta * px))
    for i in range(nx):
        img[:, int(i * w * px):int(i * w * px) + jp] = r
    for j in range(ny):
        img[int(j * h * px):int(j * h * px) + jp, :] = r
    img *= (0.97 + 0.03 * _ruido(n, 6))[..., None]
    return img


def granito(base, grao, n=512):
    b, g = _rgb(base), _rgb(grao)
    img = np.tile(b, (n, n, 1)).astype(np.float32)
    img *= (0.85 + 0.3 * _ruido(n, 20, 3))[..., None]
    m = RNG.random((n, n))
    img[m < 0.10] = img[m < 0.10] * 0.3 + g * 0.7          # grãos escuros
    img[m > 0.95] = img[m > 0.95] * 0.4 + np.array([235, 230, 222]) * 0.6  # grãos claros
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((n, n), Image.BILINEAR)
    return np.asarray(im, np.float32)


def textura_parede(base, n=512, forca=0.06):
    b = _rgb(base)
    return np.tile(b, (n, n, 1)) * (1 - forca + forca * 2 * _ruido(n, 40, 3))[..., None]


def marmore(base, veio, n=512):
    b, v = _rgb(base), _rgb(veio)
    r = _ruido(n, 4, 5)
    linhas = np.abs(np.sin((np.linspace(0, 6 * np.pi, n)[None, :] + r * 10)))
    f = (linhas < 0.08).astype(np.float32) * 0.6
    return np.tile(b, (n, n, 1)) * (1 - f[..., None]) + v * f[..., None]


def cobogo(base, n=512, tam=0.40):
    """RGBA com furos quadrados vazados (alpha = 0) — blocos de cobogó."""
    b = _rgb(base)
    img = np.zeros((n, n, 4), np.float32)
    img[..., :3] = b * (0.95 + 0.05 * _ruido(n, 10))[..., None]
    img[..., 3] = 255
    px = n / tam
    passo, furo = 0.10, 0.065
    for i in range(4):
        for j in range(4):
            x0 = int((i * passo + (passo - furo) / 2) * px)
            y0 = int((j * passo + (passo - furo) / 2) * px)
            img[y0:y0 + int(furo * px), x0:x0 + int(furo * px), 3] = 0
    return img


def arvores(n=1024):
    """Fundo da fachada: céu em cima, copas de árvores (ruído verde) embaixo."""
    w, h = 2 * n, n
    img = np.zeros((h, w, 3), np.float32)
    ceu = np.linspace(0, 1, h)[:, None]
    img[...] = (np.array([150, 195, 235]) * (1 - ceu) + np.array([200, 225, 240]) * ceu)[:, None, :][:, 0:1, :]
    r = np.asarray(Image.fromarray((_ruido(n, 8, 5) * 255).astype(np.uint8)).resize((w, h)), np.float32) / 255
    topo = (0.18 + 0.12 * np.asarray(Image.fromarray((_ruido(n, 3, 3) * 255).astype(np.uint8)).resize((w, 1)), np.float32)[0] / 255)
    yy = np.arange(h)[:, None] / h
    folha = yy > topo[None, :]
    verde = np.array([45, 95, 40]) * (0.6 + 0.8 * r[..., None]) + np.array([20, 30, 10]) * (r[..., None] > 0.7)
    img[folha] = verde[folha]
    return img


def gerar_todas(materiais, pasta):
    os.makedirs(pasta, exist_ok=True)
    m = materiais
    arqs = {}
    def put(cod, arr):
        ext = "png" if arr.shape[2] == 4 else "jpg"  # JPEG onde não há transparência (glb menor)
        c = os.path.join(pasta, f"{cod}.{ext}"); _salvar(arr, c); arqs[cod] = c
    put("PV1", reguas(m["PV1"]["hex"], m["PV1"]["hex2"]))
    put("PV2", reguas(m["PV2"]["hex"], m["PV2"]["hex2"]))
    put("CR1", grade(m["CR1"]["hex"], m["CR1"]["hex2"], 512, 0.90, 0.45, 0.45))
    put("AZ1", grade(m["AZ1"]["hex"], m["AZ1"]["hex2"], 512, 0.60, 0.30, 0.20))
    put("AZ2", grade(m["AZ2"]["hex"], m["AZ2"]["hex2"], 1024, 1.20, 0.40, 0.30))
    put("GR1", granito(m["GR1"]["hex"], m["GR1"]["hex2"]))
    put("T2", textura_parede(m["T2"]["hex"], forca=0.025))
    put("MB1", marmore(m["MB1"]["hex"], m["MB1"]["hex2"]))
    put("CB1", cobogo(m["CB1"]["hex"]))
    put("ARVORES", arvores())
    return arqs
