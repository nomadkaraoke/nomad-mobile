"""Remove keys from every locale file that en.json no longer has. Usage: prune_locales.py <messages dir>"""
import json, sys, glob, os

def prune(loc, en):
    removed = 0
    for k in list(loc.keys()):
        if k not in en:
            del loc[k]; removed += 1
        elif isinstance(loc[k], dict) and isinstance(en[k], dict):
            removed += prune(loc[k], en[k])
    return removed

d = sys.argv[1]
en = json.load(open(os.path.join(d, 'en.json'), encoding='utf-8'))
total = 0
for f in sorted(glob.glob(os.path.join(d, '*.json'))):
    if os.path.basename(f) in ('en.json',) or os.path.basename(f).startswith('.'):
        continue
    raw = open(f, encoding='utf-8').read()
    loc = json.loads(raw)
    n = prune(loc, en)
    if n:
        out = json.dumps(loc, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else '')
        open(f, 'w', encoding='utf-8').write(out)
        total += n
print('removed', total)
