"""Burger Plaza player (bellhop) from the user's Meshy AI model: cleanup, scale, our own clips, export.

  /opt/bpyenv/bin/python art/blender/build_player_meshy.py                  # export public/models/player.glb
  /opt/bpyenv/bin/python art/blender/build_player_meshy.py --sheet DIR      # + Cycles contact sheet of every clip
  /opt/bpyenv/bin/python art/blender/build_player_meshy.py --tex 2048       # keep the full-size texture

Source: art/source/player_meshy/bellhop_src.glb (one skinned mesh, one 2048 PNG, mixamo-named rig, one "Running"
clip that is not used: its foot contact slides at any useful speed). The look (mesh, UVs, texture, material) is kept;
the texture is resized (default 1024) and exported as WebP. Bones lose the `mixamorig:` prefix, the four unweighted
leaf bones are dropped, the six `Bone_0xx` helpers get suffix-free names (the runtime strips `_<digits>`).

Clips are authored here from code (analytic, no constraints): FK rotations given in armature axes plus an analytic
two-bone leg IK with a hinge-preserving knee frame and a foot roll (heel strike, flat, toe-off with the toes kept
flat). Gaits are in place (hips translation only vertical / lateral); the stance foot moves back at exactly the
published speed, so there is no foot sliding at timeScale = speed / walkSpeed (runSpeed). Contract: ART_DIRECTION
"Player character". Optimizer: art/optimize_player_meshy.mjs.
"""
import argparse
import json
import math
import os
import subprocess
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(ROOT, 'art', 'source', 'player_meshy', 'bellhop_src.glb')
OUT = os.path.join(ROOT, 'public', 'models', 'player.glb')
BUILD = os.path.join(ROOT, 'art', 'build')
HEIGHT_M = 1.70
FPS = 60

RENAME = {'Bone_029': 'LeftHandTip', 'Bone_025': 'LeftForeArmB', 'Bone_024': 'LeftForeArmC',
          'Bone_030': 'RightHandTip', 'Bone_020': 'RightForeArmB', 'Bone_019': 'RightForeArmC'}
DROP = ['headfront', 'mixamorig:HeadTop_End', 'mixamorig:LeftToe_End', 'mixamorig:RightToe_End']

# ---- gait tuning (source units, 1 src = SCALE m; character faces -Y, left = +X) --------------------------------
GAITS = {
    # period s, stance fraction, contact front / back of the hip (y), lift, hips drop, hips bob, toe-off / heel pitch
    'walk': dict(T=0.70, beta=0.60, front=0.17, back=0.25, lift=0.085, drop=0.030, bob=0.012, sway=0.014,
                 toe=0.45, heel=0.28, twist=6, lean=4, arm=24, elbow=18, swingArm=0.0),
    'run': dict(T=0.37, beta=0.2385, front=0.20, back=0.40, lift=0.20, liftEarly=0.7, drop=0.060, bob=0.030, sway=0.008,
                toe=0.75, heel=0.15, twist=10, lean=12, arm=46, elbow=88, swingArm=0.0),
}

# ---- carrying (box stack in front of the chest; rest armature frame, character faces -Y) ----------------------------
CHEST = 'Spine2'  # hands and `player_carry` ride on this bone
CARRY = {
    'hand': (0.19, -0.43, 0.79),  # left mitten centre (right = mirrored x), chest-relative via the rest frame
    'pole': (0.75, 0.55, -0.55),      # left elbow direction: out, back, down
    'roll': 40.0,                     # forearm supination (deg): palms turn up/in under the bottom box
    'protract': 15.0,                 # clavicle forward (deg) so the short chibi arms reach the box
    'box': (0.45, 0.30, 0.36),        # proxy box w, h, d (m) the pose is fitted to
    'base': (0.0, -0.56, 1.01),      # player_carry: centre of the bottom box (rest frame)
    # chest lean (deg, -: back) and twist share of the hips yaw that reaches the chest (walk 2.4/6 -> 0)
    'walk': dict(spine=(-3.0, -3.0, -1.0), twist=(3.0, 2.0, 1.0), neck=1.0, head=-2.0),
    'run': dict(spine=(-3.0, -3.0, -2.0), twist=(5.0, 3.5, 1.5), neck=0.0, head=-2.0),
}


def carry_arms(D, dip=0.0):
    """Clavicles forward + arm IK targets (rest frame). dip lowers/pulls the hands a little (pickup one-shot)."""
    C = CARRY
    arms = {}
    for side, sg in (('Left', 1), ('Right', -1)):
        D[side + 'Shoulder'] = rz(-sg * C['protract'])
        hx, hy, hz = C['hand']
        arms[side] = (Vector((sg * hx, hy, hz - dip)), Vector((sg * C['pole'][0], C['pole'][1], C['pole'][2])),
                      math.radians(C['roll']))
        D[side + 'Hand'] = Quaternion()
    return arms


NO_WEIGHT_FIX = '--no-weight-fix' in sys.argv  # A/B of the source weights (previews only)


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tex', type=int, default=1024)
    ap.add_argument('--sheet', default='')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--threads', type=int, default=4)
    ap.add_argument('--no-weight-fix', action='store_true')
    ap.add_argument('--sheet-set', default='all', choices=('all', 'carry'))
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def rx(deg):
    return Quaternion((1, 0, 0), math.radians(deg))


def ry(deg):
    return Quaternion((0, 1, 0), math.radians(deg))


def rz(deg):
    return Quaternion((0, 0, 1), math.radians(deg))


