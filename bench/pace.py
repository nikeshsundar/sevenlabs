"""How long do real people take for a text, for each unit of the engine's length weight?"""
import json, subprocess, sys, numpy as np, soundfile as sf
sys.stdout.reconfigure(encoding='utf-8')
def spoken(path):
    x, r = sf.read(path, dtype='float32'); w = r // 50
    l = np.sqrt((x[:len(x)//w*w].reshape(-1, w) ** 2).mean(axis=1)); on = np.where(l > l.max() * 0.05)[0]
    return (on[-1] - on[0] + 1) / 50
def weigh(texts): return [float(v) for v in subprocess.run([str(__import__('pathlib').Path('out/weigh.exe').resolve())], input='\n'.join(t.replace('\n', ' ') for t in texts) + '\n', capture_output=True, encoding='utf-8').stdout.split()]
if __name__ == '__main__':
    for lang in ['en_us', 'ta_in', 'hi_in']:
        t = json.load(open(f'out/fleurs/{lang}.json', encoding='utf-8')); w = weigh(t.values()); s = [spoken('out/fleurs/' + n) for n in t]
        k = np.array(s) / np.array(w) * 1000
        wpm = [60 * len(x.split()) / d for x, d in zip(t.values(), s)]
        print(f'{lang}: {np.median(k):.1f} ms a unit (middle half {np.percentile(k,25):.1f} to {np.percentile(k,75):.1f}), {np.median(wpm):.0f} words a minute, {len(t)} people')
    for name, wav, said in [('man', 'out/whole.wav', open('out/whole.txt', encoding='utf-8').read().strip()), ('woman', 'out/fleurs/en_us-13.wav', 'Although three people were inside the house when the car impacted it, none of them were hurt.')]:
        print(name, f'{1000 * spoken(wav) / weigh([said])[0]:.1f} ms a unit')
    print('nice to meet you:', 1000 / weigh(['Nice to meet you.'])[0])
