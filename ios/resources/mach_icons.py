#!/usr/bin/env python3
"""Erzeugt resources/icon.png (1024, ohne Transparenz) und splash.png/splash-dark.png (2732) aus dem vorhandenen Logo
(app/zeichen.svg, Gold-Verlauf) auf Navy – gleiche Anordnung wie icon-512.png der PWA.
Danach: npx @capacitor/assets generate --ios  (erzeugt alle Größen im Xcode-Projekt)."""
import subprocess, sys, os, tempfile
import numpy as np
from PIL import Image
HIER = os.path.dirname(os.path.abspath(__file__))
SVG = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'zeichen.svg')

def hintergrund(n, mitte=(0.5, 0.39), innen=(30, 59, 94), aussen=(10, 26, 47), r=0.59):
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    d = np.clip(np.hypot(x - mitte[0], y - mitte[1]) / r, 0, 1)[..., None]
    a = np.array(innen, np.float32) * (1 - d) + np.array(aussen, np.float32) * d
    return Image.fromarray(a.round().astype(np.uint8), 'RGB')

def logo(breite):
    """Logo so rendern, dass die sichtbare Fläche `breite` px breit ist; zugeschnitten auf die Bounding-Box."""
    with tempfile.TemporaryDirectory() as t:
        p = os.path.join(t, 'z.png')
        subprocess.run(['rsvg-convert', '-w', '2000', '-h', '2000', SVG, '-o', p], check=True)
        im = Image.open(p).convert('RGBA'); im = im.crop(im.getbbox())
    f = breite / im.width
    return im.resize((round(im.width * f), round(im.height * f)), Image.LANCZOS)

def bild(n, anteil, ziel):
    bg = hintergrund(n).convert('RGBA'); z = logo(round(n * anteil))
    bg.alpha_composite(z, ((n - z.width) // 2, (n - z.height) // 2))
    bg.convert('RGB').save(ziel)
    print(ziel, bg.size)

bild(1024, 0.768, os.path.join(HIER, 'icon.png'))            # wie icon-512.png (Logo 76,8 % breit)
bild(2732, 0.26, os.path.join(HIER, 'splash.png'))           # Startbild: Logo klein in der Mitte
bild(2732, 0.26, os.path.join(HIER, 'splash-dark.png'))
