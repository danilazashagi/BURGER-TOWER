"""Cycles contact sheets for the Burger Street district (no three.js): gameplay-camera overview (all at stage 3, full
vitrines and warehouse), clean-save start state, a portrait phone view, a per-business sheet (s1 / s2 / s3 / lot) and
product close-ups. Code-drawn floor decals (run pad, pickup and stock zones, upgrade pads) are shown as flat stand-ins
so the shots read like the game; they are not part of district.glb.
"""
import math
import os

import bpy
from mathutils import Matrix, Vector

from . import district_layout as L
from . import empire_geo as G
from . import plaza_kit as PK
from . import town_kit as K

TEMP = []


def _pp():
    import preview_plaza as PP
    return PP


def link(name, data, M):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.matrix_world = M
    TEMP.append(o)
    return o


def clear():
    for o in TEMP:
        bpy.data.objects.remove(o, do_unlink=True)
    TEMP.clear()


def tree(o):
    out = [o]
    for c in o.children:
        out += tree(c)
    return out


def show(o, on, recursive=True):
    for x in (tree(o) if recursive else [o]):
        x.hide_render = not on


def dup(o, parent=None):
    """Linked copy of a hierarchy (meshes share data); returns the new root."""
    c = o.copy()
    bpy.context.scene.collection.objects.link(c)
    TEMP.append(c)
    c.parent = parent
    for ch in o.children:
        dup(ch, c)
    return c


def find(root, name):
    for o in tree(root):
        if o.name == name or o.name.split('.')[0] == name:
            return o
    return None


def products(pobjs):
    return {o.name.replace('prod_', ''): o for o in pobjs if o.name.startswith('prod_')}


def fill_slots(broot, bid, prod, n):
    bpy.context.view_layer.update()
    for i in range(n):
        e = find(broot, f'{bid}_slot_{i}')
        if e is not None:
            link('_item', prod.data, e.matrix_world.copy())


def fill_stock(wh, prod, n, alt=None):
    bpy.context.view_layer.update()
    e = find(wh, 'warehouse_stock')
    cols, rows, dx, dz, dy = e['cols'], e['rows'], e['dx'], e['dz'], e['dy']
    for i in range(n):
        layer, r_ = divmod(i, cols * rows)
        r, c = divmod(r_, cols)
        x = (c - (cols - 1) / 2) * dx
        z = ((rows - 1) / 2 - r) * dz
        M = e.matrix_world @ Matrix.Translation((x, -z, layer * dy))
        link('_stock', (alt if alt is not None and (i % 3 == 2) else prod).data, M)


def decal_mat(name, rgb, alpha=0.85):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    bs = m.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (*rgb, 1)
    bs.inputs['Roughness'].default_value = 0.6
    bs.inputs['Alpha'].default_value = alpha
    return m


def decal(name, cx, cz, w, d, rgb, r=0.3, y=0.022, ring=None):
    """Stand-in for a code-drawn floor decal (rounded rect or disc)."""
    me = bpy.data.meshes.new(name)
    pts = PK.rr(w, d, r, 6)
    verts = [(cx + x, -(cz + z), y) for x, z in pts]
    me.from_pydata(verts, [], [list(range(len(verts)))])
    me.materials.append(decal_mat('_decal_' + name.split('_')[0], rgb))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    TEMP.append(o)
    return o


def code_decals():
    rx, rz = L.RUN['pos']
    decal('run', rx, rz, 2 * L.RUN['r'], 2 * L.RUN['r'], (0.12, 0.62, 0.25), r=L.RUN['r'] - 0.01)
    pk = L.R(L.WH['pickup'])
    decal('pickup', pk['cx'], pk['cz'], pk['w'], pk['d'], (0.18, 0.45, 0.9))
    for bid in ('burgerStand', 'fries'):
        s = L.R(L.BIZ[bid]['stock'])
        decal('stock', s['cx'], s['cz'], s['w'], s['d'], (0.18, 0.45, 0.9))
    for (pn, x, z, w, d) in L.pads():
        if pn == 'run':
            continue
        decal('pad_' + pn, x, z, w, d, (1.0, 1.0, 1.0), r=0.45)


_PLAYER = []


