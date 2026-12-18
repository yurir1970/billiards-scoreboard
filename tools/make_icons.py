"""앱 아이콘 만들기: 검은 바탕 + 라임 공과 흰 공 (글래스 느낌의 반사광).
실행: py tools/make_icons.py  →  icons/ 폴더에 PNG 저장
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'icons'
OUT.mkdir(exist_ok=True)
S = 1024  # 크게 그린 뒤 줄여서 가장자리를 매끄럽게


def ball(img, cx, cy, r, color, shade):
    d = ImageDraw.Draw(img)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=shade)
    d.ellipse([cx - r * .94, cy - r * .98, cx + r * .9, cy + r * .86], fill=color)
    # 위쪽 반사광
    hl = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(hl).ellipse([cx - r * .55, cy - r * .78, cx - r * .05, cy - r * .38], fill=(255, 255, 255, 170))
    img.alpha_composite(hl.filter(ImageFilter.GaussianBlur(r * .06)))


def draw(maskable):
    img = Image.new('RGBA', (S, S), (0, 0, 0, 255))
    # 은은한 라임 빛(앱 바탕과 같은 느낌)
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([-S * .2, -S * .35, S * .8, S * .55], fill=(163, 230, 53, 70))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(S * .12)))
    k = .78 if maskable else 1.0  # 마스크 아이콘은 가장자리가 잘려도 되게 안쪽으로
    c = S / 2
    # 그림자
    sh = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    for x, y, r in ((c - 120 * k, c + 40 * k, 250 * k), (c + 190 * k, c + 150 * k, 170 * k)):
        sd.ellipse([x - r, y + r * .75, x + r, y + r * 1.05], fill=(0, 0, 0, 160))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(20)))
    ball(img, c + 190 * k, c + 150 * k, 170 * k, (240, 240, 244, 255), (150, 150, 158, 255))
    ball(img, c - 120 * k, c + 40 * k, 250 * k, (190, 242, 100, 255), (101, 163, 13, 255))
    return img


for name, size, mask in (('icon-192.png', 192, False), ('icon-512.png', 512, False),
                         ('maskable-512.png', 512, True), ('apple-touch-icon.png', 180, False)):
    draw(mask).convert('RGB').resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
    print('만듦', name)
