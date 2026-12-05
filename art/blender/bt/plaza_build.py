"""Shared plumbing for build_plaza.py / build_mini.py: atlas + materials, node helpers, export + optimize."""
import json
import math
import os
import subprocess

import bpy

from . import empire_geo as G
from . import town_kit as K
from . import town_tex as T
from .plaza_tex import PlazaTex

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')


def materials(name, color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=True)
    orm_img = bpy.data.images.load(orm_path, check_existing=True)
    orm_img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new(name)
    m.use_backface_culling = True
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = col_img
    va = nt.nodes.new('ShaderNodeVertexColor')
    va.layer_name = 'Color'
    mx = nt.nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    mx.blend_type = 'MULTIPLY'
    mx.inputs['Factor'].default_value = 1.0
    nt.links.new(tc.outputs['Color'], mx.inputs['A'])
    nt.links.new(va.outputs['Color'], mx.inputs['B'])
    nt.links.new(mx.outputs['Result'], bs.inputs['Base Color'])
    to = nt.nodes.new('ShaderNodeTexImage')
    to.image = orm_img
    to.interpolation = 'Closest'
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], bs.inputs['Roughness'])
    nt.links.new(sp.outputs['Blue'], bs.inputs['Metallic'])
    g = bpy.data.materials.new(name + '_glow')
    g.use_backface_culling = True
    nt = g.node_tree
    bs = nt.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1)
    bs.inputs['Roughness'].default_value = 0.5
    tg = nt.nodes.new('ShaderNodeTexImage')
    tg.image = col_img
    nt.links.new(tg.outputs['Color'], bs.inputs['Emission Color'])
    bs.inputs['Emission Strength'].default_value = 1.0
    return [m, g]


def setup(mat_name, tex_out=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    tex = PlazaTex(ROOT)
    tex.build()
    cp, op = tex.save(tex_out or TEXDIR, prefix='plaza')
    G.TEX = tex
    K.TEX = tex
    K.TILE_M = T.TILE_M
    G.MATS[:] = materials(mat_name, cp, op)
    return tex


def empty(name, parent=None, loc=(0, 0, 0), yaw=0.0, extras=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.3
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.rotation_euler = (0, 0, math.radians(yaw))
    for k, v in (extras or {}).items():
        o[k] = v
    return o


def linked(name, data, parent=None, loc=(0, 0, 0), yaw=0.0, s=1.0):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.rotation_euler = (0, 0, math.radians(yaw))
    o.scale = (s, s, s)
    return o


def export(stem, report):
    raw = os.path.join(BUILD, f'{stem}_raw.glb')
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                              export_image_format='WEBP', export_image_quality=88,
                              export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                              export_lights=False, export_animations=False, export_tangents=False)
    os.makedirs(PUBLIC, exist_ok=True)
    out = os.path.join(PUBLIC, f'{stem}.glb')
    subprocess.run(['node', os.path.join(ROOT, 'art', f'optimize_{stem}.mjs'), raw, out], check=True, cwd=ROOT)
    report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
    with open(os.path.join(SOURCE, f'{stem}_report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)
    blend = os.path.join(SOURCE, f'{stem}.blend')
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    return out
