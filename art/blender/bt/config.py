"""Reads layer heights from the game config so the models follow the single source of truth.

v0.1 kinds: literal table `V01` in src/config/ingredients.ts (live values).
v0.2 kinds: INGREDIENTS_V2 in src/config/content.ts (`height`, bun skins also `topHeight`).
Decorations: MELT_HEIGHT / SAUCE_HEIGHT in ingredients.ts, BBQ = content.ts `bbq.height`.
Where both files list a v0.1 kind, they must agree (mismatches are reported, ingredients.ts wins).
"""
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
CFG = os.path.join(ROOT, 'src', 'config')

# runtime variant -> (source, key, field)
VARIANT_SOURCE = {
    'bunBottom': ('v01', 'bunBottom', 'height'), 'bunTop': ('v01', 'bunTop', 'height'),
    'pattyRaw': ('v01', 'patty', 'height'), 'pattyCooked': ('v01', 'patty', 'height'),
    'pattyBurnt': ('v01', 'patty', 'height'), 'spoiled': ('v01', 'patty', 'height'),
    'cheese': ('v01', 'cheese', 'height'), 'lettuce': ('v01', 'lettuce', 'height'),
    'tomato': ('v01', 'tomato', 'height'), 'bacon': ('v01', 'bacon', 'height'),
    'pickle': ('v01', 'pickle', 'height'),
    'melt': ('const', 'MELT_HEIGHT', None), 'sauce': ('const', 'SAUCE_HEIGHT', None),
    'onion': ('v02', 'onion', 'height'),
    'chickenRaw': ('v02', 'chicken', 'height'), 'chickenCooked': ('v02', 'chicken', 'height'),
    'chickenBurnt': ('v02', 'chicken', 'height'),
    'egg': ('v02', 'egg', 'height'), 'swiss': ('v02', 'swiss', 'height'), 'jalapeno': ('v02', 'jalapeno', 'height'),
    'briocheBottom': ('v02', 'brioche', 'height'), 'briocheTop': ('v02', 'brioche', 'topHeight'),
    'wagyuRaw': ('v02', 'wagyu', 'height'), 'wagyuCooked': ('v02', 'wagyu', 'height'),
    'wagyuBurnt': ('v02', 'wagyu', 'height'),
    'mushroom': ('v02', 'mushroom', 'height'), 'bbq': ('v02', 'bbq', 'height'),
    'clubBun': ('v02', 'clubBun', 'height'),
    'plantRaw': ('v02', 'plant', 'height'), 'plantCooked': ('v02', 'plant', 'height'),
    'plantBurnt': ('v02', 'plant', 'height'),
    'charcoalBottom': ('v02', 'charcoalBun', 'height'), 'charcoalTop': ('v02', 'charcoalBun', 'topHeight'),
}
# v0.1 kinds that content.ts mirrors: (content id, field)
V01_IN_CONTENT = {'bunBottom': ('bun', 'height'), 'bunTop': ('bun', 'topHeight'), 'patty': ('patty', 'height'),
                  'cheese': ('cheese', 'height'), 'lettuce': ('lettuce', 'height'), 'tomato': ('tomato', 'height'),
                  'bacon': ('bacon', 'height'), 'pickle': ('pickle', 'height')}


def _read(name):
    with open(os.path.join(CFG, name), encoding='utf-8') as fh:
        return fh.read()


def _num(field, line):
    m = re.search(r'\b' + field + r':\s*([0-9.]+)', line)
    return float(m.group(1)) if m else None


def load():
    """Returns ({variant: height}, [mismatch messages]). Raises if any variant can't be resolved."""
    ing = _read('ingredients.ts')
    content = _read('content.ts')
    v01 = {}
    for m in re.finditer(r'^\s*(\w+):\s*\{\s*kind:\s*\'(\w+)\'.*$', ing, re.M):
        h = _num('height', m.group(0))
        if h is not None:
            v01[m.group(2)] = h
    v02 = {}
    block = content[content.index('INGREDIENTS_V2'):]
    block = block[:block.index('];')]
    for m in re.finditer(r'^\s*\{\s*id:\s*\'(\w+)\'.*$', block, re.M):
        line = m.group(0)
        v02[m.group(1)] = {k: _num(k, line) for k in ('height', 'topHeight')}
    consts = {k: float(v) for k, v in re.findall(r'export const (\w+_HEIGHT)\s*=\s*([0-9.]+)', ing)}
    out, issues = {}, []
    for var, (src, key, field) in VARIANT_SOURCE.items():
        if src == 'v01':
            h = v01.get(key)
        elif src == 'const':
            h = consts.get(key)
        else:
            h = (v02.get(key) or {}).get(field)
        if h is None:
            raise RuntimeError(f'config: no height for variant {var} ({src} {key}.{field})')
        out[var] = h
    for kind, (cid, field) in V01_IN_CONTENT.items():
        a, b = v01.get(kind), (v02.get(cid) or {}).get(field)
        if a is not None and b is not None and abs(a - b) > 1e-9:
            issues.append(f'{kind}: ingredients.ts {a} != content.ts {cid}.{field} {b}')
    if abs(consts.get('SAUCE_HEIGHT', 0) - ((v02.get('ketchup') or {}).get('height') or 0)) > 1e-9:
        issues.append(f"sauce: SAUCE_HEIGHT {consts.get('SAUCE_HEIGHT')} != content.ts ketchup.height")
    return out, issues


HEIGHTS, ISSUES = load()