def frame_rot(d0, n0, d1, n1):
    """Rotation taking the orthonormal frame (d0, n0) to (d1, n1)."""
    def basis(d, n):
        d = d.normalized()
        n = (n - d * n.dot(d)).normalized()
        return Matrix((d, n, d.cross(n))).transposed()
    return (basis(d1, n1) @ basis(d0, n0).transposed()).to_quaternion()


# ---- import + cleanup ---------------------------------------------------------------------------------------------
def load(tex):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SRC)
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.parent is None:
            bpy.data.objects.remove(o)  # stray icosphere (no material, not skinned)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = next(o for o in bpy.data.objects if o.type == 'MESH')
    if arm.animation_data:
        arm.animation_data.action = None
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for n in DROP:
        eb = arm.data.edit_bones.get(n)
        if eb:
            arm.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode='OBJECT')
    for n in DROP:
        vg = body.vertex_groups.get(n)
        if vg:
            body.vertex_groups.remove(vg)
    for b in arm.data.bones:
        b.name = RENAME.get(b.name, b.name.replace('mixamorig:', ''))
    if not NO_WEIGHT_FIX:
        clean_arm_weights(body)
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    arm.name, arm.data.name = 'player_rig', 'player_rig'
    body.name, body.data.name = 'player_body', 'player_body'
    img = bpy.data.images[0]
    if tex and img.size[0] > tex:
        img.scale(tex, tex)
    img.name = 'player'
    body.data.materials[0].name = 'player'
    zs = [(body.matrix_world @ v.co).z for v in body.data.vertices]
    ground, top = min(zs), max(zs)
    return arm, body, ground, top


def clean_arm_weights(body):
    """The Meshy auto-weights bleed from the thighs / hips into the hands and forearm sleeves (the hands rest against
    the hips in the source pose). Invisible while the arms hang, but a raised hand drags a skin flap down to the hip.
    The mesh is many separate islands (hand parts, sleeves, jacket panels): pure hand islands lose every leg/hips/spine
    weight; on mixed sleeve/jacket islands only vertices led >= 60% by the forearm/hand do (the jacket hem keeps its
    hip anchoring). Geometry, UVs and body islands are untouched. Returns the number of vertices changed."""
    import bmesh
    H = ('ForeArm', 'ForeArmB', 'ForeArmC', 'Hand', 'HandTip')
    L = ('UpLeg', 'Leg', 'Foot', 'ToeBase')
    cls = {}
    for g in body.vertex_groups:
        base = g.name.replace('Left', '').replace('Right', '')
        cls[g.index] = 'H' if base in H else 'L' if base in L or g.name in ('Hips', 'Spine') else 'O'
    bm = bmesh.new()
    bm.from_mesh(body.data)
    isl = [-1] * len(bm.verts)
    k = 0
    for v in bm.verts:
        if isl[v.index] >= 0:
            continue
        st, isl[v.index] = [v], k
        while st:
            a = st.pop()
            for e in a.link_edges:
                o = e.other_vert(a)
                if isl[o.index] < 0:
                    isl[o.index] = k
                    st.append(o)
        k += 1
    bm.free()
    tot = [{'H': 0.0, 'L': 0.0, 'O': 0.0} for _ in range(k)]
    best = [{} for _ in range(k)]
    for v in body.data.vertices:
        for g in v.groups:
            c = cls[g.group]
            tot[isl[v.index]][c] += g.weight
            if c == 'H':
                best[isl[v.index]][g.group] = best[isl[v.index]].get(g.group, 0.0) + g.weight
    changed = 0
    for v in body.data.vertices:
        i = isl[v.index]
        if tot[i]['H'] <= tot[i]['L']:
            continue
        if tot[i]['O'] > 0.25 * sum(tot[i].values()):  # sleeve + jacket panel island: only hand-led vertices
            h = sum(g.weight for g in v.groups if cls[g.group] == 'H')
            l = sum(g.weight for g in v.groups if cls[g.group] == 'L')
            if h < 0.6 * (h + l):
                continue
        drop = [g.group for g in v.groups if cls[g.group] == 'L' and g.weight > 0]
        if not drop:
            continue
        rest = sum(g.weight for g in v.groups if cls[g.group] != 'L')
        for gi in drop:
            body.vertex_groups[gi].remove([v.index])
        if rest <= 1e-6:
            body.vertex_groups[max(best[i], key=best[i].get)].add([v.index], 1.0, 'REPLACE')
        changed += 1
    return changed


