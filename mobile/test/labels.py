# 失敗時列出畫面上面嘅字，方便睇卡喺邊
import json, sys
s = open(sys.argv[1], encoding='utf8').read()
out = []
def go(n):
    a = n.get('attributes', {})
    t = a.get('accessibilityText') or a.get('text')
    if t: out.append(t)
    for c in n.get('children', []): go(c)
go(json.loads(s[s.index('{'):]))
print('ON SCREEN:', out[:80])
