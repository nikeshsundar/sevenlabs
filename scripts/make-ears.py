"""Teaches the world's listening model to write in one alphabet: npm run models

Omnilingual hears more than a thousand languages, but chooses the alphabet by
itself, and may write perfect Hindi in Urdu letters. So a few steps are added
at its end, one file for each alphabet:

1. Letters of other alphabets are forbidden, the wanted ones get a small push.
2. If more than a fifth of all letters would turn into silence by that, the
   speech was taken for another language, and the wanted ones get a big push.

Letters wrong in 16 recordings each of the FLEURS set (2026-12-23): Hindi 10.2%
before and 6.3% after, Tamil 5.7% before and 5.3% after. A clip that came out
in Urdu: 85% wrong with step 1 alone, 10% with both. The big push alone would
be bad: 31% wrong in a Tamil recording that is 6% wrong without it.

All of them share weights.bin; each adds only 5 MB.
"""
import os
import sys
import unicodedata

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
from onnx.external_data_helper import convert_model_to_external_data

FOLDER = sys.argv[1] if len(sys.argv) > 1 else 'models/omnilingual'
SCRIPTS = 'TAMIL DEVANAGARI TELUGU MALAYALAM KANNADA BENGALI GUJARATI GURMUKHI'.split()
SMALL, BIG = 1, 7
MOST_LOST = 0.2
# Change this when the steps change, and the files are made again.
VERSION = '2'

at = lambda name: os.path.join(FOLDER, name)

if os.path.exists(at('done')) and open(at('done')).read() == VERSION:
    print('have     alphabets of the listening model')
    sys.exit()

tokens = {}
with open(at('tokens.txt'), encoding='utf-8') as file:
    for line in file:
        if line.strip('\n'):
            text, number = line.rstrip('\n').rsplit(' ', 1)
            tokens[int(number)] = text


def is_silence(token):
    return token.startswith('<') and token.endswith('>')


def alphabets(token):
    # Without this, "<s>" would be Latin letters, and every pause would become a letter.
    if is_silence(token):
        return set()
    return {unicodedata.name(c, '?').split(' ')[0] for c in token if c.isalpha() or unicodedata.category(c).startswith('M')}


def vector(test):
    return np.array([test(tokens[i]) for i in range(len(tokens))], dtype=np.float32)


if not (os.path.exists(at('any.onnx')) and os.path.exists(at('weights.bin'))):
    # One left over from a try that was broken off would only grow.
    if os.path.exists(at('weights.bin')):
        os.remove(at('weights.bin'))
    model = onnx.load(at('model.int8.onnx'))
    convert_model_to_external_data(model, all_tensors_to_one_file=True, location='weights.bin', size_threshold=100_000)
    onnx.save(model, at('any.onnx'))

for script in SCRIPTS:
    model = onnx.load(at('any.onnx'), load_external_data=False)
    graph = model.graph
    out = graph.output[0].name
    for node in graph.node:
        node.output[:] = ['heard' if name == out else name for name in node.output]
        node.input[:] = ['heard' if name == out else name for name in node.input]

    foreign = vector(lambda token: bool(alphabets(token) - {script}))
    wanted = vector(lambda token: alphabets(token) == {script})
    values = {
        'is_foreign': foreign,
        'is_letter': np.maximum(foreign, wanted),
        'is_silence': vector(is_silence),
        'small_push': SMALL * wanted - 1000 * foreign,
        'more_push': (BIG - SMALL) * wanted,
        'most_lost': np.array(MOST_LOST, np.float32),
        'time': np.array([1], np.int64),
        'last': np.array([2], np.int64),
    }
    graph.initializer.extend(numpy_helper.from_array(value, name) for name, value in values.items())
    step = helper.make_node
    graph.node.extend([
        step('ArgMax', ['heard'], ['first'], axis=2, keepdims=0),
        step('Gather', ['is_foreign', 'first'], ['foreign_here']),
        step('Gather', ['is_letter', 'first'], ['letter_here']),
        step('Add', ['heard', 'small_push'], ['held']),
        step('ArgMax', ['held'], ['second'], axis=2, keepdims=0),
        step('Gather', ['is_silence', 'second'], ['silence_now']),
        step('Mul', ['foreign_here', 'silence_now'], ['lost_here']),
        step('ReduceSum', ['lost_here', 'time'], ['lost'], keepdims=1),
        step('ReduceSum', ['letter_here', 'time'], ['letters'], keepdims=1),
        step('Mul', ['letters', 'most_lost'], ['bearable']),
        step('Greater', ['lost', 'bearable'], ['too_much']),
        step('Cast', ['too_much'], ['insist_flat'], to=TensorProto.FLOAT),
        step('Unsqueeze', ['insist_flat', 'last'], ['insist']),
        step('Mul', ['insist', 'more_push'], ['push']),
        step('Add', ['held', 'push'], [out]),
    ])
    onnx.save(model, at(f'{script.lower()}.onnx'))
    print(f'made     {script.lower()}, {int(wanted.sum())} letters')

for name in os.listdir(FOLDER):
    if name.endswith('-strong.onnx'):
        os.remove(at(name))
with open(at('done'), 'w') as file:
    file.write(VERSION)