# ---- rig model ----------------------------------------------------------------------------------------------------
class Rig:
    def __init__(self, arm):
        self.arm = arm
        self.B = {b.name: b for b in arm.data.bones}
        self.R = {n: b.matrix_local.to_quaternion() for n, b in self.B.items()}
        self.H = {n: b.head_local.copy() for n, b in self.B.items()}
        self.order = [b.name for b in arm.data.bones if b.parent is None]
        q = list(self.order)
        self.order = []
        while q:
            n = q.pop(0)
            self.order.append(n)
            q += [c.name for c in self.B[n].children]

    def pose(self, D, hips_off, legs, arms=None):
        """D: bone -> local delta rotation in armature axes. legs: side -> (ankle target, foot pitch quat, toe flat).
        arms (carry clips): side -> (mitten-centre target, elbow pole, forearm roll rad), target and pole given in the
        REST armature frame of the chest (Spine2) so the hands ride with the chest (and with `player_carry`).
        Returns bone -> basis quaternion, plus the posed world rotation / head of every bone."""
        W, P, basis = {}, {}, {}
        self._shin = {}
        self._fa = {}
        for n in self.order:
            b = self.B[n]
            if b.parent is None:
                W[n] = D.get(n, Quaternion())
                P[n] = self.H[n] + hips_off
            else:
                p = b.parent.name
                P[n] = P[p] + W[p] @ (self.H[n] - self.H[p])
                W[n] = W[p] @ D.get(n, Quaternion())
            side = 'Left' if n.startswith('Left') else 'Right' if n.startswith('Right') else None
            if arms and side in arms and n in (side + 'Arm', side + 'ForeArm'):
                p = b.parent.name
                if n == side + 'Arm':
                    tgt, pole, roll = arms[side]
                    c = CHEST
                    T = P[c] + W[c] @ (tgt - self.H[c])
                    W[n], self._fa[side] = self.arm_ik(side, P[n], T, W[c] @ pole, roll)
                else:
                    W[n] = self._fa[side]
                D[n] = W[p].inverted() @ W[n]
            if side and side in legs and b.parent is not None:
                p = b.parent.name
                if n == side + 'UpLeg':
                    W[n], ik_shin = self.leg(side, P[n], legs[side][0])
                    self._shin[side] = ik_shin
                elif n == side + 'Leg':
                    W[n] = self._shin[side]
                elif n == side + 'Foot':
                    W[n] = legs[side][1]
                elif n == side + 'ToeBase' and legs[side][2] is not None:
                    W[n] = legs[side][2]
                D[n] = W[p].inverted() @ W[n] if n != side + 'ToeBase' or legs[side][2] is not None else D.get(n, Quaternion())
            basis[n] = self.R[n].inverted() @ D.get(n, Quaternion()) @ self.R[n]
        self.lastW, self.lastP = W, P
        return basis, W, P

    def arm_ik(self, side, sh, target, pole, roll):
        """Two-bone arm IK to the mitten centre (the hand is split between Hand and the forearm-child helpers, so it
        stays rigid with the forearm): upper arm / forearm world rotations, elbow toward `pole`, the elbow kept a
        hinge (flexion plane), plus a forearm roll about its own axis (+: palms turn up)."""
        ua, fa = side + 'Arm', side + 'ForeArm'
        S0, E0, M0 = self.H[ua], self.H[fa], self.mitt[side]
        a = (E0 - S0).length
        b = (M0 - E0).length
        v = target - sh
        c = min(v.length, (a + b) * 0.9995)
        self.arm_err = max(getattr(self, 'arm_err', 0.0), v.length - c)
        u = v.normalized()
        w = (pole - u * pole.dot(u)).normalized()
        ca = max(-1, min(1, (a * a + c * c - b * b) / (2 * a * c)))
        E = sh + u * (a * ca) + w * (a * math.sqrt(1 - ca * ca))
        M = sh + u * c
        h0 = (E0 - S0).cross(Vector((0, -1, 0))).normalized()  # rest hinge: flexion brings the forearm forward
        h1 = (E - sh).cross(M - E).normalized()
        Wu = frame_rot(E0 - S0, h0, E - sh, h1)
        Wf = frame_rot(M0 - E0, h0, M - E, h1)
        sg = 1 if side == 'Left' else -1
        Wf = Quaternion((M - E).normalized(), -sg * roll) @ Wf
        return Wu, Wf

    def leg(self, side, hip, ankle):
        """Two-bone IK: thigh/shin world rotations with the knee hinge kept (knee points forward, -Y)."""
        th, sh, ft = side + 'UpLeg', side + 'Leg', side + 'Foot'
        a = (self.H[sh] - self.H[th]).length
        b = (self.H[ft] - self.H[sh]).length
        v = ankle - hip
        c = min(v.length, (a + b) * 0.9995)
        self.reach_err = max(getattr(self, 'reach_err', 0.0), v.length - c)
        u = v.normalized()
        pole = Vector((0, -1, 0.0))
        w = (pole - u * pole.dot(u)).normalized()
        ca = max(-1, min(1, (a * a + c * c - b * b) / (2 * a * c)))
        knee = hip + u * (a * ca) + w * (a * math.sqrt(1 - ca * ca))
        anklep = hip + u * c
        # rest frames
        H0, K0, A0 = self.H[th], self.H[sh], self.H[ft]
        n0 = (A0 - H0).cross(pole).normalized()
        n1 = (anklep - hip).cross(pole).normalized()
        Wt = frame_rot(K0 - H0, n0, knee - hip, n1)
        Ws = frame_rot(A0 - K0, n0, anklep - knee, n1)
        return Wt, Ws


# ---- gait -----------------------------------------------------------------------------------------------------------
def foot_pose(rig, side, pivot_name, off, theta):
    """Foot rigid transform: flat rest foot translated by `off`, then pitched by theta (rad, +: heel up) about a
    pivot (ball / heel on the ground). Returns ankle target, foot world rot, toe world rot (or None)."""
    A0 = rig.H[side + 'Foot']
    T0 = rig.H[side + 'ToeBase']
    g = rig.ground
    if pivot_name == 'ball':
        pv = T0.copy()  # the ball joint itself: the toes stay pinned while the heel rises
    else:
        pv = Vector((A0.x, rig.heel[side], g - 0.008))
    q = Quaternion((1, 0, 0), theta)
    ankle = pv + off + q @ (A0 - pv)
    foot = q  # world delta from the rest pose
    toe = Quaternion() if (pivot_name == 'ball' and theta > 0) else None  # toes stay flat on the ground
    return ankle, foot, toe


