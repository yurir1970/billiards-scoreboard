"""앱 아이콘 만들기: 애플 아이콘처럼 매끈한 그라데이션 바탕 + 입체 당구공 3개(흰 공·노란 공·주황 공).
실행: py tools/make_icons.py  →  icons/ 폴더에 PNG 저장
  icon-192/512.png     둥근 사각형(바깥은 투명) - 일반 아이콘
  maskable-512.png     꽉 찬 사각형, 공은 가운데 안전 영역 안 - 안드로이드가 모양을 잘라 씀
  apple-touch-icon.png 꽉 찬 사각형 - 아이폰이 모서리를 둥글게 잘라 씀
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'icons'
OUT.mkdir(exist_ok=True)
S = 1024  # 크게 그린 뒤 줄여서 가장자리를 매끄럽게

yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)


def background():
    """위는 밝은 숯색, 아래는 짙은 남색이 도는 검정 + 위쪽 주황빛 (애플식 부드러운 그라데이션)"""
    t = yy / S
    top, bot = np.array([58, 61, 70]), np.array([18, 19, 24])
    rgb = top[None, None, :] * (1 - t[..., None]) + bot[None, None, :] * t[..., None]
    # 위쪽 가운데 따뜻한 빛
    d = np.sqrt(((xx - S * .5) / (S * .75)) ** 2 + ((yy + S * .05) / (S * .55)) ** 2)
    glow = np.clip(1 - d, 0, 1) ** 2
    rgb += glow[..., None] * np.array([90, 40, 15])
    return np.clip(rgb, 0, 255)


def shade_ball(rgb, cx, cy, r, base):
    """구 하나를 빛·그림자·반사광으로 입체 있게 그림 (rgb 배열에 바로 그림)"""
    nx, ny = (xx - cx) / r, (yy - cy) / r
    d2 = nx ** 2 + ny ** 2
    inside = d2 <= 1
    nz = np.sqrt(np.clip(1 - d2, 0, 1))
    L = np.array([-0.45, -0.6, 0.66]); L /= np.linalg.norm(L)  # 왼쪽 위에서 비추는 빛
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    # 반사광(하이라이트)
    Hv = L + np.array([0, 0, 1.0]); Hv /= np.linalg.norm(Hv)
    spec = np.clip(nx * Hv[0] + ny * Hv[1] + nz * Hv[2], 0, 1) ** 70
    # 아래쪽 반사(바닥 빛이 살짝 비침)와 테두리 어둡게
    rim = (1 - nz) ** 2
    bounce = np.clip(ny, 0, 1) * (1 - nz) * 0.35
    base = np.array(base, dtype=np.float32)
    col = base[None, None, :] * (0.38 + 0.72 * diff[..., None]) * (1 - 0.35 * rim[..., None])
    col += bounce[..., None] * base * 0.6
    col += spec[..., None] * 255 * 0.95
    # 가장자리 부드럽게(안티앨리어싱은 축소로 처리)
    a = np.clip((1 - np.sqrt(d2)) * r / 1.5, 0, 1)[..., None]
    rgb[:] = np.where(inside[..., None], rgb * (1 - a) + np.clip(col, 0, 255) * a, rgb)


def soft_shadow(img, cx, cy, r):
    sh = Image.new('L', (S, S), 0)
    ImageDraw.Draw(sh).ellipse([cx - r * .95, cy + r * .72, cx + r * .95, cy + r * 1.08], fill=235)
    sh = sh.filter(ImageFilter.GaussianBlur(r * .16))
    a = np.asarray(sh, dtype=np.float32)[..., None] / 255 * 0.75
    img[:] = img * (1 - a)


def draw(k):
    """k: 공 배치 크기 비율 (maskable은 안쪽으로 작게)"""
    rgb = background()
    c = S / 2
    r = 178 * k
    # 노란 공(뒤), 흰 공(왼쪽 앞), 주황 공(오른쪽 앞) — 삼각형으로 모임
    balls = [
        (c + 10 * k, c - 150 * k, r * .93, (255, 212, 50)),   # 노란 공 (조금 뒤라 약간 작게)
        (c - 175 * k, c + 95 * k, r, (238, 238, 242)),        # 흰 공
        (c + 180 * k, c + 120 * k, r, (255, 104, 52)),        # 주황(빨간) 공
    ]
    for x, y, rr, _ in balls:
        soft_shadow(rgb, x, y, rr)
    for x, y, rr, col in balls:
        shade_ball(rgb, x, y, rr, col)
    return Image.fromarray(rgb.astype(np.uint8), 'RGB')


def squircle_mask(size):
    """애플 아이콘처럼 둥근 사각형(슈퍼타원) 모양 틀"""
    n = 5.0
    g = np.linspace(-1, 1, size * 4, dtype=np.float32)
    X, Y = np.meshgrid(g, g)
    m = (np.abs(X / .94) ** n + np.abs(Y / .94) ** n) <= 1
    return Image.fromarray((m * 255).astype(np.uint8), 'L').resize((size, size), Image.LANCZOS)


full = draw(1.0)
safe = draw(0.8)
for name, size, src, rounded in (('icon-192.png', 192, full, True), ('icon-512.png', 512, full, True),
                                 ('maskable-512.png', 512, safe, False), ('apple-touch-icon.png', 180, full, False)):
    im = src.resize((size, size), Image.LANCZOS)
    if rounded:
        im = im.convert('RGBA'); im.putalpha(squircle_mask(size))
    im.save(OUT / name, optimize=True)
    print('만듦', name)
