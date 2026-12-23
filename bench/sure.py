"""How clearly is every letter spoken? And how fast?

    python sure.py list.json [-v]     [{"file": "a.wav", "text": "what it says", "group": "x"}, ...]

Gives the listening model the right text and asks how unlikely it finds that,
for each letter (CTC loss). 0 is perfectly clear. A slurred or odd sound costs
points long before a word is misunderstood. "pace" is milliseconds for each unit
of the engine's length weight; people reading aloud take about 70 in English.
"""
import json, re, sys, numpy as np, onnxruntime as ort, soundfile as sf, soxr
from pace import spoken, weigh
sys.stdout.reconfigure(encoding='utf-8')
items = json.load(open(sys.argv[1], encoding='utf-8'))
src = '../models/omnilingual'
ids = {}
for line in open(f'{src}/tokens.txt', encoding='utf-8'):
    if line.strip('\n'): t, n = line.rstrip('\n').rsplit(' ', 1); ids.setdefault(t, int(n))
o = ort.SessionOptions(); o.intra_op_num_threads = 6
model = ort.InferenceSession(f'{src}/any.onnx', o)

def loss(logp, target):
    """CTC forward, in logarithms. Blank is 0."""
    seq = [0]
    for t in target: seq += [t, 0]
    a = np.full(len(seq), -np.inf); a[0], a[1] = logp[0, 0], logp[0, seq[1]]
    seq = np.array(seq); skip = np.zeros(len(seq), bool); skip[2:] = (seq[2:] != 0) & (seq[2:] != seq[:-2])
    for row in logp[1:]:
        b = np.logaddexp(a, np.concatenate([[-np.inf], a[:-1]]))
        c = np.concatenate([[-np.inf, -np.inf], a[:-2]]); b = np.where(skip, np.logaddexp(b, c), b)
        a = b + row[seq]
    return -np.logaddexp(a[-1], a[-2])

groups = {}
units = weigh([i['text'] for i in items])
for item, unit in zip(items, units):
    x, rate = sf.read(item['file'], dtype='float32', always_2d=True)
    x = np.pad(soxr.resample(x.mean(axis=1), rate, 16000), 8000)
    x = (x - x.mean()) / (x.std() + 1e-7)
    z = model.run(None, {'x': x[None]})[0][0].astype(np.float64)
    logp = z - np.logaddexp.reduce(z, axis=1, keepdims=True)
    text = re.sub(r'\s+', ' ', re.sub(r"[^\w\s']", ' ', item['text'].lower())).strip()
    target = [ids[c] for c in text if c in ids]
    value, pace = loss(logp, target) / len(target), 1000 * spoken(item['file']) / unit
    groups.setdefault(item['group'], []).append((value, pace))
    if '-v' in sys.argv: print(f"  {item['file']:40s} {value:.3f}  pace {pace:.0f}")
for name, v in sorted(groups.items(), key=lambda g: np.mean([a for a, _ in g[1]])):
    print(f'{name:28s} unclear {np.mean([a for a, _ in v]):.3f} (worst {max(a for a, _ in v):.3f})  pace {np.mean([b for _, b in v]):.0f}  ({len(v)})')