def gait_leg(rig, side, u, G, speed):
    """u in [0,1): 0 = touchdown. Stance moves the foot back at `speed` (src/s)."""
    T, beta = G['T'], G['beta']
    L = G['front'] + G['back']
    tst = beta * T
    if u < beta:
        s = u / beta
        y = -G['front'] + speed * u * T
        if s < 0.2:  # heel strike: toes come down
            th = -G['heel'] * (1 - ss(s / 0.2))
            return foot_pose(rig, side, 'heel', Vector((0, y, 0)), th)
        if s > 0.55:  # heel off, pivot on the ball
            th = G['toe'] * ss((s - 0.55) / 0.45) ** 1.3
            return foot_pose(rig, side, 'ball', Vector((0, y, 0)), th)
        return foot_pose(rig, side, 'ball', Vector((0, y, 0)), 0.0)
    w = (u - beta) / (1 - beta)
    a0, f0, _ = foot_pose(rig, side, 'ball', Vector((0, -G['front'] + L, 0)), G['toe'])
    a1, f1, _ = foot_pose(rig, side, 'heel', Vector((0, -G['front'], 0)), -G['heel'])
    e = ss(w)
    ankle = a0.lerp(a1, e)
    # Hermite on y: the foot leaves and lands moving back at ground speed (no skid at lift-off / touchdown)
    m = speed * T * (1 - beta)
    h10, h11 = w ** 3 - 2 * w ** 2 + w, w ** 3 - w ** 2
    ankle.y += m * (0.45 * h10 + 0.85 * h11)  # leaves at ~half, lands at ~the ground speed (full tangents overshoot the reach)
    ankle.z += G['lift'] * math.sin(math.pi * w ** G.get('liftEarly', 0.8)) ** 1.2  # clear of the ground until touchdown
    th = G['toe'] * (1 - ss(w / 0.45)) - G['heel'] * ss((w - 0.6) / 0.4) + 0.25 * math.sin(math.pi * w) * (1 if G is GAITS['run'] else 0.4)
    q = Quaternion((1, 0, 0), th)
    return ankle, q, Quaternion().slerp(q, ss(w / 0.35))  # toes leave the ground flat, then follow the foot


def arm_dirs(rig, side, swing, elbow, out=0.0):
    """Upper arm / forearm D for a swing angle (deg, +: forward) and an elbow bend (deg)."""
    sgn = 1 if side == 'Left' else -1
    D = {}
    D[side + 'Arm'] = ry(-sgn * out) @ rx(-swing)
    D[side + 'ForeArm'] = rx(-elbow)
    return D


def gait_clip(rig, name, G, speed, carry=False):
    """Walk / run cycle. carry=True: the same legs, hips, timing and phase (0 = left heel strike) with the arms
    holding the box stack (IK in chest space, no swing), the chest twist cancelled and a slight backward lean."""
    T = G['T']
    n = round(T * FPS)
    frames = []
    for f in range(n + 1):
        t = (f % n) / n
        D = {}
        legs = {}
        for side, ph in (('Left', 0.0), ('Right', 0.5)):
            legs[side] = gait_leg(rig, side, (t + ph) % 1.0, G, speed)
        c = math.cos(2 * math.pi * t)  # +1 at left touchdown (left foot forward)
        # hips: lowest just after each touchdown (walk: at double support; run: mid-stance), twice per cycle
        if name == 'walk':
            bob = -G['bob'] * math.cos(4 * math.pi * (t - 0.30))
        else:
            bob = G['bob'] * math.cos(4 * math.pi * (t - (G['beta'] / 2 + 0.25)))
        sway = G['sway'] * math.sin(2 * math.pi * (t + 0.05)) * -1
        hips_off = Vector((sway, 0, -G['drop'] + bob))
        D['Hips'] = rz(-G['twist'] * c) @ rx(G['lean'] * 0.5)
        D['Spine'] = rz(G['twist'] * 0.6 * c) @ rx(G['lean'] * 0.3)
        D['Spine1'] = rz(G['twist'] * 0.5 * c) @ rx(G['lean'] * 0.2)
        D['Spine2'] = rz(G['twist'] * 0.3 * c)
        D['Neck'] = rx(-G['lean'] * 0.5)
        D['Head'] = rx(-G['lean'] * 0.3 + 1.5 * math.cos(4 * math.pi * t))
        arms = None
        if carry:
            K = CARRY[name]
            for bn, lean, tw in zip(('Spine', 'Spine1', 'Spine2'), K['spine'], K['twist']):
                D[bn] = rz(tw * c) @ rx(lean)
            D['Neck'] = rx(K['neck'])
            D['Head'] = rx(K['head'] + 1.0 * math.cos(4 * math.pi * t))
            arms = carry_arms(D)
        else:
            for side, sgn in (('Left', -1), ('Right', 1)):
                sw = G['arm'] * sgn * c  # right arm forward when the left leg is forward
                el = G['elbow'] + (12 if name == 'run' else 8) * max(0, sw / G['arm'])
                D.update(arm_dirs(rig, side, sw, el, out=4 if name == 'run' else 2))
                D[side + 'Hand'] = rx(-8)
        rig.reach_err = 0.0
        basis, W, P = rig.pose(D, hips_off, legs, arms)
        frames.append((basis, hips_off, rig.reach_err))
    return frames, n


