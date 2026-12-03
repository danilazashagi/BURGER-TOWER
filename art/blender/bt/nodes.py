"""Tiny shader-node DSL for procedural bake materials.

A food material is authored as three signals evaluated on the high-poly surface:
  color (linear RGB), rough (0..1), height (bump, object units).
`Shader.finish()` stores them; `set_mode()` rewires the output for each bake pass.
"""
import bpy

Sock = bpy.types.NodeSocket


def hexc(h, a=1.0):
    """'#rrggbb' (sRGB) -> linear RGBA tuple for node inputs."""
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (out[0], out[1], out[2], a)


class Shader:
    def __init__(self, name):
        self.mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        self.nt = self.mat.node_tree
        self.nt.nodes.clear()
        self.N = self.nt.nodes
        self.L = self.nt.links
        self.out = self.N.new('ShaderNodeOutputMaterial')
        self.signals = {}
        self._co = None
        self._geo = None

    # ---- plumbing
    def _in(self, sock, v):
        if isinstance(v, Sock):
            self.L.new(v, sock)
        elif v is not None:
            if isinstance(v, str):
                v = hexc(v)
            if sock.type in ('VECTOR',) and isinstance(v, (int, float)):
                v = (v, v, v)
            sock.default_value = v

    def node(self, kind, inputs=None, **props):
        n = self.N.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            self._in(n.inputs[k], v)
        return n

    # ---- coordinates
    def co(self):
        """Object-space position of the shading point."""
        if self._co is None:
            self._co = self.node('ShaderNodeTexCoord').outputs['Object']
        return self._co

    def geo(self):
        if self._geo is None:
            self._geo = self.node('ShaderNodeNewGeometry')
        return self._geo

    def normal(self):
        return self.geo().outputs['Normal']

    def xyz(self, v):
        n = self.node('ShaderNodeSeparateXYZ', {0: v})
        return n.outputs[0], n.outputs[1], n.outputs[2]

    def vec(self, x, y, z):
        return self.node('ShaderNodeCombineXYZ', {0: x, 1: y, 2: z}).outputs[0]

    def vmath(self, op, a, b=None, s=None):
        n = self.node('ShaderNodeVectorMath', operation=op)
        self._in(n.inputs[0], a)
        if b is not None:
            self._in(n.inputs[1], b)
        if s is not None:
            self._in(n.inputs[3], s)
        return n.outputs[1] if op in ('DOT_PRODUCT', 'LENGTH', 'DISTANCE') else n.outputs[0]

    def mapping(self, v, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        return self.node('ShaderNodeMapping', {0: v, 1: loc, 2: rot, 3: scale}).outputs[0]

    # ---- textures
    def noise(self, v=None, scale=5.0, detail=2.0, rough=0.5, distortion=0.0, lac=2.0):
        n = self.node('ShaderNodeTexNoise', {'Vector': v if v is not None else self.co(), 'Scale': scale,
                                             'Detail': detail, 'Roughness': rough, 'Distortion': distortion,
                                             'Lacunarity': lac})
        return n.outputs['Factor']

    def noise_col(self, v=None, scale=5.0, detail=2.0, rough=0.5):
        n = self.node('ShaderNodeTexNoise', {'Vector': v if v is not None else self.co(), 'Scale': scale,
                                             'Detail': detail, 'Roughness': rough})
        return n.outputs['Color']

    def voronoi(self, v=None, scale=5.0, feature='F1', rand=1.0, metric='EUCLIDEAN', out='Distance'):
        n = self.node('ShaderNodeTexVoronoi', {'Vector': v if v is not None else self.co(), 'Scale': scale,
                                               'Randomness': rand}, feature=feature, distance=metric)
        return n.outputs[out]

    def wave(self, v=None, scale=5.0, distortion=0.0, detail=0.0, kind='BANDS', direction='X', profile='SIN'):
        n = self.node('ShaderNodeTexWave', {'Vector': v if v is not None else self.co(), 'Scale': scale,
                                            'Distortion': distortion, 'Detail': detail},
                      wave_type=kind, bands_direction=direction, wave_profile=profile)
        return n.outputs['Factor']

    # ---- math
    def m(self, op, a, b=None, c=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        self._in(n.inputs[0], a)
        if b is not None:
            self._in(n.inputs[1], b)
        if c is not None:
            self._in(n.inputs[2], c)
        return n.outputs[0]

    def add(self, a, b): return self.m('ADD', a, b)
    def sub(self, a, b): return self.m('SUBTRACT', a, b)
    def mul(self, a, b): return self.m('MULTIPLY', a, b)
    def mx(self, a, b): return self.m('MAXIMUM', a, b)
    def mn(self, a, b): return self.m('MINIMUM', a, b)
    def absf(self, a): return self.m('ABSOLUTE', a)
    def pw(self, a, b): return self.m('POWER', a, b)
    def clamp01(self, a): return self.m('ADD', a, 0.0, clamp=True)
    def inv(self, a): return self.m('SUBTRACT', 1.0, a, clamp=True)

    def smooth(self, e0, e1, x):
        """Smoothstep remap of x from [e0, e1] to [0, 1] (clamped). e0 > e1 inverts."""
        n = self.node('ShaderNodeMapRange', {'Value': x, 'From Min': e0, 'From Max': e1, 'To Min': 0.0, 'To Max': 1.0},
                      interpolation_type='SMOOTHSTEP', clamp=True)
        if e0 > e1:
            n.inputs['From Min'].default_value = e1
            n.inputs['From Max'].default_value = e0
            n.inputs['To Min'].default_value = 1.0
            n.inputs['To Max'].default_value = 0.0
        return n.outputs['Result']

    def remap(self, x, a0, a1, b0, b1, clamp=True):
        n = self.node('ShaderNodeMapRange', {'Value': x, 'From Min': a0, 'From Max': a1, 'To Min': b0, 'To Max': b1},
                      clamp=clamp)
        return n.outputs['Result']

    def mixf(self, a, b, fac):
        n = self.node('ShaderNodeMix', data_type='FLOAT', clamp_factor=True)
        self._in(n.inputs[0], fac)
        self._in(n.inputs[2], a)
        self._in(n.inputs[3], b)
        return n.outputs[0]

    def mixc(self, a, b, fac, blend='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend, clamp_factor=True)
        self._in(n.inputs[0], fac)
        self._in(n.inputs[6], a)
        self._in(n.inputs[7], b)
        return n.outputs[2]

    def ramp(self, fac, stops, interp='LINEAR'):
        """stops: [(pos, '#hex'), ...] -> color socket."""
        n = self.node('ShaderNodeValToRGB', {0: fac})
        cr = n.color_ramp
        cr.interpolation = interp
        els = cr.elements
        while len(els) > 1:
            els.remove(els[-1])
        els[0].position = stops[0][0]
        els[0].color = hexc(stops[0][1])
        for p, c in stops[1:]:
            e = els.new(p)
            e.color = hexc(c)
        return n.outputs['Color']

    def hsv(self, col, h=0.5, s=1.0, v=1.0):
        return self.node('ShaderNodeHueSaturation', {'Color': col, 'Hue': h, 'Saturation': s, 'Value': v}).outputs[0]

    def attr(self, name):
        return self.node('ShaderNodeAttribute', attribute_name=name).outputs['Fac']

    # ---- outputs
    def finish(self, color, rough, height, bump_dist=0.01):
        self.signals = {'color': color, 'rough': rough, 'height': height, 'bump': bump_dist}
        self.set_mode('preview')
        return self.mat

    def set_mode(self, mode):
        s = self.signals
        for n in list(self.N):
            if n.get('bt_out'):
                self.N.remove(n)

        def mk(kind, inputs=None, **p):
            n = self.node(kind, inputs, **p)
            n['bt_out'] = True
            return n

        if mode in ('color', 'rough', 'hit'):
            em = mk('ShaderNodeEmission', {'Strength': 1.0})
            v = s[mode] if mode != 'hit' else (1.0, 1.0, 1.0, 1.0)
            if mode == 'rough':
                v = mk('ShaderNodeCombineColor', {0: v, 1: v, 2: v}).outputs[0]
            self._in(em.inputs['Color'], v)
            self.L.new(em.outputs[0], self.out.inputs['Surface'])
            return
        bump = mk('ShaderNodeBump', {'Strength': 1.0, 'Distance': s['bump']})
        self._in(bump.inputs['Height'], s['height'])
        if mode == 'normal':
            bs = mk('ShaderNodeBsdfDiffuse', {'Color': (0.8, 0.8, 0.8, 1)})
        else:  # preview
            bs = mk('ShaderNodeBsdfPrincipled', {'Base Color': s['color']})
            self._in(bs.inputs['Roughness'], s['rough'])
        self.L.new(bump.outputs[0], bs.inputs['Normal'])
        self.L.new(bs.outputs[0], self.out.inputs['Surface'])


SHADERS = {}


def register(sh):
    SHADERS[sh.mat.name] = sh
    return sh.mat


def set_all(mode):
    for sh in SHADERS.values():
        sh.set_mode(mode)