def player():
    """Scale reference only (the user's bellhop, rest pose)."""
    if _PLAYER:
        return _PLAYER[0]
    src = os.path.join(L.ROOT, 'art', 'source', 'player_meshy', 'bellhop_src.glb')
    try:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=src)
        new = [o for o in bpy.data.objects if o not in before]
        root = bpy.data.objects.new('_player', None)
        bpy.context.scene.collection.objects.link(root)
        for o in new:
            if o.type == 'MESH' and len(o.data.vertices) < 50:
                o.hide_render = True    # stray helper sphere in the source
            if o.parent is None:
                o.parent = root
        _PLAYER.append(root)
        return root
    except Exception as ex:  # noqa: BLE001
        print('[preview] player import skipped:', ex, flush=True)
        _PLAYER.append(None)
        return None


def set_state(biz, stages, machines):
    for bid, (broot, objs, lot) in biz.items():
        k = stages.get(bid, 3)
        for kk in (1, 2, 3):
            show(objs[f's{kk}'][0], kk == k)
        show(lot, k == 0)
        show(objs['vitrine'][0], k > 0)
        show(objs['machine'][0], k > 0 and machines.get(bid, True))
        if 'stock_post' in objs:
            show(objs['stock_post'][0], k > 0)


def run(a, droot, biz, pobjs):
    PP = _pp()
    S = 0.5 if a.fast else 1.0
    spp = 10 if a.fast else 32
    shots = a.shots.split(',')
    os.makedirs(a.out, exist_ok=True)
    P = products(pobjs)
    for o in pobjs:
        o.hide_render = True
    PP.water_mat(find(droot, 'district_water'))
    PP.light(sun_rot=(50, 0, 32), energy=4.0)
    wh = find(droot, 'warehouse')
    prodmap = {'burgerStand': 'burger', 'fries': 'fries', 'lemonade': 'lemonade', 'donut': 'donut'}
    cam = bpy.context.scene

    def frame_cam(target, width, res, pitch=50.0, lens=35.0):
        dist = (width / 2) / math.tan(math.atan(18.0 / lens))
        c = PP.camera(target, pitch=pitch, dist=dist, lens=lens)
        c.data.sensor_fit = 'HORIZONTAL'
        return c

    if 'overview' in shots or 'phone' in shots:
        set_state(biz, {}, {})
        for bid in biz:
            fill_slots(biz[bid][0], bid, P[prodmap[bid]], 12)
        fill_stock(wh, P['burger'], 64, alt=P['fries'])
        code_decals()
        pl = player()
        if pl is not None:
            px, pz = -3.4, -7.2          # game coords, on the spine walkway between warehouse and Bun Bros
            pl.location = (px, -pz, 0)
            pl.rotation_euler = (0, 0, 0)  # glTF +z (front) -> faces the camera
            for k in range(5):   # boxes stacked in front of him (cover idea)
                link('_carry', P['burger'].data, Matrix.Translation((px, -(pz + 0.38), 0.9 + k * 0.3)))
        if 'overview' in shots:
            frame_cam((0, 0, -4.0), 34, None)
            PP.render(os.path.join(a.out, 'district_overview.png'), (int(1600 * S), int(900 * S)), spp)
        if 'phone' in shots:
            c = frame_cam((-4.0, 0, -11.0), 14.5, None)
            PP.render(os.path.join(a.out, 'district_phone.png'), (int(720 * S), int(1560 * S)), spp)
            frame_cam((5.0, 0, 1.0), 14.5, None)
            PP.render(os.path.join(a.out, 'district_phone_south.png'), (int(720 * S), int(1560 * S)), spp)
        if pl is not None:
            show(pl, False)
        clear()
    if 'start' in shots:
        set_state(biz, {'burgerStand': 1, 'fries': 0, 'lemonade': 0, 'donut': 0}, {'burgerStand': False})
        fill_slots(biz['burgerStand'][0], 'burgerStand', P['burger'], 5)
        fill_stock(wh, P['burger'], 12)
        code_decals()
        frame_cam((0, 0, -4.0), 34, None)
        PP.render(os.path.join(a.out, 'district_start.png'), (int(1600 * S), int(900 * S)), spp)
        clear()
    if 'sheet' in shots:
        sheet(a, S, spp, droot, biz, P, prodmap, frame_cam)
    if 'products' in shots:
        prod_sheet(a, S, spp, P, frame_cam)


