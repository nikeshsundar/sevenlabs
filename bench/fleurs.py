"""Fetches a few real recordings with their text: the first ones of the public FLEURS test sets."""
import csv, io, json, os, sys, tarfile, urllib.request
sys.stdout.reconfigure(encoding='utf-8')
out = sys.argv[1]; want = int(sys.argv[2])
base = 'https://huggingface.co/datasets/google/fleurs/resolve/main/data/'
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'curl/8'}), timeout=60)
for lang in sys.argv[3:]:
    rows = {r[1]: r[2] for r in csv.reader(io.TextIOWrapper(get(f'{base}{lang}/dev.tsv'), 'utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE)}
    texts, taken = {}, 0
    with tarfile.open(fileobj=get(f'{base}{lang}/audio/dev.tar.gz'), mode='r|gz') as tar:
        for member in tar:
            name = os.path.basename(member.name)
            if not member.isfile() or name not in rows: continue
            with open(os.path.join(out, f'{lang}-{taken:02d}.wav'), 'wb') as f: f.write(tar.extractfile(member).read())
            texts[f'{lang}-{taken:02d}.wav'] = rows[name]; taken += 1
            if taken == want: break
    json.dump(texts, open(os.path.join(out, f'{lang}.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(lang, taken, list(texts.values())[0][:80])