def idle_clip(rig, dur=3.0, step=2):
    n = round(dur * FPS)
    frames = []
    for f in range(0, n + 1, step):
        t = (f % n) / n
        br = math.sin(2 * math.pi * 2 * t)
        look = math.sin(2 * math.pi * t)
        sway = 0.010 * math.sin(2 * math.pi * t + 0.6)
        hips_off = Vector((sway, 0, -0.012 + 0.004 * br))
        D = {'Hips': rz(2 * look), 'Spine': rx(-0.8 * br), 'Spine1': rx(-1.0 * br), 'Spine2': rx(-0.8 * br),
             'Neck': rz(5 * math.sin(2 * math.pi * t - 0.4)), 'Head': rz(7 * math.sin(2 * math.pi * t - 0.7)) @ rx(1.5 * br)}
        for side, sgn in (('Left', 1), ('Right', -1)):
            D.update(arm_dirs(rig, side, 2 + 1.5 * br, 10 + 2 * br, out=1.5 * br))
            D[side + 'Hand'] = rx(-6)
        legs = {s: foot_pose(rig, s, 'ball', Vector((0, 0.0, 0)), 0.0) for s in ('Left', 'Right')}
        rig.reach_err = 0.0
        basis, _, _ = rig.pose(D, hips_off, legs)
        frames.append((basis, hips_off, rig.reach_err))
    return frames, n


def carry_idle_clip(rig, dur=3.0, step=2, pickup=False):
    """Standing with the stack: the idle legs / hips / breathing, arms holding (chest space), chest leaned back,
    a calmer look-around. pickup=True: the 0.35 s `carry_pickup` one-shot (knee dip + chest nod as a box lands),
    starting and ending on the carry_idle t=0 pose."""
    n = round(dur * FPS)
    frames = []
    for f in range(0, n + 1, step):
        t = (f % n) / n if not pickup else 0.0
        br = math.sin(2 * math.pi * 2 * t)
        look = math.sin(2 * math.pi * t)
        sway = 0.010 * math.sin(2 * math.pi * t + 0.6)
        dip = 0.0
        if pickup:
            x = f / n
            dip = ss(x / 0.4) if x < 0.4 else 1 - ss((x - 0.4) / 0.6)
        hips_off = Vector((sway, 0, -0.012 + 0.004 * br - 0.045 * dip))
        D = {'Hips': rz(2 * look) @ rx(5 * dip), 'Spine': rx(-2.5 - 0.6 * br + 3 * dip), 'Spine1': rx(-2.5 - 0.8 * br),
             'Spine2': rx(-1.0 - 0.6 * br - 2 * dip),
             'Neck': rz(3 * math.sin(2 * math.pi * t - 0.4)) @ rx(1.0 - 3 * dip),
             'Head': rz(4 * math.sin(2 * math.pi * t - 0.7)) @ rx(-2.0 + 1.2 * br)}
        arms = carry_arms(D, dip=0.02 * dip)
        legs = {s: foot_pose(rig, s, 'ball', Vector((0, 0.0, 0)), 0.0) for s in ('Left', 'Right')}
        rig.reach_err = 0.0
        basis, _, _ = rig.pose(D, hips_off, legs, arms)
        frames.append((basis, hips_off, rig.reach_err))
    return frames, n


def cheer_clip(rig, dur=1.2, step=2):
    n = round(dur * FPS)
    frames = []
    for f in range(0, n + 1, step):
        t = f / FPS
        crouch = ss(t / 0.18) * (1 - ss((t - 0.18) / 0.1))
        air = 0.0
        if 0.26 <= t <= 0.70:
            x = (t - 0.26) / 0.44
            air = 4 * x * (1 - x)
        land = ss((t - 0.70) / 0.06) * (1 - ss((t - 0.78) / 0.3))
        hz = -0.012 - 0.07 * crouch + 0.20 * air - 0.06 * land
        hips_off = Vector((0, 0, hz))
        up = ss((t - 0.12) / 0.18) * (1 - ss((t - 0.95) / 0.25))
        pump = math.sin(max(0, t - 0.3) * 2 * math.pi * 3) * up
        D = {'Hips': rx(6 * crouch), 'Spine': rx(-6 * up + 4 * crouch), 'Spine1': rx(-4 * up), 'Neck': rx(-8 * up),
             'Head': rx(-6 * up)}
        for side, sgn in (('Left', 1), ('Right', -1)):
            D[side + 'Arm'] = rx(-155 * up - 10 * crouch) @ ry(-sgn * 18 * up)
            D[side + 'ForeArm'] = rx(-(15 + 18 * pump))
            D[side + 'Hand'] = rx(-10)
        legs = {}
        for s in ('Left', 'Right'):
            lift = max(0.0, 0.20 * air - 0.0)
            a, q, toe = foot_pose(rig, s, 'ball', Vector((0, 0, lift)), 0.25 * air)
            legs[s] = (a, q, toe)
        rig.reach_err = 0.0
        basis, _, _ = rig.pose(D, hips_off, legs)
        frames.append((basis, hips_off, rig.reach_err))
    return frames, n


def wave_clip(rig, dur=1.6, step=2):
    n = round(dur * FPS)
    frames = []
    for f in range(0, n + 1, step):
        t = f / FPS
        up = ss(t / 0.25) * (1 - ss((t - 1.3) / 0.3))
        wv = math.sin((t - 0.2) * 2 * math.pi * 2.2) * up
        hips_off = Vector((-0.008 * up, 0, -0.012))
        D = {'Hips': rz(-3 * up), 'Spine2': rz(4 * up), 'Head': rz(-6 * up) @ ry(5 * up), 'Neck': rx(-4 * up)}
        D['RightArm'] = ry(105 * up) @ rx(-15 * up)
        D['RightForeArm'] = ry((28 + 20 * wv) * up)
        D['RightHand'] = rx(-5)
        D.update(arm_dirs(rig, 'Left', 2, 10, 0))
        legs = {s: foot_pose(rig, s, 'ball', Vector((0, 0, 0)), 0.0) for s in ('Left', 'Right')}
        rig.reach_err = 0.0
        basis, _, _ = rig.pose(D, hips_off, legs)
        frames.append((basis, hips_off, rig.reach_err))
    return frames, n


