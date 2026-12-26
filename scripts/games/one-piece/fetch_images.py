# One Piece 卡圖：由官方日文網站下載，縮細做 300px 寬 WebP，存喺 img/one-piece/<卡號>.webp
# 已經有嘅唔會再下載。日文網站冇嘅卡（亞洲限定）就用亞洲英文網站嘅圖。
# 用法：python scripts/games/one-piece/fetch_images.py   （要先 pip install pillow）
import io, json, os, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'img', 'one-piece')
SOURCES = ['https://www.onepiece-cardgame.com/images/cardlist/card/',
           'https://asia-en.onepiece-cardgame.com/images/cardlist/card/']
UA = {'User-Agent': 'Mozilla/5.0 (compatible; card-price-bot)'}
WIDTH, QUALITY = 300, 75

def fetch(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
        except Exception:
            pass
        time.sleep(2 * (i + 1))
    return None

def one(cid):
    path = os.path.join(OUT, cid + '.webp')
    if os.path.exists(path): return 'skip'
    for src in SOURCES:
        data = fetch(src + cid + '.png')
        if data:
            im = Image.open(io.BytesIO(data)).convert('RGB')
            im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
            im.save(path, 'WEBP', quality=QUALITY, method=6)
            time.sleep(0.2)
            return 'jp' if src == SOURCES[0] else 'en'
    return 'missing'

cards = json.load(open(os.path.join(ROOT, 'data', 'one-piece', 'cards.json'), encoding='utf-8'))
os.makedirs(OUT, exist_ok=True)
ids = [c['id'] for c in cards]
count, missing = {}, []
with ThreadPoolExecutor(4) as ex:
    for i, (cid, r) in enumerate(zip(ids, ex.map(one, ids)), 1):
        count[r] = count.get(r, 0) + 1
        if r == 'missing': missing.append(cid)
        if i % 250 == 0: print(f'{i}/{len(ids)} {count}', flush=True)
print('done', count)
if missing: print('missing:', ' '.join(missing))
