import json
import re
import sys
from pathlib import Path

import pymupdf
from PIL import Image, ImageChops, ImageOps


def save_drawing(page, bottom, destination):
    clip = pymupdf.Rect(0, 0, page.rect.width, bottom - 4)
    render = page.get_pixmap(matrix=pymupdf.Matrix(5, 5), colorspace=pymupdf.csGRAY, clip=clip)
    image = Image.frombytes('L', (render.width, render.height), render.samples)
    image = image.crop(ImageChops.invert(image).getbbox())
    image = ImageOps.pad(image, (1700, 1700), color=255)
    image = ImageOps.expand(image, 50, fill=255)
    for size, suffix in [(1800, ''), (320, '-small')]:
        output = image.resize((size, size), Image.Resampling.LANCZOS)
        contrast = 1.48 if suffix else 1.13
        output = output.point(lambda value: max(0, round((255 - (255 - value) * contrast) / 5) * 5))
        output = ImageOps.colorize(output, '#1c1916', 'white')
        output.save(f'{destination}{suffix}.webp', lossless=True, method=6)


def extract_levels(source, target):
    layers = ('A-WALL', 'A-WIND', 'A-DOOR', 'A-STAIR', 'A-KITCHEN', 'A-EQUIPMENT',
              'A-CABINETS', 'S-COLUMN', 'P-FIXT', 'A-HATCH', 'A-COUNTERTOP')
    document = pymupdf.open(source)
    assert len(document) == 5
    groups = document.get_ocgs()
    keep = [key for key, group in groups.items() if group['name'].startswith('X-Base Ontario|')
            and group['name'].split('|')[1].startswith(layers) and 'HIDDEN' not in group['name']]
    assert keep
    document.set_layer(-1, on=keep, off=[key for key in groups if key not in keep])
    levels = pymupdf.open(stream=document.tobytes(), filetype='pdf')
    (target / 'levels').mkdir(parents=True, exist_ok=True)
    for page in levels:
        scale = 1150 / page.rect.width
        crop = pymupdf.Rect(193, 60, 1017, 747) * (1 / scale)
        render = page.get_pixmap(matrix=pymupdf.Matrix(scale * 3, scale * 3),
                                 clip=crop, colorspace=pymupdf.csGRAY)
        drawing = Image.frombytes('L', (render.width, render.height), render.samples)
        drawing = drawing.resize((1648, 1374), Image.Resampling.LANCZOS)
        drawing = drawing.point(lambda value: max(0, round((255 - (255-value)*1.7)/15)*15))
        drawing.save(target / 'levels' / f'{page.number}.webp', lossless=True, method=6)


def extract(source, target, seed):
    (target / 'plans').mkdir(parents=True, exist_ok=True)
    units = []
    for page in pymupdf.open(source):
        text = ' '.join(word[4] for word in page.get_text('words'))
        number = re.search(r'UNIT (\d+)', text)[1]
        typical = re.search(r'TYPICAL FOR UNITS (\d+) AND (\d+)', text)
        details = re.search(r'(STUDIO|(\d+) BED) \| (\d+) BATH \| ([\d,]+) SF', text)
        save_drawing(page, page.search_for('UNIT ')[0].y0, target / 'plans' / number)
        for label in [number, *(typical.groups() if typical else [])]:
            units.append(dict(number=label, floor=int(label[0]), slot=number, plan=number,
                              beds=int(details[2] or 0), baths=int(details[3]),
                              area=int(details[4].replace(',', '')), duplex='DUPLEX' in text, visible=True))
    assert len(units) == 57
    units.sort(key=lambda unit: unit['number'])
    seed.write_text(json.dumps(units, indent=2) + '\n')


if __name__ == '__main__':
    output = Path(sys.argv[3])
    extract(sys.argv[1], output, Path(sys.argv[4]))
    extract_levels(sys.argv[2], output)