def write_action(rig, name, frames, n, step=1):
    arm = rig.arm
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = act
    hips_R = rig.R['Hips']
    for i, (basis, hips_off, _) in enumerate(frames):
        fr = i * step
        for bn, q in basis.items():
            pb = arm.pose.bones[bn]
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=fr, group=bn)
        pb = arm.pose.bones['Hips']
        pb.location = hips_R.inverted() @ hips_off
        pb.keyframe_insert('location', frame=fr, group='Hips')
    tr = arm.animation_data.action_slot
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    st = track.strips.new(name, 0, act)
    st.name = name
    arm.animation_data.action = None
    return act


def check_slide(rig, body, act, n, speed):
    """Mesh-level foot sliding: mean y speed of the sole vertices touching the ground (z < 1 cm) in two consecutive
    frames, minus the published speed (src/s). Also returns the deepest ground penetration (src)."""
    arm = rig.arm
    arm.animation_data.action = act
    sc = bpy.context.scene
    soles = {}
    for v in body.data.vertices:
        if v.co.z < 0.04 and abs(v.co.x) > 0.02:
            soles.setdefault('L' if v.co.x > 0 else 'R', []).append(v.index)
    prev = None
    worst, pen = 0.0, 0.0
    toe_prev, toe_worst = None, 0.0
    for f in range(n + 1):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        me = body.evaluated_get(dg).to_mesh()
        cur = {k: [me.vertices[i].co.copy() for i in ids] for k, ids in soles.items()}
        body.evaluated_get(dg).to_mesh_clear()
        for k, pts in cur.items():
            pen = max(pen, -min(p.z for p in pts) - rig.ground)
        toes = {sd: (arm.matrix_world @ arm.pose.bones[sd + 'ToeBase'].head).copy() for sd in ('Left', 'Right')}
        if toe_prev:
            for sd in toes:
                lim = rig.H[sd + 'ToeBase'].z + 0.001
                if toes[sd].z < lim and toe_prev[sd].z < lim:
                    toe_worst = max(toe_worst, abs((toes[sd].y - toe_prev[sd].y) * FPS - speed))
        toe_prev = toes
        if prev:
            for k in cur:
                ids = [j for j in range(len(cur[k])) if cur[k][j].z < rig.ground + 0.01 and prev[k][j].z < rig.ground + 0.01]
                if len(ids) >= 3:
                    v = sum(cur[k][j].y - prev[k][j].y for j in ids) / len(ids) * FPS
                    worst = max(worst, abs(v - speed))
        prev = cur
    arm.animation_data.action = None
    rig.toe_err = toe_worst
    return worst, pen


def sheet(arm, body, clips, out, threads):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 12
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = threads
    sc.render.resolution_x, sc.render.resolution_y = 300, 380
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.82, 0.86, 0.9, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sc.collection.objects.link(sun)
    sun.rotation_euler = (0.6, 0.25, 0.4)
    sun.data.energy = 3.5
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.3
    tiles = []
    proxy = bpy.data.objects.get('_stack_proxy')
    for name, act, n, views, picks in clips:
        arm.animation_data.action = act
        boxes = name.startswith('carry')
        if proxy:
            proxy.hide_render = not boxes
        close = name.endswith('_close')
        cam.data.ortho_scale = 0.95 if close else 2.9 if boxes else 2.3
        for fi in picks:
            sc.frame_set(round(fi * n))
            for vi, ang in enumerate(views):
                ang, el = ang if isinstance(ang, tuple) else (ang, 0)
                a, e = math.radians(ang), math.radians(el)
                zc = 0.85 if close else 1.15 if boxes else 0.95
                cam.location = (4 * math.sin(a) * math.cos(e), -4 * math.cos(a) * math.cos(e), zc + 4 * math.sin(e))
                cam.rotation_euler = (math.radians(90) - e, 0, a)
                p = os.path.join(out, f'_t_{name}_{fi:.2f}_{vi}.png')
                sc.render.filepath = p
                bpy.ops.render.render(write_still=True)
                tiles.append((name + ('' if not vi else f' v{ang}/{el}'), fi, p))
    arm.animation_data.action = None
    return tiles


