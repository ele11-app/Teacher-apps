"""Draws the discovery cards that stand in for the scientists' portraits on the History page.
Usage: python3 history-cards.py <out-dir>"""
import os, sys, math

W, H = 224, 252
GOLD, CREAM, CYAN, MUTED = '#e6c37f', '#fff0c7', '#8fd3e8', '#3a5376'

def card(name, caption, body):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
  <title>{caption}</title>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#26405f"/>
      <stop offset="1" stop-color="#121f35"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.38" r="0.6">
      <stop offset="0" stop-color="#8fd3e8" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#8fd3e8" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="{W}" height="{H}" fill="url(#bg)"/>
  <rect width="{W}" height="{H}" fill="url(#glow)"/>
  <g font-family="Georgia, 'Times New Roman', serif" text-anchor="middle">
{body}
  </g>
  <rect x="0" y="{H - 46}" width="{W}" height="46" fill="#0b1526" opacity="0.55"/>
  <text x="{W / 2}" y="{H - 17}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="17" font-weight="700" fill="{GOLD}">{caption}</text>
</svg>
'''

def tile(x, y, w, h, sym, num='', fill='#1d3253', stroke=CYAN, color=CREAM, size=22):
    t = f'    <rect x="{x}" y="{y}" width="{w}" height="{h}" rx="7" fill="{fill}" stroke="{stroke}" stroke-width="2.5"/>\n'
    if num:
        t += f'    <text x="{x + w / 2}" y="{y + 17}" font-size="12" fill="{stroke}">{num}</text>\n'
        t += f'    <text x="{x + w / 2}" y="{y + h - 13}" font-size="{size}" font-weight="700" fill="{color}">{sym}</text>\n'
    else:
        t += f'    <text x="{x + w / 2}" y="{y + h / 2 + size * 0.36}" font-size="{size}" font-weight="700" fill="{color}">{sym}</text>\n'
    return t

cards = {}

# Lavoisier: a scroll listing his four groups of substances.
b = '    <rect x="40" y="26" width="144" height="160" rx="6" fill="#f3e6c4"/>\n'
b += '    <rect x="30" y="18" width="164" height="18" rx="9" fill="#d9c08a"/>\n    <rect x="30" y="178" width="164" height="18" rx="9" fill="#d9c08a"/>\n'
b += f'    <text x="112" y="74" font-size="40" font-weight="700" fill="#5a3b12">33</text>\n'
for i, g in enumerate(['gases', 'nonmetals', 'metals', 'earths']):
    y = 100 + i * 20
    b += f'    <circle cx="62" cy="{y - 5}" r="4" fill="#9b6a2a"/><text x="66" y="{y}" font-size="15" fill="#5a3b12" text-anchor="start" dx="8">{g}</text>\n'
cards['history-antoine-lavoisier'] = card('Lavoisier', 'List of elements', b)

# Döbereiner: a triad whose middle mass is the average of the other two.
b = ''
for i, (s, m) in enumerate([('Li', '7'), ('Na', '23'), ('K', '39')]):
    hi = i == 1
    b += tile(22 + i * 64, 54, 52, 64, s, m, fill='#3b3112' if hi else '#1d3253', stroke=GOLD if hi else CYAN)
b += f'    <path d="M48 132 V146 H176 V132" fill="none" stroke="{CREAM}" stroke-width="2.5"/>\n'
b += f'    <text x="112" y="172" font-size="16" fill="{CREAM}">(7 + 39) ÷ 2 = 23</text>\n'
cards['history-johann-dobereiner'] = card('Döbereiner', 'Triads', b)

# Chancourtois: elements on a spiral around a cylinder; similar ones line up.
b = f'    <rect x="62" y="34" width="100" height="148" fill="#1d3253" stroke="{MUTED}" stroke-width="2"/>\n'
b += f'    <ellipse cx="112" cy="182" rx="50" ry="13" fill="#1d3253" stroke="{MUTED}" stroke-width="2"/>\n'
b += f'    <ellipse cx="112" cy="34" rx="50" ry="13" fill="#2b4a72" stroke="{CYAN}" stroke-width="2"/>\n'
pts = []
for k in range(0, 361):
    t = k / 360 * 3 * 2 * math.pi
    pts.append((112 + 50 * math.sin(t), 44 + k / 360 * 132 + 9 * math.cos(t)))
front = []
seg = []
for i, (x, y) in enumerate(pts):
    t = i / 360 * 3 * 2 * math.pi
    if math.cos(t) >= 0:
        seg.append((x, y))
    elif seg:
        front.append(seg); seg = []
if seg: front.append(seg)
for s in front:
    b += '    <polyline fill="none" stroke="' + GOLD + '" stroke-width="3" points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y in s) + '"/>\n'
b += f'    <line x1="112" y1="52" x2="112" y2="178" stroke="{CREAM}" stroke-width="2" stroke-dasharray="4 5"/>\n'
for j in range(3):
    y = 44 + (j * 120 / 360) * 132 + 9 + j * 0
    y = 44 + (j * 360 / 3) / 360 * 132 + 9
    b += f'    <circle cx="112" cy="{y:.1f}" r="7" fill="{CREAM}" stroke="#121f35" stroke-width="2"/>\n'
cards['history-chancourtois'] = card('Chancourtois', 'Telluric screw', b)

# Newlands: like a musical octave, every eighth element is similar.
b = ''
for i in range(8):
    hi = i in (0, 7)
    b += f'    <rect x="{18 + i * 24}" y="78" width="22" height="96" rx="4" fill="{"#f1d48f" if hi else "#e9eef5"}" stroke="#121f35" stroke-width="1.5"/>\n'
for i in (0, 1, 3, 4, 5):
    b += f'    <rect x="{33 + i * 24}" y="78" width="14" height="58" rx="2" fill="#0f1a2c"/>\n'
b += f'    <path d="M29 70 Q112 10 195 70" fill="none" stroke="{GOLD}" stroke-width="3"/>\n'
b += f'    <text x="112" y="46" font-size="20" font-weight="700" fill="{CREAM}">8th</text>\n'
b += f'    <text x="29" y="196" font-size="15" font-weight="700" fill="{CREAM}">Li</text><text x="195" y="196" font-size="15" font-weight="700" fill="{CREAM}">Na</text>\n'
cards['history-john-newlands'] = card('Newlands', 'Law of Octaves', b)

# Meyer: atomic volume rises and falls again and again with atomic weight.
b = f'    <path d="M30 26 V178 H200" fill="none" stroke="{CREAM}" stroke-width="2.5"/>\n'
curve = [(34, 150), (42, 92), (52, 160), (66, 150), (78, 72), (92, 158), (108, 150), (122, 46), (138, 160), (154, 148), (168, 40), (184, 154), (196, 140)]
d = f'M{curve[0][0]} {curve[0][1]}' + ''.join(f' L{x} {y}' for x, y in curve[1:])
b += f'    <path d="{d}" fill="none" stroke="{GOLD}" stroke-width="3.5" stroke-linejoin="round"/>\n'
for x, y in [(42, 92), (78, 72), (122, 46), (168, 40)]:
    b += f'    <circle cx="{x}" cy="{y}" r="5.5" fill="{CYAN}"/>\n'
b += f'    <text x="22" y="104" font-size="12" fill="{CYAN}" transform="rotate(-90 22 104)">volume</text>\n'
b += f'    <text x="115" y="196" font-size="12" fill="{CYAN}">atomic weight</text>\n'
cards['history-julius-lothar-meyer'] = card('Meyer', 'Atomic volume', b)

# Mendeleev: a table with gaps left for elements not yet found.
b = ''
syms = [['B', 'C', 'N', 'O'], ['Al', 'Si', 'P', 'S'], ['?', '?', 'As', 'Se'], ['In', 'Sn', 'Sb', 'Te']]
for r, row in enumerate(syms):
    for c, s in enumerate(row):
        gap = s == '?'
        b += tile(22 + c * 46, 22 + r * 42, 42, 38, s, fill='#3b3112' if gap else '#1d3253', stroke=GOLD if gap else MUTED, color=GOLD if gap else '#c9d6e8', size=18)
cards['history-dmitri-mendeleev'] = card('Mendeleev', 'Predicted gaps', b)

# Ramsay: a new family, the noble gases.
b = ''
for i, (s, col) in enumerate([('He', '#f6c28b'), ('Ne', '#ff7a6b'), ('Ar', '#c59bff'), ('Kr', '#9fe3ff'), ('Xe', '#7fb7ff')]):
    y = 14 + i * 36
    b += f'    <rect x="70" y="{y}" width="84" height="32" rx="7" fill="#101b2e" stroke="{col}" stroke-width="2.5"/>\n'
    b += f'    <text x="112" y="{y + 23}" font-size="19" font-weight="700" fill="{col}">{s}</text>\n'
cards['history-william-ramsay'] = card('Ramsay', 'Noble gases', b)

# Moseley: X-ray lines give each element its atomic number.
b = f'    <rect x="24" y="30" width="176" height="64" rx="6" fill="#0b1526" stroke="{MUTED}" stroke-width="2"/>\n'
for x, col in [(48, '#7fb7ff'), (74, '#7fb7ff'), (104, '#9fe3ff'), (132, '#c59bff'), (152, '#c59bff'), (178, '#f6c28b')]:
    b += f'    <line x1="{x}" y1="36" x2="{x}" y2="88" stroke="{col}" stroke-width="4"/>\n'
b += f'    <text x="112" y="172" font-size="64" font-weight="700" fill="{CREAM}">Z</text>\n'
b += f'    <text x="112" y="196" font-size="14" fill="{CYAN}">1, 2, 3 … 118</text>\n'
cards['history-henry-moseley'] = card('Moseley', 'Atomic number', b)

# Seaborg: the actinides placed below the lanthanides.
b = ''
cell = 10.5
def cells(x0, y0, cols, color):
    return ''.join(f'    <rect x="{x0 + c * cell:.1f}" y="{y0}" width="{cell - 1.5:.1f}" height="{cell - 1.5:.1f}" rx="1.5" fill="{color}"/>\n' for c in cols)
top = 24
b += cells(18, top, [0, 17], '#3a5376')
b += cells(18, top + cell, [0, 1] + list(range(12, 18)), '#3a5376')
b += cells(18, top + 2 * cell, [0, 1] + list(range(12, 18)), '#3a5376')
for r in range(3, 7):
    b += cells(18, top + r * cell, list(range(18)), '#3a5376')
b += cells(18 + 2 * cell, top + 8 * cell + 4, list(range(15)), '#6f86a8')
b += cells(18 + 2 * cell, top + 9 * cell + 6, list(range(15)), GOLD)
b += f'    <text x="112" y="{top + 10 * cell + 30}" font-size="14" fill="{CREAM}">Ac → Lr</text>\n'
cards['history-glenn-seaborg'] = card('Seaborg', 'Actinide series', b)

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for name, svg in cards.items():
    open(os.path.join(out, name + '.svg'), 'w', encoding='utf-8').write(svg)
print(len(cards), 'cards')
