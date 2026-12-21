# 產生網站同 App 圖示：一隻手渣住三張卡，卡背係「$」。用法：python scripts/icons/make-icons.py
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
N = 2048  # 先畫大再縮細，邊位先夠滑
RED1, RED2, GOLD, WHITE, DARK = (150, 14, 20), (229, 57, 53), (245, 197, 24), (255, 255, 255), (18, 21, 29)
SKIN, NAIL, INK = (255, 205, 160), (255, 232, 210), (70, 25, 20)
PIVOT, CARD = (500, 780), (360, 504)  # 三張卡由呢點張開；坐標以 1024 × 1024 計


def background():
    g = Image.linear_gradient('L').resize((N * 2, N * 2)).rotate(45, resample=Image.BICUBIC)
    g = g.crop((N // 2, N // 2, N // 2 + N, N // 2 + N))
    return Image.composite(Image.new('RGB', (N, N), RED2), Image.new('RGB', (N, N), RED1), g).convert('RGBA')


def art(scale, centre=(505, 565)):
    """scale：圖案縮放；centre：1024 坐標入面邊一點放喺畫面正中"""
    z = N / 1024 * scale
    at = lambda x, y: (N / 2 + (x - centre[0]) * z, N / 2 + (y - centre[1]) * z)
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))

    def layer():
        l = Image.new('RGBA', (N, N), (0, 0, 0, 0))
        return l, ImageDraw.Draw(l)

    def put(l):
        sh = Image.new('RGBA', (N, N), (0, 0, 0, 0))
        sh.paste((0, 0, 0, 110), (0, int(12 * z)), l.getchannel('A'))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(12 * z)))
        im.alpha_composite(l)

    def card(angle, dx, fill, ink):
        l, d = layer()
        (px, py), (w, h) = at(PIVOT[0] + dx, PIVOT[1]), (CARD[0] * z, CARD[1] * z)
        x, y = px - w / 2, py - h
        def box(b, r, **k): d.rounded_rectangle((x + b, y + b, x + w - b, y + h - b), radius=r, **k)
        box(0, w / 8, fill=WHITE)
        box(w / 16, w / 11, fill=fill)
        box(w / 7, w / 16, outline=ink, width=int(w / 45))
        d.text((px, y + h * 0.37), '$', font=ImageFont.truetype('arialbd.ttf', int(h * 0.42)), fill=ink, anchor='mm')
        put(l.rotate(angle, resample=Image.BICUBIC, center=(px, py)))

    def cap(d, a, b, r, c):
        a, b, r = at(*a), at(*b), r * z
        d.line([a, b], fill=c, width=int(2 * r))
        for x, y in (a, b):
            d.ellipse((x - r, y - r, x + r, y + r), fill=c)

    for a, dx, f, i in ((30, -75, GOLD, DARK), (0, 0, DARK, GOLD), (-30, 75, GOLD, DARK)):
        card(a, dx, f, i)
    l, d = layer()
    # 先畫晒深色邊，再畫手掌、手指
    cap(d, (660, 760), (740, 1000), 103, INK)
    cap(d, (660, 760), (740, 1000), 92, SKIN)
    for a, b, r in (((690, 905), (470, 935), 40), ((695, 840), (425, 868), 44), ((690, 770), (405, 792), 46), ((670, 700), (430, 716), 44)):
        cap(d, a, b, r + 11, INK)
        cap(d, a, b, r, SKIN)
        x, y = b
        d.rounded_rectangle((*at(x - 22, y - 21), *at(x + 16, y + 21)), radius=17 * z, fill=NAIL)
    # 手背連返手指，遮走右邊嘅深色線
    for a, b, r in (((672, 706), (690, 780), 46), ((680, 770), (712, 860), 62), ((676, 760), (742, 1000), 74)):
        cap(d, a, b, r, SKIN)
    # 衫袖
    t = math.radians(-14)
    p = [at(760 + (x - 760) * math.cos(t) - (y - 1000) * math.sin(t), 1000 + (x - 760) * math.sin(t) + (y - 1000) * math.cos(t))
         for x, y in ((600, 950), (3000, 950), (3000, 3000), (600, 3000))]
    d.line(p + p[:2], fill=WHITE, width=int(44 * z), joint='curve')
    d.polygon(p, fill=DARK)
    d.line(p + p[:2], fill=DARK, width=int(20 * z), joint='curve')
    put(l)
    return im


def save(im, size, path):
    path = ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    im.resize((size, size), Image.LANCZOS).save(path, optimize=True)


full = background()
full.alpha_composite(art(0.92))
rounded = Image.new('RGBA', (N, N), (0, 0, 0, 0))
mask = Image.new('L', (N, N), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, N - 1, N - 1), radius=N // 5, fill=255)
rounded.paste(full, (0, 0), mask)
save(rounded, 192, 'img/icon-192.png')
save(rounded, 512, 'img/icon-512.png')
save(full.convert('RGB'), 180, 'img/apple-touch-icon.png')
maskable = background()
maskable.alpha_composite(art(0.70))
save(maskable.convert('RGB'), 512, 'img/icon-maskable-512.png')

APP = 'mobile/assets/'
save(full.convert('RGB'), 1024, APP + 'icon.png')
save(rounded, 512, APP + 'splash-icon.png')
save(rounded, 192, APP + 'favicon.png')
save(background().convert('RGB'), 432, APP + 'android-icon-background.png')
save(art(0.52), 432, APP + 'android-icon-foreground.png')  # Android 只保證中間 66/108 睇得見