def stack_proxy(anchor, n):
    """Preview only: n proxy boxes (CARRY['box']) stacked up from `player_carry` (its origin = bottom box centre)."""
    w, h, d = CARRY['box']
    me = bpy.data.meshes.new('_stack_proxy')
    vs, fs = [], []
    for k in range(n):
        o = len(vs)
        for x in (-w / 2, w / 2):
            for y in (-d / 2, d / 2):
                for z in (-h / 2 + 0.006, h / 2 - 0.006):
                    vs.append((x, y, z + k * h))
        fs += [(o + a, o + b, o + c, o + e) for a, b, c, e in
               ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))]
    me.from_pydata(vs, [], fs)
    me.update()
    m = bpy.data.materials.new('_box')
    m.diffuse_color = (0.85, 0.55, 0.25, 1)
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.85, 0.5, 0.2, 1)
    me.materials.append(m)
    ob = bpy.data.objects.new('_stack_proxy', me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = anchor
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_basis = Matrix.Identity(4)
    return ob


def main():
    args = parse()
    arm, body, ground, top = load(args.tex)
    rig = Rig(arm)
    rig.ground = ground
    rig.heel = {}
    for side, sg in (('Left', 1), ('Right', -1)):
        rig.heel[side] = max(v.co.y for v in body.data.vertices if v.co.z < ground + 0.03 and v.co.x * sg > 0.02) - 0.004
    rig.mitt = {}  # rest mitten centre: vertices led by Hand or the forearm-child helpers (ForeArmB/C)
    vgn = {g.index: g.name for g in body.vertex_groups}
    for side in ('Left', 'Right'):
        own = {side + 'Hand', side + 'ForeArmB', side + 'ForeArmC'}
        pts = [v.co for v in body.data.vertices if v.groups and vgn[max(v.groups, key=lambda g: g.weight).group] in own]
        rig.mitt[side] = sum(pts, Vector()) / len(pts)
    scale = HEIGHT_M / (top - ground)
    bpy.context.scene.render.fps = FPS
    report = {'scale': scale, 'ground_src': ground, 'top_src': top, 'tris': sum(len(p.vertices) - 2 for p in body.data.polygons),
              'verts': len(body.data.vertices), 'bones': len(arm.data.bones), 'tex': args.tex, 'clips': {}}
    acts = {}
    for name in ('walk', 'run'):
        G = GAITS[name]
        L = G['front'] + G['back']
        speed = L / (G['beta'] * G['T'])  # src/s
        frames, n = gait_clip(rig, name, G, speed)
        acts[name] = (write_action(rig, name, frames, n), n)
        err = max(f[2] for f in frames)
        report['clips'][name] = {'duration': n / FPS, 'speed_ms': round(speed * scale, 4), 'reach_err': round(err, 4)}
    for name, fn in (('idle', idle_clip), ('cheer', cheer_clip)):  # wave_clip: thin-hand deformation at the raise, not shipped
        frames, n = fn(rig)
        acts[name] = (write_action(rig, name, frames, n, step=2), n)
        report['clips'][name] = {'duration': n / FPS, 'reach_err': round(max(f[2] for f in frames), 4)}
    # carry set: same legs / timing / phase as walk and run (the runtime swaps sets on the shared stride phase)
    leg_bones = [b for b in rig.order if any(k in b for k in ('UpLeg', 'Leg', 'Foot', 'Toe'))] + ['Hips']
    for name in ('walk', 'run'):
        G = GAITS[name]
        speed = (G['front'] + G['back']) / (G['beta'] * G['T'])
        base, _ = gait_clip(rig, name, G, speed)
        rig.arm_err = 0.0
        frames, n = gait_clip(rig, name, G, speed, carry=True)
        acts['carry_' + name] = (write_action(rig, 'carry_' + name, frames, n), n)
        legdiff = max(math.degrees(fa[0][b].rotation_difference(fb[0][b]).angle) for fa, fb in zip(frames, base) for b in leg_bones)
        hipdiff = max((fa[1] - fb[1]).length for fa, fb in zip(frames, base))
        report['clips']['carry_' + name] = {'duration': n / FPS, 'speed_ms': round(speed * scale, 4),
                                            'reach_err': round(max(f[2] for f in frames), 4),
                                            'arm_reach_err': round(rig.arm_err, 4),
                                            'legs_vs_' + name + '_deg': round(legdiff, 6), 'hips_vs_' + name + '_m': round(hipdiff * scale, 6)}
    rig.arm_err = 0.0
    frames, n = carry_idle_clip(rig)
    acts['carry_idle'] = (write_action(rig, 'carry_idle', frames, n, step=2), n)
    report['clips']['carry_idle'] = {'duration': n / FPS, 'reach_err': round(max(f[2] for f in frames), 4), 'arm_reach_err': round(rig.arm_err, 4)}
    frames, n = carry_idle_clip(rig, dur=0.35, step=1, pickup=True)
    acts['carry_pickup'] = (write_action(rig, 'carry_pickup', frames, n), n)
    report['clips']['carry_pickup'] = {'duration': n / FPS, 'reach_err': round(max(f[2] for f in frames), 4)}
    for name in ('walk', 'run', 'carry_walk', 'carry_run'):
        act, n = acts[name]
        sp = report['clips'][name]['speed_ms'] / scale
        slide, pen = check_slide(rig, body, act, n, sp)
        report['clips'][name]['slide_ms'] = round(slide * scale, 4)
        report['clips'][name]['penetration_m'] = round(pen * scale, 4)
        report['clips'][name]['toe_pin_err_ms'] = round(rig.toe_err * scale, 4)
    for name in ('idle', 'carry_idle', 'carry_pickup'):
        slide, pen = check_slide(rig, body, acts[name][0], acts[name][1], 0.0)
        report['clips'][name]['slide_ms'] = round(slide * scale, 4)
        report['clips'][name]['penetration_m'] = round(pen * scale, 4)

    # wrapper + head-top anchor; the rig is lifted so the soles stand on y = 0
    wrap = bpy.data.objects.new('player', None)
    bpy.context.scene.collection.objects.link(wrap)
    arm.parent = wrap
    arm.location = (0, 0, -ground)
    wrap.scale = (scale,) * 3
    wrap['people'] = 'player'
    ht = bpy.data.objects.new('player_head_top', None)
    bpy.context.scene.collection.objects.link(ht)
    ht.parent = arm
    ht.parent_type = 'BONE'
    ht.parent_bone = 'Head'
    # bone-parented objects sit at the bone tail; it is placed below (rest pose) at the top of the hair over the head
    # stack anchor: centre of the bottom box, on the chest bone. Its rest rotation cancels the carry_idle chest
    # lean, so while carrying +Y (three.js +y) is up and -Y (three.js +z) is forward.
    arm.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    carry_idle_clip(rig, dur=3.0, step=180)  # last pose solved = carry_idle t=0
    Wc, Pc = rig.lastW, rig.lastP
    base = Vector(CARRY['base'])
    posed = Pc[CHEST] + Wc[CHEST] @ (base - rig.H[CHEST])  # carry_idle t=0 (armature space)
    cr = bpy.data.objects.new('player_carry', None)
    bpy.context.scene.collection.objects.link(cr)
    cr.empty_display_type = 'ARROWS'
    cr.parent = arm
    cr.parent_type = 'BONE'
    cr.parent_bone = CHEST
    cr.matrix_world = arm.matrix_world @ Matrix.Translation(base) @ Wc[CHEST].inverted().to_matrix().to_4x4()
    want = Vector((rig.H['Head'].x, rig.H['Head'].y - 0.02, top))
    ht.matrix_world = arm.matrix_world @ Matrix.Translation(want)
    arm.data.pose_position = 'POSE'
    bpy.context.view_layer.update()
    gy = lambda v: [round(v.x * scale, 4), round((v.z - ground) * scale, 4), round(-v.y * scale, 4)]  # three.js axes, m
    report['carry'] = {'bone': CHEST, 'rest_pos_m': gy(base), 'carry_idle_pos_m': gy(posed),
                       'rest_lean_deg': round(math.degrees(Wc[CHEST].angle), 2), 'box_m': CARRY['box'],
                       'hands_m': [gy(Pc[s + 'Hand']) for s in ('Left', 'Right')]}
    report['speeds'] = {'walkSpeed': report['clips']['walk']['speed_ms'], 'runSpeed': report['clips']['run']['speed_ms']}
    print('[player]', json.dumps(report, indent=1))
    os.makedirs(BUILD, exist_ok=True)
    with open(os.path.join(ROOT, 'art', 'source', 'player_meshy', 'player_meshy_report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)

    if not args.no_export:
        raw = os.path.join(BUILD, 'player_meshy_raw.glb')
        bpy.ops.export_scene.gltf(
            filepath=raw, export_format='GLB', use_selection=False, export_extras=True, export_yup=True,
            export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True,
            export_frame_step=1, export_anim_slide_to_zero=True, export_optimize_animation_size=False,
            export_def_bones=False, export_skins=True, export_all_influences=False,
            export_image_format='WEBP', export_image_quality=90, export_materials='EXPORT')
        meta = os.path.join(BUILD, 'player_meshy_meta.json')
        with open(meta, 'w') as fh:
            json.dump({'walkSpeed': report['speeds']['walkSpeed'], 'runSpeed': report['speeds']['runSpeed'],
                       'scale': scale, 'clips': {k: v['duration'] for k, v in report['clips'].items()},
                       'loops': ['idle', 'walk', 'run', 'carry_idle', 'carry_walk', 'carry_run'],
                       'carry': report['carry']}, fh)
        subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_player_meshy.mjs'), raw, meta, OUT], check=True, cwd=ROOT)

    if args.sheet:
        os.makedirs(args.sheet, exist_ok=True)
        stack_proxy(cr, 4)
        clips = [('idle', acts['idle'][0], acts['idle'][1], (0,), (0, 0.25, 0.5, 0.75)),
                 ('walk', acts['walk'][0], acts['walk'][1], (90,), (0, 0.125, 0.25, 0.375, 0.5, 0.625)),
                 ('run', acts['run'][0], acts['run'][1], (90,), (0, 0.125, 0.25, 0.375, 0.5, 0.625)),
                 ('run_front', acts['run'][0], acts['run'][1], (25,), (0.1, 0.35)),
                 ('cheer', acts['cheer'][0], acts['cheer'][1], (20,), (0.1, 0.3, 0.4, 0.55, 0.7, 0.8))]
        if args.sheet_set == 'carry':
            V = (90, 35, (200, 35))
            clips = [('carry_idle', acts['carry_idle'][0], acts['carry_idle'][1], V, (0, 0.5)),
                     ('carry_pickup', acts['carry_pickup'][0], acts['carry_pickup'][1], (90, 35), (0.0, 0.4, 0.7)),
                     ('carry_walk', acts['carry_walk'][0], acts['carry_walk'][1], (90, 35), (0, 0.25, 0.5, 0.75)),
                     ('carry_run', acts['carry_run'][0], acts['carry_run'][1], (90, 35), (0, 0.125, 0.25, 0.375, 0.5, 0.625)),
                     ('carry_idle_close', acts['carry_idle'][0], acts['carry_idle'][1], (90, 35, -30, (150, 30), (0, 45)), (0,))]
        tiles = sheet(arm, body, clips, args.sheet, args.threads)
        from PIL import Image, ImageDraw
        cols = 6
        rows = math.ceil(len(tiles) / cols)
        W, H = 300, 380
        im = Image.new('RGB', (cols * W, rows * H), (255, 255, 255))
        dr = ImageDraw.Draw(im)
        for i, (name, fi, p) in enumerate(tiles):
            x, y = (i % cols) * W, (i // cols) * H
            im.paste(Image.open(p), (x, y))
            dr.text((x + 6, y + 6), f'{name} {fi:.2f}', fill=(0, 0, 0))
            os.remove(p)
        im.save(os.path.join(args.sheet, 'player_sheet.png' if args.sheet_set == 'all' else f'player_sheet_{args.sheet_set}.png'))


main()
