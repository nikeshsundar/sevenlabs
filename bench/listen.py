"""Makes a blind listening test out of two sets of recordings.

    python listen.py out/ming/ming6 out/ming/omni12 out/listen.html

Both sides are made equally loud, because the louder one always seems better.
"""
import base64, io, json, re, sys
from pathlib import Path
import numpy as np, soundfile as sf

one, two, out = sys.argv[1:4]
source = Path('compare.cjs').read_text(encoding='utf-8')
LINES = [a or b for a, b in re.findall(r"^  (?:'([^'\n]*)'|\"([^\"\n]*)\"),?$", source, re.M)]
REAL = {'man': 'out/whole.wav', 'woman': 'out/fleurs/en_us-13.wav'}

def sound(path):
    x, rate = sf.read(path, dtype='float32', always_2d=True)
    x = x.mean(axis=1)
    # Loudness of the parts where somebody speaks.
    width = rate // 20
    levels = np.sqrt(np.mean(x[:len(x) // width * width].reshape(-1, width) ** 2, axis=1))
    x = x * (0.08 / np.sqrt(np.mean(levels[levels > levels.max() * 0.1] ** 2)))
    peak = np.abs(x).max()
    if peak > 0.98: raise SystemExit(f'{path} would be cut off ({peak:.2f})')
    file = io.BytesIO()
    sf.write(file, x, rate, format='WAV', subtype='PCM_16')
    return 'data:audio/wav;base64,' + base64.b64encode(file.getvalue()).decode()

pairs = [{'who': who, 'text': LINES[i], 'one': sound(f'{one}-{who}-{i}.wav'), 'two': sound(f'{two}-{who}-{i}.wav')} for who in REAL for i in range(4)]
page = Path('listen.template.html').read_text(encoding='utf-8')
Path(out).write_text(page.replace('/*DATA*/null', json.dumps({'pairs': pairs, 'real': {k: sound(v) for k, v in REAL.items()}}, ensure_ascii=False)), encoding='utf-8')
print(len(pairs), 'pairs', round(Path(out).stat().st_size / 1e6, 1), 'MB')
