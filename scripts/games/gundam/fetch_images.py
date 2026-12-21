# 高達卡牌遊戲卡圖：由官方網站下載（日文優先，冇就用英文、繁中），縮細做 300px 寬 WebP，存喺 img/gundam/<卡號>.webp
# 官方網站唔俾其他網站直接顯示卡圖，所以要自己存。已經有嘅唔會再下載。
# 用法：python scripts/games/gundam/fetch_images.py   （要先 pip install pillow）
import io, json, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'img', 'gundam')
SOURCES = ['https://www.gundam-gcg.com/jp/images/cards/card/',
           'https://www.gundam-gcg.com/en/images/cards/card/',
           'https://www.gundam-gcg.com/zh-tw/images/cards/card/']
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
    for k, src in enumerate(SOURCES):
        data = fetch(src + cid + '.webp')
        if data:
            im = Image.open(io.BytesIO(data)).convert('RGB')
            im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
            im.save(path, 'WEBP', quality=QUALITY, method=6)
            time.sleep(0.2)
            return ['ja', 'en', 'tc'][k]
    return 'missing'

os.makedirs(OUT, exist_ok=True)
cards = json.load(open(os.path.join(ROOT, 'data', 'gundam', 'cards.json'), encoding='utf-8'))
ids = [c['id'] for c in cards]
count = {}
with ThreadPoolExecutor(4) as ex:
    for i, r in enumerate(ex.map(one, ids)):
        count[r] = count.get(r, 0) + 1
        if (i + 1) % 300 == 0: print(f'{i + 1}/{len(ids)} {count}', flush=True)
print('done', count)
