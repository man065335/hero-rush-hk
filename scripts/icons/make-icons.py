# 產生網站同 Android App 圖示：兩張疊住嘅卡牌，前面嗰張有「$」。用法：python scripts/icons/make-icons.py
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
N = 2048  # 先畫大再縮細，邊位先夠滑
RED1, RED2, GOLD, WHITE, DARK = (150, 14, 20), (229, 57, 53), (245, 197, 24), (255, 255, 255), (18, 21, 29)


def background():
    g = Image.linear_gradient('L').resize((N * 2, N * 2)).rotate(45, resample=Image.BICUBIC)
    g = g.crop((N // 2, N // 2, N // 2 + N, N // 2 + N))
    return Image.composite(Image.new('RGB', (N, N), RED2), Image.new('RGB', (N, N), RED1), g).convert('RGBA')


def card(w, h, fill, edge, text=None):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=w // 8, fill=edge)
    b = w // 16
    d.rounded_rectangle((b, b, w - 1 - b, h - 1 - b), radius=w // 11, fill=fill)
    if text:
        d.text((w / 2, h / 2), text, font=ImageFont.truetype('arialbd.ttf', int(h * 0.62)), fill=GOLD, anchor='mm')
    return im


def art(scale):
    """scale：卡牌高度佔畫面幾多（Android 圖示安全區細啲）"""
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    h = int(N * scale)
    w = h * 5 // 7
    def put(c, angle, dx, dy):
        c = c.rotate(angle, expand=True, resample=Image.BICUBIC)
        pos = (N // 2 + int(dx * h) - c.width // 2, N // 2 + int(dy * h) - c.height // 2)
        sh = Image.new('RGBA', (N, N), (0, 0, 0, 0))
        sh.paste((0, 0, 0, 110), (pos[0], pos[1] + h // 40), c.getchannel('A'))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(h // 40)))
        im.alpha_composite(c, pos)
    put(card(w, h, GOLD, WHITE), 14, -0.17, -0.01)
    put(card(w, h, DARK, WHITE, '$'), -8, 0.13, 0.02)
    return im


def save(im, size, path):
    path = ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    im.resize((size, size), Image.LANCZOS).save(path, optimize=True)


full = background()
full.alpha_composite(art(0.66))
rounded = Image.new('RGBA', (N, N), (0, 0, 0, 0))
mask = Image.new('L', (N, N), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, N - 1, N - 1), radius=N // 5, fill=255)
rounded.paste(full, (0, 0), mask)
save(rounded, 192, 'img/icon-192.png')
save(rounded, 512, 'img/icon-512.png')
save(full.convert('RGB'), 180, 'img/apple-touch-icon.png')
maskable = background()
maskable.alpha_composite(art(0.50))
save(maskable.convert('RGB'), 512, 'img/icon-maskable-512.png')

RES = 'android/app/src/main/res/'
save(background().convert('RGB'), 432, RES + 'drawable-nodpi/ic_bg.png')
save(art(0.37), 432, RES + 'drawable-nodpi/ic_fg.png')
save(rounded, 512, RES + 'drawable-nodpi/splash.png')
