"""UV unwrapping, Cycles baking (high -> low), atlas assembly and image IO."""
import math
import os

import bpy
import numpy as np

from . import nodes


def setup_cycles(samples=16):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'


def select_only(objs, active):
    for o in bpy.context.scene.objects:
        if o is not None:
            o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def unwrap(o, angle=62.0, margin=0.008, down_weight=0.3, inset=0.0):
    """Smart-project, shrink islands that face down (rarely seen), then pack.
    `inset` (fraction of the tile) leaves a gutter so atlas mips don't bleed between tiles."""
    select_only([o], o)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    if down_weight != 1.0:
        _weight_islands(o, down_weight)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    if inset > 0:
        k = 1 - 2 * inset
        for d in o.data.uv_layers.active.data:
            u, v = d.uv
            d.uv = (0.5 + (u - 0.5) * k, 0.5 + (v - 0.5) * k)


def _weight_islands(o, down_weight):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    uvl = bm.loops.layers.uv.active
    bm.faces.ensure_lookup_table()
    parent = list(range(len(bm.faces)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        f1, f2 = e.link_faces
        ok = True
        for v in e.verts:
            u1 = next(l[uvl].uv for l in f1.loops if l.vert == v)
            u2 = next(l[uvl].uv for l in f2.loops if l.vert == v)
            if (u1 - u2).length > 1e-5:
                ok = False
        if ok:
            parent[find(f1.index)] = find(f2.index)
    groups = {}
    for f in bm.faces:
        groups.setdefault(find(f.index), []).append(f)
    for faces in groups.values():
        area = sum(f.calc_area() for f in faces) or 1.0
        nz = sum(f.normal.z * f.calc_area() for f in faces) / area
        if nz > -0.55:
            continue
        loops = [l for f in faces for l in f.loops]
        cx = sum(l[uvl].uv.x for l in loops) / len(loops)
        cy = sum(l[uvl].uv.y for l in loops) / len(loops)
        for l in loops:
            uv = l[uvl].uv
            l[uvl].uv = (cx + (uv.x - cx) * down_weight, cy + (uv.y - cy) * down_weight)
    bm.to_mesh(o.data)
    bm.free()


def new_image(name, size, data=True):
    img = bpy.data.images.get(name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color' if data else 'Linear Rec.709'
    return img


def _bake_target(low):
    mat = bpy.data.materials.get('_bake_target') or bpy.data.materials.new('_bake_target')
    nt = mat.node_tree
    node = nt.nodes.get('target') or nt.nodes.new('ShaderNodeTexImage')
    node.name = 'target'
    low.data.materials.clear()
    low.data.materials.append(mat)
    return mat, node


def _ray_visible(o, on):
    for k in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_shadow', 'visible_transmission',
              'visible_volume_scatter'):
        setattr(o, k, on)


PASS_TYPE = {'hit': 'EMIT', 'color': 'EMIT', 'rough': 'EMIT', 'normal': 'NORMAL', 'ao': 'AO'}


def bake_maps(low, highs, size, extrusion=0.03, max_dist=0.12, ao_samples=48, passes=('color', 'rough', 'normal', 'ao')):
    """Bakes the requested passes from highs to low. Returns {pass: float array HxWx4} and a coverage mask."""
    sc = bpy.context.scene
    keep = set(highs) | {low}
    hidden = []
    for o in sc.objects:
        if o not in keep and not o.hide_render:
            o.hide_render = True
            hidden.append(o)
    mat, node = _bake_target(low)
    out = {}
    mask = None
    for p in ('hit',) + tuple(passes):
        nodes.set_all(p if p in ('color', 'rough', 'hit') else 'normal')
        img = new_image(f'_bake_{p}', size, data=True)
        node.image = img
        mat.node_tree.nodes.active = node
        sc.cycles.samples = ao_samples if p == 'ao' else 1
        select_only(list(highs) + [low], low)
        _ray_visible(low, p != 'ao')  # the cage mesh must not occlude AO rays
        bpy.ops.object.bake(type=PASS_TYPE[p], use_selected_to_active=True, cage_extrusion=extrusion,
                            max_ray_distance=max_dist, margin=0, use_clear=True, normal_space='TANGENT',
                            target='IMAGE_TEXTURES')
        _ray_visible(low, True)
        a = np.empty(size * size * 4, dtype=np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(size, size, 4)
        if p == 'hit':  # texels whose cage ray hit the high mesh; misses get filled later
            mask = (a[:, :, 3] > 0.5) & (a[:, :, 0] > 0.5)
        else:
            out[p] = a[:, :, :3].copy()
        bpy.data.images.remove(img)
    for o in hidden:
        o.hide_render = False
    nodes.set_all('preview')
    low.data.materials.clear()
    return out, mask


# ----------------------------------------------------------------- image ops
def downsample(a, k=2):
    h, w = a.shape[:2]
    return a.reshape(h // k, k, w // k, k, *a.shape[2:]).mean(axis=(1, 3))


def push_pull(img, mask):
    """Fills pixels outside mask with smoothly extended neighbours (mip push-pull)."""
    if mask.all():
        return img
    h, w = mask.shape
    if h > 1 and w > 1 and (h % 2 or w % 2):  # pad odd sizes with empty texels, fill, crop
        ph, pw = h % 2, w % 2
        img2 = np.pad(img, ((0, ph), (0, pw), (0, 0)), mode='edge')
        mask2 = np.pad(mask, ((0, ph), (0, pw)), mode='constant', constant_values=False)
        return push_pull(img2, mask2)[:h, :w]
    if h <= 1 or w <= 1:
        fill = img[mask].mean(axis=0) if mask.any() else img.reshape(-1, img.shape[-1]).mean(axis=0)
        out = img.copy()
        out[~mask] = fill
        return out
    wgt = mask.astype(np.float32)[..., None]
    s = (img * wgt).reshape(h // 2, 2, w // 2, 2, -1).sum(axis=(1, 3))
    c = wgt.reshape(h // 2, 2, w // 2, 2, 1).sum(axis=(1, 3))
    cm = c[..., 0] > 0
    coarse = np.where(c > 0, s / np.maximum(c, 1e-6), 0)
    coarse = push_pull(coarse, cm)
    up = coarse.repeat(2, axis=0).repeat(2, axis=1)
    out = img.copy()
    out[~mask] = up[~mask]
    return out


def lin2srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(a, 1 / 2.4) - 0.055)


def save_image(arr, path, colorspace='sRGB', fmt='PNG', quality=92):
    """arr: HxWx3 encoded values [0,1], bottom row first (Blender pixel order)."""
    h, w = arr.shape[:2]
    name = os.path.basename(path)
    img = bpy.data.images.get(name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = colorspace
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(arr, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = fmt
    sc = bpy.context.scene
    sc.render.image_settings.quality = quality
    img.save(filepath=path, quality=quality)
    img.source = 'FILE'
    img.reload()
    return img


# ----------------------------------------------------------------- atlas
class Atlas:
    """Fixed-size square sheet split into an equal grid (grid = ceil(sqrt(n))); each low mesh bakes
    into its own tile. Adding variants shrinks the tiles instead of growing GPU memory."""

    def __init__(self, names, size=2048):
        self.names = list(names)
        self.grid = max(1, math.ceil(math.sqrt(len(self.names))))
        self.size = size
        self.tile = size // self.grid
        self.maps = {k: np.zeros((self.size, self.size, 3), np.float32) for k in ('color', 'orm', 'normal')}
        self.maps['normal'][:] = (0.5, 0.5, 1.0)
        self.maps['orm'][:] = (1.0, 0.6, 0.0)

    def cell(self, name):
        i = self.names.index(name)
        return i % self.grid, i // self.grid

    def place(self, name, low, baked, mask, ao_strength=0.55, rough_scale=1.0):
        """Writes baked tile maps (HxW at 2x tile) into the atlas and remaps low's UVs into the cell."""
        k = baked['color'].shape[0] // self.tile
        col = baked['color']
        ao = baked.get('ao')
        if ao is not None:
            # occlusion darkens *and* saturates (power curve) so crevices stay warm instead of grey
            occ = ao_strength * (1 - np.clip(ao[:, :, :1], 0, 1))
            col = np.power(np.clip(col, 1e-5, 1), 1 + occ * 1.2) * (1 - occ * 0.45)
        rough = baked['rough'][:, :, :1] * rough_scale
        orm = np.concatenate([np.ones_like(rough), rough, np.zeros_like(rough)], axis=2)
        nor = baked['normal']
        res = {}
        for key, a in (('color', col), ('orm', orm), ('normal', nor)):
            a = push_pull(a, mask)
            if k > 1:
                a = downsample(a, k)
            res[key] = a
        res['color'] = lin2srgb(res['color'])
        cx, cy = self.cell(name)
        t = self.tile
        # Blender pixel rows start at the bottom; atlas arrays are stored bottom-up too.
        for key in res:
            self.maps[key][cy * t:(cy + 1) * t, cx * t:(cx + 1) * t] = res[key]
        uv = low.data.uv_layers.active.data
        S = self.size
        for d in uv:
            u, v = d.uv
            d.uv = ((cx + u) * t / S, (cy + v) * t / S)

    def save(self, folder, prefix):
        os.makedirs(folder, exist_ok=True)
        paths = {}
        for key, cs in (('color', 'sRGB'), ('orm', 'Non-Color'), ('normal', 'Non-Color')):
            p = os.path.join(folder, f'{prefix}_{key}.webp')
            # normal + roughness at half resolution: GPU memory on phones (color keeps full res)
            a = self.maps[key] if key == 'color' else downsample(self.maps[key], 2)
            save_image(a, p, colorspace=cs, fmt='WEBP', quality=95)
            paths[key] = p
        return paths


def runtime_material(name, paths, normal_strength=1.0):
    """Principled material wired the glTF way: baseColor, ORM (G=rough, B=metal), normal map."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bs.outputs[0], out.inputs['Surface'])

    def tex(p, cs):
        n = nt.nodes.new('ShaderNodeTexImage')
        img = bpy.data.images.load(p, check_existing=True)
        img.colorspace_settings.name = cs
        n.image = img
        return n

    c = tex(paths['color'], 'sRGB')
    nt.links.new(c.outputs['Color'], bs.inputs['Base Color'])
    if 'orm' in paths:
        o = tex(paths['orm'], 'Non-Color')
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(o.outputs['Color'], sep.inputs[0])
        nt.links.new(sep.outputs[1], bs.inputs['Roughness'])
        nt.links.new(sep.outputs[2], bs.inputs['Metallic'])
    if 'normal' in paths:
        nm = tex(paths['normal'], 'Non-Color')
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = normal_strength
        nt.links.new(nm.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bs.inputs['Normal'])
    return mat
