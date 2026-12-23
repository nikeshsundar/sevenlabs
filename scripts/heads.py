"""
Cuts the marble heads out of their museum photos: python scripts/heads.py <photos> <model.onnx> [id ...]

The photos are free to use (CC0), from the Open Access collection of The
Metropolitan Museum of Art; <photos>/<id>.jpg is the "primaryImage" of
https://www.metmuseum.org/art/collection/search/<id>. The model is
BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx, from the releases of rembg.
Needs pillow, numpy, scipy and onnxruntime.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

# The voice, and which part of the height is kept: below that is the stand of the museum.
HEADS = {
    254496: ('thalia', 1), 254639: ('clio', 0.81), 256431: ('erato', 0.86), 257603: ('urania', 1), 257433: ('melpo', 0.965),
    247994: ('orpheus', 1), 249049: ('linus', 0.8), 248579: ('arion', 0.8), 252932: ('musaeus', 0.955), 257882: ('homer', 0.79),
}
TALL = 900
Image.MAX_IMAGE_PIXELS = None


def mask_of(photo, session):
    small = np.asarray(photo.resize((1024, 1024), Image.LANCZOS), np.float32) / 255
    small = (small - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    out = session.run(None, {session.get_inputs()[0].name: small.transpose(2, 0, 1)[None].astype(np.float32)})[-1][0, 0]
    out = 1 / (1 + np.exp(-out))
    # Only the largest piece. The rest is reflections and labels.
    names, count = ndimage.label(out > 0.5)
    if count > 1:
        sizes = ndimage.sum(out > 0.5, names, range(1, count + 1))
        out = out * ndimage.binary_dilation(names == 1 + int(np.argmax(sizes)), iterations=4)
    return Image.fromarray((out * 255).astype(np.uint8)).resize(photo.size, Image.LANCZOS)


def main(photos, model, *chosen):
    work = Path(photos) / 'masks'
    work.mkdir(exist_ok=True)
    session = None
    target = Path(__file__).parent.parent / 'src/renderer/public/heads'
    target.mkdir(parents=True, exist_ok=True)
    for number, (name, end) in HEADS.items():
        if chosen and str(number) not in chosen:
            continue
        photo = Image.open(Path(photos) / f'{number}.jpg').convert('RGB')
        photo.thumbnail((2400, 2400), Image.LANCZOS)
        kept = work / f'{number}.png'
        if not kept.exists():
            if session is None:
                import onnxruntime
                session = onnxruntime.InferenceSession(model, providers=['CPUExecutionProvider'])
            mask_of(photo, session).save(kept)
        mask = np.asarray(Image.open(kept), np.float32) / 255
        # A hair narrower, so that no rim of the old background stays.
        mask = np.clip((ndimage.gaussian_filter(ndimage.grey_erosion(mask, size=(3, 3)), 0.8) - 0.25) / 0.65, 0, 1)
        rows = np.where((mask > 0.05).any(axis=1))[0]
        mask[int(rows[0] + end * (rows[-1] - rows[0])):] = 0
        grey = np.asarray(photo.convert('L'), np.float32) / 255
        inside = grey[mask > 0.9]
        low, high = np.percentile(inside, [1, 99.3])
        grey = np.clip((grey - low) / (high - low), 0, 1)
        # Every head gets the same brightness in the middle.
        grey = grey ** (np.log(0.6) / np.log(np.median(grey[mask > 0.9])))
        grey = 0.07 + 0.91 * grey
        rows, columns = np.where(mask > 0.05)
        top, bottom, left, right = rows.min(), rows.max() + 1, columns.min(), columns.max() + 1
        picture = Image.fromarray(np.dstack([grey, mask]).__mul__(255).astype(np.uint8)[top:bottom, left:right], 'LA')
        picture = picture.resize((round(picture.width * TALL / picture.height), TALL), Image.LANCZOS)
        picture.save(target / f'{name}.webp', quality=86, alpha_quality=95, method=6)
        if name == 'linus':
            stone(photo, target)
        if name == 'thalia':
            icon(picture)
        print(name, picture.size, (target / f'{name}.webp').stat().st_size // 1024, 'kB', flush=True)


def stone(photo, target):
    """A piece of his chest, for the letters of voices that have no head."""
    w, h = photo.size
    piece = np.asarray(photo.convert('L').crop((int(w * 0.36), int(h * 0.6), int(w * 0.6), int(h * 0.8))).resize((900, 900), Image.LANCZOS), np.float32)
    grain = piece - ndimage.gaussian_filter(piece, 60)
    light = np.linspace(236, 176, 900)[:, None]
    Image.fromarray(np.clip(light + grain * 1.5, 0, 255).astype(np.uint8)).save(target / 'stone.webp', quality=80, method=6)


def icon(head):
    size = 1024
    plate = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    shape = Image.new('L', (size, size), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(shape).rounded_rectangle((16, 16, size - 16, size - 16), 220, fill=255)
    plate.paste((255, 107, 74, 255), mask=shape)
    figure = head.convert('RGBA').resize((round(head.width * 900 / head.height), 900), Image.LANCZOS)
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    layer.alpha_composite(figure, ((size - figure.width) // 2, size - 16 - 850))
    from PIL import ImageChops
    layer.putalpha(ImageChops.multiply(layer.getchannel('A'), shape))
    plate.alpha_composite(layer)
    plate.resize((256, 256), Image.LANCZOS).save(Path(__file__).parent.parent / 'resources/icon.png', optimize=True)


if __name__ == '__main__':
    main(*sys.argv[1:])
