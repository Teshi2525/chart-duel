"""Turns the finished PNG files into the WebP pictures the site uses.
Run the picture's own file first, then this one. Missing PNG files are skipped."""
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.dirname(HERE)
os.chdir(HERE)
BACKS = {"space": "space-back", "samurai": "samurai-back", "wallstreet": "wall-back", "anime": "anime-back", "pirate": "sea-back", "ink": "koi-still"}
PARTS = {"space-astronaut": ("astronaut-final", 1100), "samurai-figure": ("samurai-final", 950), "samurai-victor": ("samurai-win-final", 1300), "wallstreet-yacht": ("yacht-final", 1600),
         "anime-friends": ("girls-final", 1250), "pirate-ship": ("ship-final", 1300), "pirate-waves": ("sea-front", 2000), "wallstreet-bill": ("bill-final", 150)}
# left, top and width out of 100, and degrees of turn: keep these the same as SCENES in js/scenes.js
PLACES = {"ink": [], "space": [("space-astronaut", 40, 15, 45, 8)], "samurai": [("samurai-figure", 37.5, 7.5, 50, 0)], "wallstreet": [("wallstreet-yacht", 27.5, 35, 70, 0)],
          "anime": [("anime-friends", 40, 21.8, 50, 0)], "pirate": [("pirate-ship", 42, 7, 51, 0), ("pirate-waves", -3, 74, 106, 0)]}
for name, src in BACKS.items():
    if os.path.exists(src + ".png"): Image.open(src + ".png").convert("RGB").resize((2000, 1250), Image.LANCZOS).save(f"{OUT}/{name}.webp", quality=80, method=6)
for name, (src, width) in PARTS.items():
    if not os.path.exists(src + ".png"): continue
    im = Image.open(src + ".png")
    if name != "pirate-waves": im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 6 else 0).getbbox())
    im.resize((width, round(width * im.height / im.width)), Image.LANCZOS).save(f"{OUT}/{name}.webp", quality=84, method=6)
for theme, parts in PLACES.items():
    picture = Image.open(f"{OUT}/{theme}.webp").convert("RGBA").resize((2000, 1250))
    for name, left, top, width, turn in parts:
        part = Image.open(f"{OUT}/{name}.webp").convert("RGBA"); w = int(width * 20); h = int(w * part.height / part.width); x, y = int(left * 20), int(top * 12.5)
        part = part.resize((w, h), Image.LANCZOS)
        if turn: part = part.rotate(-turn, expand=True, resample=Image.BICUBIC); x -= (part.width - w) // 2; y -= (part.height - h) // 2
        layer = Image.new("RGBA", picture.size, (0, 0, 0, 0)); layer.paste(part, (x, y)); picture.alpha_composite(layer)
    picture.convert("RGB").resize((640, 400), Image.LANCZOS).save(f"{OUT}/thumb-{theme}.webp", quality=82, method=6)