def sheet(a, S, spp, droot, biz, P, prodmap, frame_cam):
    PP = _pp()
    from PIL import Image, ImageDraw, ImageFont
    show(droot, False)
    X0, sp = 400.0, 9.5
    tiles = []
    for r, bid in enumerate(L.IDS):
        broot, objs, lot = biz[bid]
        B = L.BIZ[bid]
        zrow = r * 40.0
        g = G.Part('_sheet_floor')
        K.tiled(g, X0 - 22, zrow - 8, X0 + 22, zrow + 8, -0.002, 'pave', '#ffdcb8', var=0.03)
        TEMP.append(g.finish(ao_height=0.1, ao_min=1.0))
        for c, k in enumerate((1, 2, 3, 0)):
            x = X0 + (c - 1.5) * sp
            cp = dup(broot)
            cp.location = (x, -zrow, 0)
            for kk in (1, 2, 3):
                show(find(cp, f'{bid}_s{kk}'), kk == k)
            show(find(cp, f'{bid}_lot'), k == 0)
            show(find(cp, f'{bid}_vitrine'), k > 0)
            show(find(cp, f'{bid}_machine'), k > 0 and (B['kind'] == 'mini' or k >= 2))
            sp_ = find(cp, f'{bid}_stock_post')
            if sp_ is not None:
                show(sp_, False)
            if k:
                fill_slots(cp, bid, P[prodmap[bid]], (5, 8, 12)[k - 1] if B['kind'] == 'big' else (4, 6, 12)[k - 1])
        frame_cam((X0, 1.6, zrow + 0.5), 40.0, None)
        tp = os.path.join(a.out, f'_row_{bid}.png')
        PP.render(tp, (int(2000 * S), int(640 * S)), spp)
        tiles.append((bid, tp))
    W, H = int(2000 * S), int(640 * S)
    img = Image.new('RGB', (W, H * len(tiles)), (205, 225, 240))
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(30 * S))
    except OSError:
        font = ImageFont.load_default()
    d = ImageDraw.Draw(img)
    for r, (bid, tp) in enumerate(tiles):
        img.paste(Image.open(tp).convert('RGB'), (0, r * H))
        os.remove(tp)
        d.text((int(14 * S), r * H + int(10 * S)), bid, fill=(30, 36, 48), font=font)
        for c, lab in enumerate(('S1', 'S2', 'S3', 'LOT')):
            d.text((int((c + 0.5) * W / 4), r * H + int(10 * S)), lab, fill=(30, 36, 48), font=font)
    img.save(os.path.join(a.out, 'district_business_sheet.png'))
    clear()
    show(droot, True)


def prod_sheet(a, S, spp, P, frame_cam):
    PP = _pp()
    from PIL import Image
    X0, Z0 = -400.0, 0.0
    g = G.Part('_prod_floor')
    PK.rr_slab(g, X0, Z0, 4.2, 2.6, 0.3, -0.05, 0.05, '#fff3df', seg=4, cell='satin')
    TEMP.append(g.finish(ao_height=0.1, ao_min=1.0))
    order = ('burger', 'fries', 'lemonade', 'donut')
    for i, k in enumerate(order):
        x = X0 + (i - 1.5) * 0.8
        link('_p', P[k].data, Matrix.Translation((x, -(Z0 + 0.35), 0)))
        link('_p', P[k].data, Matrix.Translation((x, -(Z0 - 0.45), 0)) @ Matrix.Rotation(math.radians(35), 4, 'Z'))
    outs = []
    for name, pitch in (('low', 22.0), ('game', 50.0)):
        frame_cam((X0, 0.18, Z0), 3.5, None, pitch=pitch, lens=50.0)
        tp = os.path.join(a.out, f'_prod_{name}.png')
        PP.render(tp, (int(1600 * S), int(800 * S)), spp)
        outs.append(tp)
    ims = [Image.open(p).convert('RGB') for p in outs]
    out = Image.new('RGB', (ims[0].width, sum(i.height for i in ims)))
    y = 0
    for im, p in zip(ims, outs):
        out.paste(im, (0, y))
        y += im.height
        os.remove(p)
    out.save(os.path.join(a.out, 'products_closeup.png'))
    clear()
