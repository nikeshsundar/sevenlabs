"""A page to hear old and new settings side by side: python before-after.py out/before-after.html"""
import base64, html, io, json, sys
import numpy as np, soundfile as sf
L = [i['text'] for i in json.load(open('out/clear2.json', encoding='utf-8'))[:4]]
H = ['My grandfather kept bees behind the house, and he talked to them every single morning.', "It's not that she didn't want to come; she just couldn't find anyone who would look after the shop."]
GROUPS = [
    ('Cloned voice, man', [(L[i], f'out/ming/omni12-man-{i}.wav', f'out/ming/p85s32-man-{i}.wav') for i in range(4)]),
    ('Cloned voice, woman', [(L[i], f'out/ming/omni12-woman-{i}.wav', f'out/ming/p102s32-woman-{i}.wav') for i in range(4)]),
    ('House voice Thalia', [(H[i], f'out/ming/house-before-thalia-{i}.wav', f'out/ming/house-after-thalia-{i}.wav') for i in range(2)]),
    ('House voice Orpheus', [(H[i], f'out/ming/house-before-orpheus-{i}.wav', f'out/ming/house-after-orpheus-{i}.wav') for i in range(2)]),
]
def sound(path):
    x, r = sf.read(path, dtype='float32', always_2d=True); x = x.mean(axis=1); w = r // 50
    l = np.sqrt((x[:len(x) // w * w].reshape(-1, w) ** 2).mean(axis=1)); on = np.where(l > l.max() * 0.03)[0]
    x = x[max(0, on[0] - 2) * w:(on[-1] + 6) * w] * (0.07 / np.sqrt((l[l > l.max() * 0.1] ** 2).mean()))
    f = io.BytesIO(); sf.write(f, np.clip(x, -0.99, 0.99), r, format='WAV', subtype='PCM_16')
    return 'data:audio/wav;base64,' + base64.b64encode(f.getvalue()).decode(), len(x) / r
body = ''
for name, rows in GROUPS:
    body += f'<h2>{name}</h2>'
    for text, old, new in rows:
        (a, s), (b, t) = sound(old), sound(new)
        body += f'<div class="line"><p>{html.escape(text)}</p><button data-s="{a}">Before <span>{s:.1f} s</span></button><button class="main" data-s="{b}">Now <span>{t:.1f} s</span></button></div>'
style = open('listen.template.html', encoding='utf-8').read().split('<style>')[1].split('</style>')[0]
open(sys.argv[1], 'w', encoding='utf-8').write(f'''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Calliope: before and now</title><style>{style}
h2 {{ font-size: 15px; margin: 40px 0 4px; }} .line {{ display: grid; grid-template-columns: 1fr auto auto; gap: 10px; align-items: center; padding: 14px 0; border-bottom: 1px solid var(--line); }}
.line p {{ margin: 0; color: var(--ink); font: 17px/1.45 'Sitka Text', Georgia, serif; }} .line span {{ opacity: .7; font-variant-numeric: tabular-nums; }} button.on {{ outline: 2px solid var(--ink); outline-offset: 2px; }}
@media (max-width: 560px) {{ .line {{ grid-template-columns: 1fr 1fr; }} .line p {{ grid-column: 1 / -1; }} }}</style>
<main><h1>Before and now</h1><p>Same voices, calmer pace, more careful pronunciation. If a word still sounds wrong, note which one.</p>{body}</main>
<script>const audio = new Audio(); let on; const off = () => on?.classList.remove('on')
audio.onended = off
for (const b of document.querySelectorAll('[data-s]')) b.onclick = () => {{ const same = on === b && !audio.paused; off(); audio.pause(); if (same) return; on = b; b.classList.add('on'); audio.src = b.dataset.s; audio.play() }}</script></html>''')
print('made')
