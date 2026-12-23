"""Scores how clean recordings sound, 1 to 5, with Microsoft's DNSMOS P.835.

    python judge.py a.wav b.wav ...

Prints speech, background and overall. It was trained on what people said about
noisy calls, so it hears hiss, buzz and garble. It cannot tell whether a voice
is moving, or whether it is the right voice.
"""
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import soundfile as sf
import soxr

RATE, LENGTH = 16000, 144160
model = ort.InferenceSession(str(Path(__file__).parent.parent / 'models/judge/dnsmos.onnx'))
# From dnsmos_local.py in microsoft/DNS-Challenge: raw scores to what people gave.
CURVES = [
    np.poly1d([-0.08397278, 1.22083953, 0.0052439]),
    np.poly1d([-0.13166888, 1.60915514, -0.39604546]),
    np.poly1d([-0.06766283, 1.11546468, 0.04602535]),
]

for name in sys.argv[1:]:
    sound, rate = sf.read(name, dtype='float32', always_2d=True)
    sound = soxr.resample(sound.mean(axis=1), rate, RATE)
    while len(sound) < LENGTH:
        sound = np.concatenate([sound, sound])
    scores = []
    for start in range(0, len(sound) - LENGTH + 1, RATE):
        piece = sound[start:start + LENGTH].astype('float32')[None]
        raw = model.run(None, {'input_1': piece})[0][0]
        scores.append([curve(value) for curve, value in zip(CURVES, raw)])
    speech, noise, overall = np.mean(scores, axis=0)
    print(f'{Path(name).name:28} speech {speech:.2f}  background {noise:.2f}  overall {overall:.2f}')
