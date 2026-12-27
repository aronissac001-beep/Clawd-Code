"""Original 32x32 pictures for things whose SS14 art has no usable licence. Run: python3 tools/draw-art.py"""
from PIL import Image, ImageDraw
import os
OUT = os.path.join(os.path.dirname(__file__), '..', 'content', 'art')
def art(name):
    def wrap(f):
        im = Image.new('RGBA', (32, 32)); f(ImageDraw.Draw(im)); im.save(os.path.join(OUT, name + '.png')); return f
    return wrap
INK = '#23282b'
@art('ToiletEmpty')
def _(d):
    d.rounded_rectangle((9, 3, 22, 10), 2, '#dfe4e2', INK); d.line((11, 8, 20, 8), '#aab3b1'); d.rectangle((19, 4, 20, 5), '#8d9896')
    d.ellipse((8, 10, 23, 28), '#eef1ef', INK); d.ellipse((11, 13, 20, 25), '#9fb0b3', '#7e8c8e'); d.ellipse((13, 17, 18, 23), '#5f8794')
@art('PowerCellRecharger')
def _(d):
    d.rounded_rectangle((6, 14, 25, 27), 2, '#59636a', INK); d.rectangle((8, 16, 23, 18), '#7b878e'); d.rectangle((11, 8, 20, 17), '#2f363a', INK)
    d.rectangle((13, 10, 18, 15), '#3c454a'); d.rectangle((9, 22, 11, 24), '#5fd07a'); d.rectangle((13, 22, 22, 24), '#39423f'); d.line((14, 23, 18, 23), '#5fd07a')
@art('AmeShielding')
def _(d):
    d.rectangle((0, 0, 31, 31), '#3f464b', INK); d.rectangle((3, 3, 28, 28), '#565f66'); d.rectangle((6, 6, 25, 25), '#474f55', '#6c767d')
    for x, y in ((4, 4), (26, 4), (4, 26), (26, 26)): d.rectangle((x, y, x + 1, y + 1), '#98a3aa')
    d.line((8, 16, 23, 16), '#2e3438'); d.line((16, 8, 16, 23), '#2e3438')
@art('AmeCore')
def _(d):
    d.rectangle((0, 0, 31, 31), '#3f464b', INK); d.ellipse((5, 5, 26, 26), '#22393f', '#6c767d'); d.ellipse((9, 9, 22, 22), '#3f9fb0'); d.ellipse((12, 12, 19, 19), '#a9f1f5')
@art('SpaceCash1000')
def _(d):
    for i in range(3): d.rectangle((6 + i, 17 - i * 3, 24 + i, 24 - i * 3), '#5f9f6b', '#2d5136'); d.ellipse((13 + i, 18 - i * 3, 17 + i, 23 - i * 3), '#a8d3ab')
@art('DrinkGlass')
def _(d):
    d.polygon(((11, 9), (21, 9), (19, 25), (13, 25)), '#bcd9df90', '#e6f4f7'); d.line((13, 11, 14, 22), '#ffffffc0')
@art('ToyHammer')
def _(d):
    d.line((9, 26, 19, 14), '#d9b23b', 3); d.polygon(((14, 8), (20, 4), (27, 14), (21, 18)), '#d9483b', INK); d.line((17, 7, 23, 16), '#f0857b')
@art('BaseBallBat')
def _(d):
    d.line((6, 26, 11, 21), '#6d4526', 2); d.line((11, 21, 25, 7), '#b77f45', 4); d.line((13, 18, 24, 7), '#d9a565')
@art('TennisBall')
def _(d): d.ellipse((11, 12, 20, 21), '#c9dd4a', '#7d8a2a'); d.arc((7, 11, 15, 22), 300, 60, '#f3f7d5')
@art('ClothingEyesGlassesNoir')
def _(d): d.rectangle((7, 14, 14, 18), '#16191b', '#2c3236'); d.rectangle((17, 14, 24, 18), '#16191b', '#2c3236'); d.line((14, 15, 17, 15), '#2c3236'); d.line((8, 15, 10, 15), '#6b7880'); d.line((18, 15, 20, 15), '#6b7880')
@art('parcel')
def _(d): d.rectangle((9, 11, 22, 23), '#b08d5f', '#5c4528'); d.line((9, 15, 22, 15), '#8b6c45'); d.rectangle((15, 11, 17, 23), '#cdb084')
# What fills a glass, white so the client can tint it to the drink.
for n in range(1, 5):
    def fill(d, n=n):
        top = 23 - n * 3; k = (top - 9) / 16; d.polygon(((12 + 2 * k, top), (20 - 2 * k, top), (18.4, 24), (13.6, 24)), '#ffffffd0')
    art(f'fill{n}')(fill)
# The unstable crystal: asleep, running, bright, and cracking.
def crystal(name, body, edge, core, cracks=False):
    def f(d):
        d.ellipse((6, 25, 25, 31), '#2c3236', INK); d.ellipse((9, 26, 22, 30), '#59636a')
        d.polygon(((15, 0), (22, 9), (21, 21), (16, 28), (10, 21), (9, 9)), body, edge); d.polygon(((15, 1), (13, 12), (16, 27), (10, 21), (9, 9)), core); d.line((15, 1, 13, 12), edge); d.line((13, 12, 16, 27), edge); d.line((13, 12, 21, 10), edge)
        d.polygon(((6, 15), (9, 19), (8, 26), (5, 23)), body, edge); d.polygon(((25, 14), (27, 20), (25, 26), (22, 20)), body, edge)
        if cracks: d.line((17, 3, 19, 9, 15, 14, 19, 19, 16, 25), '#fff6d8'); d.line((15, 14, 10, 16), '#fff6d8'); d.line((25, 16, 24, 22), '#fff6d8')
    art(name)(f)
crystal('Crystal', '#8f7a34', '#4e421c', '#b39a48'); crystal('Crystal1', '#e0b62e', '#7a5d12', '#f7dc6c'); crystal('Crystal2', '#f2d35a', '#a07c1e', '#fff3b0'); crystal('Crystal3', '#d8542c', '#6b2110', '#f59a4a', True)
def collector(name, lamp, glow):
    def f(d):
        d.rectangle((4, 25, 27, 30), '#3f464b', INK); d.rectangle((10, 8, 21, 26), '#59636a', INK); d.rectangle((12, 10, 19, 23), glow, '#2c3236')
        d.polygon(((3, 5), (9, 8), (9, 20), (3, 17)), '#7b878e', INK); d.polygon(((28, 5), (22, 8), (22, 20), (28, 17)), '#7b878e', INK); d.rectangle((13, 4, 18, 8), '#474f55', INK); d.rectangle((14, 27, 17, 28), lamp)
        for y in (13, 16, 19): d.line((13, y, 18, y), '#2c323680')
    art(name)(f)
collector('RadiationCollector', '#7c2f2a', '#2f3b3f'); collector('RadiationCollector1', '#5fd07a', '#8fdc5a')
