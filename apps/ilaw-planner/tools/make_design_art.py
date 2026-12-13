"""Original artwork for the PowerPoint designs (paper textures, tape, clips, leaves, torn paper), drawn in code.
Run: python3 tools/make_design_art.py  (writes web/public/designs/art/*)."""
import math, random, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops

OUT = os.path.join(os.path.dirname(__file__), '..', 'web', 'public', 'designs', 'art')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)
random.seed(7)

def noise(w, h, scale, octaves=4, seed=0):
    """Smooth value noise in 0..1 (sum of upscaled random grids)."""
    r = np.random.default_rng(seed)
    acc = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        gw, gh = max(2, int(w / scale) + 2), max(2, int(h / scale) + 2)
        g = Image.fromarray((r.random((gh, gw)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        acc += np.asarray(g, np.float32) / 255 * amp; tot += amp; amp *= 0.5; scale /= 2
    return acc / tot

def grain(w, h, strength, seed=1):
    r = np.random.default_rng(seed)
    return (r.random((h, w)).astype(np.float32) - 0.5) * strength

def fibers(img, n, color, alpha, length=(8, 30), width=1, seed=3):
    r = random.Random(seed)
    lay = Image.new('RGBA', img.size, (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    for _ in range(n):
        x, y = r.uniform(0, img.size[0]), r.uniform(0, img.size[1])
        a = r.uniform(0, math.pi); L = r.uniform(*length)
        d.line([(x, y), (x + math.cos(a) * L, y + math.sin(a) * L)], fill=color + (r.randint(alpha // 2, alpha),), width=width)
    return Image.alpha_composite(img.convert('RGBA'), lay)

def texture(base, w=1920, h=1080, blot=0.18, fine=18, seed=0, vignette=0.25, fiber=None):
    n = noise(w, h, 260, 5, seed) - 0.5
    g = grain(w, h, fine, seed + 1)
    arr = np.zeros((h, w, 3), np.float32)
    for i in range(3):
        arr[..., i] = base[i] * (1 + n * blot * 2) + g
    yy, xx = np.mgrid[0:h, 0:w]
    v = ((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2
    arr *= (1 - vignette * np.clip(v - 0.35, 0, 1))[..., None]
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    if fiber: img = fibers(img, *fiber).convert('RGB')
    return img

# ---- Kraft paper (Scrapbook) ----
kraft = texture((184, 144, 100), blot=0.07, fine=14, seed=11, vignette=0.10, fiber=(4200, (128, 92, 58), 60, (6, 26), 1, 5))
kraft = fibers(kraft, 1400, (220, 186, 140), 60, (5, 18), 1, 9).convert('RGB')
kraft.save(os.path.join(OUT, 'kraft.jpg'), quality=84)

# ---- Parchment (Vintage) ----
parch = texture((230, 210, 168), blot=0.12, fine=9, seed=21, vignette=0.32)
# coffee stains: soft rings
st = Image.new('L', parch.size, 0); d = ImageDraw.Draw(st)
for _ in range(9):
    cx, cy, r = random.uniform(0, 1920), random.uniform(0, 1080), random.uniform(60, 220)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=random.randint(40, 90), width=random.randint(3, 8))
    d.ellipse([cx - r * .9, cy - r * .9, cx + r * .9, cy + r * .9], fill=random.randint(8, 25))
st = st.filter(ImageFilter.GaussianBlur(6))
dark = Image.new('RGB', parch.size, (120, 80, 40))
parch = Image.composite(dark, parch, st.point(lambda v: int(v * 0.35)))
# creases
cr = Image.new('L', parch.size, 0); d = ImageDraw.Draw(cr)
for _ in range(5):
    x0, y0 = random.uniform(0, 1920), random.uniform(0, 1080); a = random.uniform(0, math.pi)
    d.line([(x0 - 1600 * math.cos(a), y0 - 1600 * math.sin(a)), (x0 + 1600 * math.cos(a), y0 + 1600 * math.sin(a))], fill=70, width=2)
cr = cr.filter(ImageFilter.GaussianBlur(1.5))
parch = Image.composite(Image.new('RGB', parch.size, (150, 115, 70)), parch, cr)
parch.save(os.path.join(OUT, 'parchment.jpg'), quality=84)

# ---- Dark maroon with grain (Vintage) ----
mar = texture((92, 22, 26), blot=0.16, fine=10, seed=31, vignette=0.45)
mar.save(os.path.join(OUT, 'maroon.jpg'), quality=86)

def torn_mask(w, h, edges='tb', depth=14, seed=0):
    """A white mask of a sheet with torn edges (t/b/l/r)."""
    r = random.Random(seed)
    def walk(n, d):
        v, out = 0.0, []
        for _ in range(n):
            v += r.uniform(-d * .35, d * .35); v = max(0, min(d, v)); out.append(v)
        return out
    m = Image.new('L', (w, h), 0); d = ImageDraw.Draw(m)
    top = walk(w // 4 + 2, depth) if 't' in edges else [0] * (w // 4 + 2)
    bot = walk(w // 4 + 2, depth) if 'b' in edges else [0] * (w // 4 + 2)
    lef = walk(h // 4 + 2, depth) if 'l' in edges else [0] * (h // 4 + 2)
    rig = walk(h // 4 + 2, depth) if 'r' in edges else [0] * (h // 4 + 2)
    pts = [(i * 4, top[i] + depth * .2) for i in range(w // 4 + 1)]
    pts += [(w - 1 - rig[j] - depth * .2, j * 4) for j in range(h // 4 + 1)]
    pts += [(w - i * 4, h - 1 - bot[i] - depth * .2) for i in range(w // 4 + 1)]
    pts += [(lef[j] + depth * .2, h - j * 4) for j in range(h // 4 + 1)]
    d.polygon(pts, fill=255)
    return m

def paper_piece(w, h, color, edges, seed, depth=16, pad=26, shadow=True, grainy=10, lines=None):
    W, H = w + pad * 2, h + pad * 2
    m = Image.new('L', (W, H), 0); m.paste(torn_mask(w, h, edges, depth, seed), (pad, pad))
    tex = texture(color, W, H, blot=0.05, fine=grainy * 0.45, seed=seed + 50, vignette=0.0).convert('RGBA')
    if lines: tex = lines(tex)
    # torn fiber rim: a lighter thin halo along the torn edge
    rim = m.filter(ImageFilter.MaxFilter(5))
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    if shadow:
        sh = m.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * 0.45))
        sheet.paste(Image.new('RGBA', (W, H), (40, 30, 20, 255)), (4, 7), sh)
    sheet.paste(Image.new('RGBA', (W, H), (250, 248, 240, 255)), (0, 0), rim)
    sheet.paste(tex, (0, 0), m)
    return sheet

paper_piece(1100, 600, (246, 244, 238), 'tblr', 1, 18).save(os.path.join(OUT, 'torn-white.png'))
paper_piece(1100, 600, (232, 220, 200), 'tblr', 2, 18).save(os.path.join(OUT, 'torn-beige.png'))
paper_piece(1100, 220, (170, 178, 190), 'tb', 3, 20).save(os.path.join(OUT, 'torn-grey.png'))
paper_piece(1100, 220, (232, 218, 196), 'tb', 4, 20).save(os.path.join(OUT, 'torn-strip.png'))
paper_piece(1100, 600, (232, 212, 170), 'tblr', 5, 26, grainy=16).save(os.path.join(OUT, 'torn-parchment.png'))

# ---- Masking tape ----
tw, th = 420, 120
tape = Image.new('RGBA', (tw, th), (0, 0, 0, 0))
tm = Image.new('L', (tw, th), 0); d = ImageDraw.Draw(tm)
pts = [(10 + random.uniform(-6, 6), y) for y in range(0, th + 1, 8)]
pts += [(tw - 10 + random.uniform(-6, 6), y) for y in range(th, -1, -8)]
d.polygon(pts, fill=215)
tt = texture((236, 226, 196), tw, th, blot=0.05, fine=16, seed=60, vignette=0).convert('RGBA')
tape.paste(tt, (0, 0), tm)
tape.save(os.path.join(OUT, 'tape.png'))

# ---- Binder clip ----
S = 4
cw, ch = 220 * S, 250 * S
clip = Image.new('RGBA', (cw, ch), (0, 0, 0, 0)); d = ImageDraw.Draw(clip)
cx = cw / 2
# two silver wire handles folded up: each a narrow loop from the body's top edge to a bar
for side in (-1, 1):
    bx = cx + side * 58 * S
    d.line([(bx, 128 * S), (cx + side * 40 * S, 22 * S)], fill=(168, 170, 176, 255), width=8 * S)
    d.line([(cx + side * 26 * S, 128 * S), (cx + side * 22 * S, 30 * S)], fill=(150, 152, 158, 255), width=7 * S)
d.rounded_rectangle([cx - 44 * S, 14 * S, cx + 44 * S, 30 * S], radius=8 * S, fill=(176, 178, 184, 255))
# black body: a trapezoid with a lighter top fold
d.polygon([(cx - 88 * S, 120 * S), (cx + 88 * S, 120 * S), (cx + 100 * S, 238 * S), (cx - 100 * S, 238 * S)], fill=(30, 30, 34, 255))
d.polygon([(cx - 88 * S, 120 * S), (cx + 88 * S, 120 * S), (cx + 91 * S, 140 * S), (cx - 91 * S, 140 * S)], fill=(78, 78, 86, 255))
d.line([(cx - 70 * S, 150 * S), (cx + 40 * S, 150 * S)], fill=(255, 255, 255, 40), width=3 * S)
clip = clip.resize((cw // S, ch // S), Image.LANCZOS)
sh = clip.split()[3].filter(ImageFilter.GaussianBlur(5)).point(lambda v: int(v * .4))
out = Image.new('RGBA', clip.size, (0, 0, 0, 0)); out.paste(Image.new('RGBA', clip.size, (0, 0, 0, 255)), (3, 6), sh)
Image.alpha_composite(out, clip).save(os.path.join(OUT, 'clip.png'))

# ---- Pressed leaves ----
def almond(d, x, y, ang, L, wd, fill, rib):
    pts = []
    for k in range(0, 41):
        t = k / 40
        r = math.sin(math.pi * t) ** 0.8 * wd
        pts.append((t * L, r))
    pts += [(t * L, -math.sin(math.pi * t) ** 0.8 * wd) for t in [k / 40 for k in range(40, -1, -1)]]
    ca, sa = math.cos(ang), math.sin(ang)
    d.polygon([(x + px * ca - py * sa, y + px * sa + py * ca) for px, py in pts], fill=fill)
    d.line([(x, y), (x + L * 0.92 * ca, y + L * 0.92 * sa)], fill=rib, width=max(1, int(wd * 0.09)))

def leaf_spray(color, vein, seed, n=8, W=360, H=900):
    r = random.Random(seed)
    S = 3; im = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    pts = [(W * S / 2 + math.sin(t / 14) * 26 * S, H * S - 20 * S - t * S * 9.2) for t in range(0, 92)]
    for i in range(n):
        t = 8 + int(i * (78 / n)); x, y = pts[t]
        for side in (-1, 1):
            L = r.uniform(120, 150) * S * (1 - i / n * .45); ang = math.radians(-90 + side * r.uniform(38, 58))
            shade = tuple(max(0, min(255, c + r.randint(-22, 14))) for c in color)
            almond(d, x, y, ang, L, L * 0.26, shade + (255,), tuple(min(255, c + 30) for c in shade) + (200,))
    x, y = pts[-1]
    almond(d, x, y, math.radians(-90), 120 * S, 30 * S, color + (255,), tuple(min(255, c + 30) for c in color) + (200,))
    d.line(pts, fill=vein + (255,), width=5 * S)
    im = im.resize((W, H), Image.LANCZOS)
    # soft light from the top left on the leaves
    a = np.asarray(im).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    light = 1.08 - 0.16 * ((xx / W) * 0.5 + (yy / H) * 0.5)
    a[..., :3] *= light[..., None]
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    sh = im.split()[3].filter(ImageFilter.GaussianBlur(6)).point(lambda v: int(v * .35))
    out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(Image.new('RGBA', im.size, (30, 30, 20, 255)), (5, 8), sh)
    return Image.alpha_composite(out, im)
leaf_spray((96, 128, 74), (70, 92, 50), 3).save(os.path.join(OUT, 'leaf-green.png'))
leaf_spray((206, 150, 58), (150, 100, 36), 4, n=7).save(os.path.join(OUT, 'leaf-gold.png'))

# ---- Notebook paper and grid paper ----
def lined(tex):
    d = ImageDraw.Draw(tex); W, H = tex.size
    for y in range(110, H - 20, 44): d.line([(30, y), (W - 30, y)], fill=(140, 180, 220, 150), width=2)
    d.line([(78, 30), (78, H - 30)], fill=(230, 110, 110, 170), width=3)
    for y in range(70, H - 40, 90): d.ellipse([36, y, 58, y + 22], fill=(200, 210, 222, 255))
    return tex
paper_piece(1100, 700, (252, 252, 250), 'r', 11, 16, lines=lined, grainy=4).save(os.path.join(OUT, 'notebook.png'))
def gridl(tex):
    d = ImageDraw.Draw(tex); W, H = tex.size
    for x in range(30, W, 34): d.line([(x, 0), (x, H)], fill=(150, 190, 220, 120), width=1)
    for y in range(30, H, 34): d.line([(0, y), (W, y)], fill=(150, 190, 220, 120), width=1)
    return tex
paper_piece(1100, 700, (250, 251, 252), 'tb', 12, 14, lines=gridl, grainy=4).save(os.path.join(OUT, 'grid.png'))

# ---- Paper clip ----
S = 4; im = Image.new('RGBA', (120 * S, 330 * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
def loop(x0, y0, x1, y1, r):
    d.arc([x0, y0, x0 + 2 * r, y0 + 2 * r], 180, 360, fill=(120, 128, 140, 255), width=7 * S)
    d.arc([x0, y1 - 2 * r, x0 + 2 * r, y1], 0, 180, fill=(120, 128, 140, 255), width=7 * S)
w = 7 * S
d.arc([10 * S, 10 * S, 110 * S, 110 * S], 180, 360, fill=(125, 132, 145, 255), width=w)
d.line([(10 * S, 60 * S), (10 * S, 270 * S)], fill=(125, 132, 145, 255), width=w)
d.arc([10 * S, 230 * S, 90 * S, 310 * S], 0, 180, fill=(125, 132, 145, 255), width=w)
d.line([(90 * S, 270 * S), (90 * S, 90 * S)], fill=(125, 132, 145, 255), width=w)
d.line([(110 * S, 60 * S), (110 * S, 250 * S)], fill=(125, 132, 145, 255), width=w)
d.arc([30 * S, 60 * S, 90 * S, 120 * S], 180, 360, fill=(125, 132, 145, 255), width=w)
d.line([(30 * S, 90 * S), (30 * S, 230 * S)], fill=(125, 132, 145, 255), width=w)
im = im.resize((120, 330), Image.LANCZOS)
sh = im.split()[3].filter(ImageFilter.GaussianBlur(3)).point(lambda v: int(v * .35))
out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(Image.new('RGBA', im.size, (0, 0, 0, 255)), (3, 5), sh)
Image.alpha_composite(out, im).save(os.path.join(OUT, 'paperclip.png'))

# ---- Halftone blue background (Notebook) ----
W, H = 1920, 1080
base = np.zeros((H, W, 3), np.float32)
top, bot = np.array([86, 160, 206]), np.array([148, 200, 228])
for y in range(H): base[y] = top + (bot - top) * (y / H)
img = Image.fromarray(base.astype(np.uint8)).convert('RGBA'); d = ImageDraw.Draw(img)
for y in range(0, H, 22):
    for x in range(0, W, 22):
        t = (x / W) * 0.8 + (1 - y / H) * 0.2
        r = 7 * max(0, 1 - t * 1.3)
        if r > 0.6: d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, 38))
img = Image.alpha_composite(img, Image.fromarray(np.clip(128 + grain(W, H, 30, 70)[..., None].repeat(3, 2), 0, 255).astype(np.uint8)).convert('RGBA').point(lambda v: v) if False else img)
img.convert('RGB').save(os.path.join(OUT, 'halftone.jpg'), quality=86)

# ---- Paper grain overlay (Papercraft): transparent fibres to lay over coloured shapes ----
W, H = 1200, 700
g = Image.new('RGBA', (W, H), (255, 255, 255, 0))
gn = (noise(W, H, 40, 3, 90) * 255).astype(np.uint8)
alpha = Image.fromarray((np.abs(gn.astype(np.int16) - 128) * 0.18).clip(0, 26).astype(np.uint8))
g.putalpha(alpha)
g = fibers(g, 700, (255, 255, 255), 34, (6, 22), 1, 91)
g.save(os.path.join(OUT, 'paper-grain.png'))
print('art done:', sorted(os.listdir(OUT)))

# ---- Papercraft scenery (cut paper with soft shadows and grain) ----
def paper_layers(W, H, layers, seed=5):
    """Stacked cut-paper shapes: [(polygon points, rgb)], back to front, each with a soft shadow above it."""
    S = 2
    im = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
    for pts, col in layers:
        P = [(x * S, y * S) for x, y in pts]
        m = Image.new('L', im.size, 0); ImageDraw.Draw(m).polygon(P, fill=255)
        sh = m.filter(ImageFilter.GaussianBlur(7 * S)).point(lambda v: int(v * 0.32))
        shadow = Image.new('RGBA', im.size, (20, 30, 20, 255)); shadow.putalpha(sh)
        im = Image.alpha_composite(im, ImageChops.offset(shadow, 0, -3 * S) if False else shadow)
        fill = texture(col, im.size[0], im.size[1], blot=0.04, fine=7, seed=seed, vignette=0).convert('RGBA'); fill.putalpha(m)
        im = Image.alpha_composite(im, fill)
        seed += 1
    return im.resize((W, H), Image.LANCZOS)

def wave(W, y0, amp, k, ph, H):
    pts = [(0, H)]
    for x in range(0, W + 1, 8):
        pts.append((x, y0 + amp * math.sin(x / W * math.pi * k + ph) * math.cos(x / W * math.pi * 0.7 + ph * 0.5)))
    pts.append((W, H))
    return pts

HILLS = [(185, 217, 143), (140, 192, 110), (103, 166, 92), (74, 138, 80), (46, 106, 80)]
# content pages: a strip of hills along the bottom (13.333 x 0.8 in)
W, H = 2400, 144
strip = paper_layers(W, H, [(wave(W, 30 + i * 26, 14, 3 + i, i * 1.3, H), HILLS[i + 1]) for i in range(4)], 11)
strip.save(os.path.join(OUT, 'paper-hills.png'), optimize=True)

def mountain(cx, base, w, h):
    return [(cx, base - h), (cx + w / 2, base), (cx - w / 2, base)]
def snow(cx, base, w, h):
    k = 0.28; tw = w * k / 2; th = h * k
    top = base - h
    return [(cx, top), (cx + tw, top + th), (cx + tw * 0.45, top + th * 0.75), (cx + tw * 0.05, top + th * 0.98), (cx - tw * 0.35, top + th * 0.72), (cx - tw * 0.7, top + th * 0.92), (cx - tw, top + th)]
def tree(x, base, h):
    w = h * 0.55; out = []
    for i, f in enumerate([0, 0.22, 0.44]):
        tw = w * (1 - i * 0.18); top = base - h + h * f * 0.95
        out.append([(x, top), (x + tw / 2, top + h * 0.5), (x - tw / 2, top + h * 0.5)])
    return out

# cover: mountains, hills and trees across the lower half (13.333 x 7.5 in, transparent sky)
W, H = 2400, 1350
L = []
L.append((mountain(1500, 900, 760, 480), (143, 169, 191)))
L.append((snow(1500, 900, 760, 480), (251, 251, 247)))
L.append((mountain(1960, 900, 840, 560), (111, 143, 170)))
L.append((snow(1960, 900, 840, 560), (251, 251, 247)))
L.append((mountain(1720, 930, 600, 360), (169, 192, 208)))
L.append((snow(1720, 930, 600, 360), (251, 251, 247)))
for i in range(5):
    L.append((wave(W, 820 + i * 95, 40, 2 + i * 0.6, i * 1.1, H), HILLS[i]))
for x, b, h, c in [(2150, 1000, 280, (46, 106, 80)), (2260, 1060, 220, (63, 127, 85)), (80, 1110, 240, (63, 127, 85)), (1250, 1180, 150, (74, 138, 80))]:
    L.append(([(x - 8, b), (x + 8, b), (x + 8, b - h * 0.25), (x - 8, b - h * 0.25)], (122, 82, 51)))
    for t in tree(x, b - h * 0.18, h): L.append((t, c))
scene = paper_layers(W, H, L, 21)
scene.save(os.path.join(OUT, 'paper-scene.png'), optimize=True)

# a cut-paper cloud and sun
def blob_png(shapes, W, H, name, seed):
    S = 2
    m = Image.new('L', (W * S, H * S), 0); d = ImageDraw.Draw(m)
    for (x0, y0, x1, y1) in shapes: d.ellipse([x0 * S, y0 * S, x1 * S, y1 * S], fill=255)
    return m
W, H = 420, 200
m = blob_png([(20, 70, 400, 180), (90, 20, 230, 150), (200, 40, 330, 160)], W, H, 'cloud', 1)
cl = Image.new('RGBA', m.size, (0, 0, 0, 0))
sh = m.filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * 0.25)); cl.paste(Image.new('RGBA', m.size, (40, 60, 80, 255)), (0, 8), sh)
tex = texture((252, 252, 250), m.size[0], m.size[1], blot=0.03, fine=6, seed=31, vignette=0).convert('RGBA'); cl.paste(tex, (0, 0), m)
cl.resize((W, H), Image.LANCZOS).save(os.path.join(OUT, 'paper-cloud.png'), optimize=True)
W = H = 360
S = 2
sun = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
for r, col, sd in [(170, (246, 196, 69), 41), (120, (249, 216, 111), 42)]:
    m = Image.new('L', sun.size, 0); ImageDraw.Draw(m).ellipse([W * S / 2 - r * S, H * S / 2 - r * S, W * S / 2 + r * S, H * S / 2 + r * S], fill=255)
    sh = m.filter(ImageFilter.GaussianBlur(9 * S)).point(lambda v: int(v * 0.3)); s2 = Image.new('RGBA', sun.size, (120, 80, 0, 255)); s2.putalpha(sh); sun = Image.alpha_composite(sun, s2)
    f = texture(col, sun.size[0], sun.size[1], blot=0.04, fine=6, seed=sd, vignette=0).convert('RGBA'); f.putalpha(m); sun = Image.alpha_composite(sun, f)
sun.resize((W, H), Image.LANCZOS).save(os.path.join(OUT, 'paper-sun.png'), optimize=True)
print('papercraft scenery done')

# the Papercraft cover, baked into one picture (sky, sun, cloud, mountains, hills, trees) to keep the file small
cover = Image.new('RGBA', (2400, 1350), (220, 238, 242, 255))
cover.alpha_composite(Image.open(os.path.join(OUT, 'paper-scene.png')))
cover.alpha_composite(Image.open(os.path.join(OUT, 'paper-sun.png')), (1950, 60))
cover.alpha_composite(Image.open(os.path.join(OUT, 'paper-cloud.png')), (1560, 140))
cover.alpha_composite(Image.open(os.path.join(OUT, 'paper-cloud.png')).resize((300, 143)), (180, 70))
cover.convert('RGB').save(os.path.join(OUT, 'paper-cover.jpg'), quality=86)
for n in ('paper-scene.png', 'paper-sun.png'):
    os.remove(os.path.join(OUT, n))
print('papercraft cover baked')
