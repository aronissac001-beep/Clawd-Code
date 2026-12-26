"""App icon: a shut airlock with its red refusal light on. Run: python3 tools/draw-icon.py"""
from PIL import Image, ImageDraw
import os
D = os.path.join(os.path.dirname(__file__), '..', 'client', 'public')
def draw(margin):
    im = Image.new('RGB', (32, 32), '#161d1c'); d = ImageDraw.Draw(im); m = margin
    d.rectangle((m, m, 31 - m, 31 - m), '#46544f'); d.rectangle((m + 2, m + 2, 29 - m, 31 - m), '#8f9a92'); d.rectangle((m + 3, m + 3, 15, 31 - m), '#b9c0b4'); d.rectangle((16, m + 3, 28 - m, 31 - m), '#a7afa4')
    d.line((15, m + 3, 15, 31 - m), '#2b3533'); d.line((16, m + 3, 16, 31 - m), '#5f6b66')
    d.rectangle((m + 6, 11, 12, 16), '#26302e'); d.rectangle((19, 11, 25 - m, 16), '#26302e'); d.rectangle((m + 5, 21, 26 - m, 23), '#e4502f'); d.rectangle((14, 20, 17, 24), '#ece9dd')
    return im
draw(0).resize((512, 512), 0).save(os.path.join(D, 'icon-512.png')); draw(0).resize((192, 192), 0).save(os.path.join(D, 'icon-192.png')); draw(4).resize((512, 512), 0).save(os.path.join(D, 'icon-mask.png'))
