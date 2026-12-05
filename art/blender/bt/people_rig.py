"""Finish characters: shared skeleton, pose solver and animation clips (pure math, no bpy data).

Space: Blender armature space (Z up, the character faces -Y). For authoring we use "character
coordinates" C(l, f, u): l = toward the character's LEFT (+X), f = FORWARD (-Y), u = UP (+Z).
_L bones sit at +l, _R bones at -l.

Every bone has an identity rest rotation (edit bones point along +Y with roll 0), so a pose
rotation is simply the bone's rotation relative to its parent in armature axes. That keeps the
solver trivial and makes glTF node rest rotations identity: a clip is plain local quaternions
(+ a hips translation), valid on every character because the leg chain and hips height are the
same on all of them (body variety is mesh + shoulder width + a scale on the character wrapper).

Clips are authored as key tracks per channel (hips/spine/head Euler, hand targets in chest
space solved with 2-bone IK, ankle targets in root space solved with 2-bone IK so planted feet
never slide), then sampled at FPS into per-bone local quaternions.
"""
import math

from mathutils import Euler, Matrix, Quaternion, Vector

FPS = 30


def C(l, f, u):
    return Vector((l, -f, u))


# ---------------------------------------------------------------------------- skeleton
BONES = [
    ('root', None), ('hips', 'root'), ('spine', 'hips'), ('chest', 'spine'), ('neck', 'chest'), ('head', 'neck'),
    ('shoulder_L', 'chest'), ('upperarm_L', 'shoulder_L'), ('forearm_L', 'upperarm_L'), ('hand_L', 'forearm_L'),
    ('shoulder_R', 'chest'), ('upperarm_R', 'shoulder_R'), ('forearm_R', 'upperarm_R'), ('hand_R', 'forearm_R'),
    ('thigh_L', 'hips'), ('shin_L', 'thigh_L'), ('foot_L', 'shin_L'),
    ('thigh_R', 'hips'), ('shin_R', 'thigh_R'), ('foot_R', 'shin_R'),
]
PARENT = dict(BONES)
NAMES = [b for b, _ in BONES]
SIDES = (('L', 1.0), ('R', -1.0))

HIP_X, KNEE_U, ANKLE_U, HIP_U = 0.16, 0.46, 0.12, 0.80


def skeleton(sw=0.32, neck_u=1.50, chest_u=1.22):
    """Rest head positions (armature space). sw = shoulder joint half-width (arm placement).
    The leg chain and hips are identical for every character (clips translate the hips)."""
    p = {'root': C(0, 0, 0), 'hips': C(0, 0, 0.86), 'spine': C(0, 0, 0.98), 'chest': C(0, 0, chest_u),
         'neck': C(0, 0, neck_u), 'head': C(0, 0, neck_u + 0.10)}
    for s, k in SIDES:
        p['shoulder_' + s] = C(k * 0.10, 0, 1.42)
        p['upperarm_' + s] = C(k * sw, 0, 1.38)
        p['forearm_' + s] = C(k * (sw + 0.05), -0.015, 1.08)
        p['hand_' + s] = C(k * (sw + 0.08), 0.02, 0.76)  # palm centre: the attach point
        p['thigh_' + s] = C(k * HIP_X, 0, HIP_U)
        p['shin_' + s] = C(k * HIP_X, 0.012, KNEE_U)
        p['foot_' + s] = C(k * HIP_X, 0, ANKLE_U)
    return p


# ---------------------------------------------------------------------------- tracks
class Tr:
    """Key track: [(t, value) | (t, value, 'flat'|'lin')]. Cubic Hermite with Catmull-Rom tangents;
    'flat' keys (and the ends of non-looping tracks) get zero tangents = ease in/out.
    loop=True wraps (last key must equal the first, at t = duration)."""

    def __init__(self, keys, loop=False):
        self.k = [(k[0], tuple(k[1]) if isinstance(k[1], (tuple, list)) else (k[1],),
                   k[2] if len(k) > 2 else '') for k in keys]
        self.loop = loop
        self.scalar = not isinstance(keys[0][1], (tuple, list))

    def _tan(self, i):
        k = self.k
        n = len(k)
        if k[i][2] == 'flat':
            return [0.0] * len(k[i][1])
        if i == 0 or i == n - 1:
            if not self.loop:
                return [0.0] * len(k[i][1])
            T = k[-1][0] - k[0][0]
            a, b = k[-2], k[1]
            dt = (k[-1][0] - a[0]) + (b[0] - k[0][0])
            return [(bv - av) / dt for av, bv in zip(a[1], b[1])]
        a, b = k[i - 1], k[i + 1]
        return [(bv - av) / (b[0] - a[0]) for av, bv in zip(a[1], b[1])]

    def __call__(self, t):
        k = self.k
        if self.loop:
            T = k[-1][0] - k[0][0]
            t = k[0][0] + (t - k[0][0]) % T
        if t <= k[0][0]:
            v = k[0][1]
        elif t >= k[-1][0]:
            v = k[-1][1]
        else:
            i = max(j for j in range(len(k) - 1) if k[j][0] <= t)
            (t0, p0, _), (t1, p1, m1) = k[i], k[i + 1]
            h = t1 - t0
            s = (t - t0) / h
            if m1 == 'lin':
                v = tuple(a + (b - a) * s for a, b in zip(p0, p1))
            else:
                m0, mm1 = self._tan(i), self._tan(i + 1)
                h00, h10, h01, h11 = 2 * s ** 3 - 3 * s ** 2 + 1, s ** 3 - 2 * s ** 2 + s, -2 * s ** 3 + 3 * s ** 2, s ** 3 - s ** 2
                v = tuple(h00 * a + h10 * h * ma + h01 * b + h11 * h * mb for a, b, ma, mb in zip(p0, p1, m0, mm1))
        return v[0] if self.scalar else v


def const(v):
    return lambda t: v


def wave(period, amp, phase=0.0, base=0.0):
    return lambda t: base + amp * math.sin(2 * math.pi * (t / period + phase))


# ---------------------------------------------------------------------------- math
def qe(pitch=0.0, roll=0.0, yaw=0.0):
    """Body rotation in character terms (degrees): pitch + = bow forward, roll + = lean to own left,
    yaw + = turn to own left. Armature axes: pitch about +X, roll about +Y, yaw about +Z."""
    return Euler((math.radians(pitch), math.radians(roll), math.radians(yaw)), 'XYZ').to_quaternion()


def frame(d, pole):
    d = d.normalized()
    u = (pole - d * pole.dot(d))
    if u.length < 1e-6:
        u = Vector((0, 0, 1)) - d * d.z
    u.normalize()
    w = d.cross(u)
    return Matrix((u, d, w)).transposed()  # columns u, d, w


def aim(rest_dir, rest_pole, new_dir, new_pole):
    """Rotation mapping the rest (dir, pole) frame onto the new one."""
    return (frame(new_dir, new_pole) @ frame(rest_dir, rest_pole).transposed()).to_quaternion()


def two_bone(A, L1, L2, T, pole):
    """Joint position for a 2-bone chain from A toward T, bending toward pole."""
    d = T - A
    dist = d.length
    dist = max(1e-4, min(dist, (L1 + L2) * 0.9995))
    dn = d.normalized()
    a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, L1 * L1 - a * a))
    pp = pole - dn * pole.dot(dn)
    pp = pp.normalized() if pp.length > 1e-6 else Vector((0, -1, 0))
    return A + dn * a + pp * h, A + dn * dist


# ---------------------------------------------------------------------------- pose spec
REST = skeleton()
ARM_POLE = C(0.0, -1.0, -0.15)  # elbows point back
LEG_POLE = C(0.0, 1.0, 0.0)     # knees point forward


def rest_hand(k):
    """Palm rest position relative to the chest joint (chest space)."""
    return REST['hand_' + ('L' if k > 0 else 'R')] - REST['chest']


class Pose:
    """One frame of authored channels. Angles in degrees; positions as C(l, f, u)."""

    def __init__(self):
        self.hips_loc = C(0, 0, -0.02)
        self.hips = (0, 0, 0)
        self.spine = (0, 0, 0)
        self.chest = (0, 0, 0)
        self.neck = (0, 0, 0)
        self.head = (0, 0, 0)
        self.hand = {'L': rest_hand(1), 'R': rest_hand(-1)}           # chest space
        self.elbow = {'L': C(0.35, -1, -0.2), 'R': C(-0.35, -1, -0.2)}  # chest space
        self.wrist = {'L': (0, 0, 0), 'R': (0, 0, 0)}                 # local Euler (pitch, roll, yaw)
        self.shrug = {'L': 0.0, 'R': 0.0}
        self.foot = {'L': C(0.17, 0, ANKLE_U), 'R': C(-0.17, 0, ANKLE_U)}  # root space ankle targets
        self.foot_rot = {'L': (0, 0, 0), 'R': (0, 0, 0)}               # world Euler (pitch + = toes down)
        self.knee = {'L': C(0.12, 1, 0), 'R': C(-0.12, 1, 0)}


def solve(P, sk=REST):
    """Pose -> {bone: (local quaternion, local translation offset)} on skeleton sk."""
    out = {b: Quaternion() for b in NAMES}
    W = {'root': (Matrix.Identity(3), Vector((0, 0, 0)))}

    def place(b, q):
        Rp, Pp = W[PARENT[b]]
        off = sk[b] - sk[PARENT[b]]
        if b == 'hips':
            off = off + P.hips_loc
        R = Rp @ q.to_matrix()
        W[b] = (R, Pp + Rp @ off)
        out[b] = q

    place('hips', qe(*P.hips))
    place('spine', qe(*P.spine))
    place('chest', qe(*P.chest))
    place('neck', qe(*P.neck))
    place('head', qe(*P.head))
    Rc, Pc = W['chest']
    for s, k in SIDES:
        # shoulder shrug: raises the outer end (rotation about the forward axis)
        place('shoulder_' + s, qe(roll=-k * P.shrug[s]))
        Rs, Ps = W['shoulder_' + s]
        A = Ps + Rs @ (sk['upperarm_' + s] - sk['shoulder_' + s])
        L1 = (sk['forearm_' + s] - sk['upperarm_' + s]).length
        L2 = (sk['hand_' + s] - sk['forearm_' + s]).length
        T = Pc + Rc @ P.hand[s]
        pole = Rc @ P.elbow[s]
        E, Tr_ = two_bone(A, L1, L2, T, pole)
        rp = ARM_POLE
        Rua = aim(sk['forearm_' + s] - sk['upperarm_' + s], rp, E - A, pole).to_matrix()
        out['upperarm_' + s] = (Rs.transposed() @ Rua).to_quaternion()
        W['upperarm_' + s] = (Rua, A)
        Rfa = aim(sk['hand_' + s] - sk['forearm_' + s], rp, Tr_ - E, pole).to_matrix()
        out['forearm_' + s] = (Rua.transposed() @ Rfa).to_quaternion()
        W['forearm_' + s] = (Rfa, E)
        out['hand_' + s] = qe(*P.wrist[s])
        W['hand_' + s] = (Rfa @ out['hand_' + s].to_matrix(), Tr_)
    Rh, Ph = W['hips']
    for s, k in SIDES:
        A = Ph + Rh @ (sk['thigh_' + s] - sk['hips'])
        L1 = (sk['shin_' + s] - sk['thigh_' + s]).length
        L2 = (sk['foot_' + s] - sk['shin_' + s]).length
        T = P.foot[s]
        pole = P.knee[s]
        K, Ta = two_bone(A, L1, L2, T, pole)
        Rth = aim(sk['shin_' + s] - sk['thigh_' + s], LEG_POLE, K - A, pole).to_matrix()
        out['thigh_' + s] = (Rh.transposed() @ Rth).to_quaternion()
        Rsh = aim(sk['foot_' + s] - sk['shin_' + s], LEG_POLE, Ta - K, pole).to_matrix()
        out['shin_' + s] = (Rth.transposed() @ Rsh).to_quaternion()
        Rf = qe(-P.foot_rot[s][0], P.foot_rot[s][1], P.foot_rot[s][2]).to_matrix()
        out['foot_' + s] = (Rsh.transposed() @ Rf).to_quaternion()
    return out, P.hips_loc.copy()


# ---------------------------------------------------------------------------- clips
CLIPS = {}


def clip(name, dur, loop=False):
    def deco(fn):
        CLIPS[name] = (dur, loop, fn)
        return fn
    return deco


def hold_arms(P, k_out=0.0, lift=0.0, fwd=0.0):
    for s, k in SIDES:
        P.hand[s] = rest_hand(k) + C(k * k_out, fwd, lift)


TAU = 2 * math.pi


def idle_base(P, t, T, amp=1.0, phase=0.0):
    """Weight shift over planted feet + breathing; loops with period T."""
    a = TAU * (t / T + phase)
    sway = math.sin(a)
    P.hips_loc = C(0.035 * amp * sway, 0.004 * math.sin(2 * a), -0.03 - 0.008 * amp * abs(sway))
    P.hips = (0, -2.2 * amp * sway, 2.0 * amp * math.sin(a + 0.6))
    br = math.sin(2 * a)  # two breaths per loop
    P.spine = (1.0 + 1.0 * br, 2.6 * amp * sway, -1.2 * amp * math.sin(a + 0.6))
    P.chest = (-1.2 * br, 0.6 * amp * math.sin(a - 0.5), 0)
    P.neck = (0.6 * br, -1.0 * amp * math.sin(a - 0.8), 0)
    P.head = (2.0 - 1.0 * br, -1.5 * amp * math.sin(a - 1.2), 7.0 * amp * math.sin(a + 1.3))
    for s, k in SIDES:
        lag = math.sin(a - 0.9)
        P.hand[s] = rest_hand(k) + C(k * 0.015 - 0.012 * lag, 0.03 + 0.012 * math.sin(2 * a + k), 0.02 + 0.008 * br)
        P.shrug[s] = 1.5 * br
        P.wrist[s] = (6, 0, k * -4)


@clip('idle', 3.0, loop=True)
def c_idle(t):
    P = Pose()
    idle_base(P, t, 3.0)
    return P


def walk_lower(P, t, T=0.72):
    """Walk legs, feet and hips (shared by `walk` and `w_carry_walk`, so both have the same stride and phase:
    t = 0 is the left foot at its front contact)."""
    p = t / T
    stance = 0.56
    step = 0.16
    for s, k in SIDES:
        ph = (p + (0.0 if s == 'L' else 0.5)) % 1.0
        if ph < stance:
            q = ph / stance
            f = step - 2 * step * q
            lift = 0.0
            heel = 22 * max(0.0, (q - 0.72) / 0.28) ** 1.5      # heel peels off late in stance
            toe = -10 * max(0.0, 1 - q / 0.12)                   # heel strike: toes up
            pitch = heel + toe
        else:
            q = (ph - stance) / (1 - stance)
            e = q * q * (3 - 2 * q)
            f = -step + 2 * step * e
            lift = 0.11 * math.sin(math.pi * min(1.0, q * 1.08)) ** 1.2
            pitch = 22 * (1 - q) ** 2 - 10 * q ** 3
        P.foot[s] = C(k * 0.16, f, ANKLE_U + lift + 0.035 * max(0.0, pitch) / 22)
        P.foot_rot[s] = (pitch, 0, 0)
    a = TAU * p
    P.hips_loc = C(0.022 * math.sin(a), 0.0, -0.028 - 0.016 * math.cos(2 * a))
    P.hips = (3, -2.5 * math.sin(a), -8 * math.cos(a))
    return a


@clip('walk', 0.72, loop=True)
def c_walk(t):
    """In place. Planted foot slides back at WALK_SPEED: move the root forward at that speed."""
    P = Pose()
    a = walk_lower(P, t)
    P.spine = (4 + 1.0 * math.cos(2 * a), 2.0 * math.sin(a), 4 * math.cos(a))
    P.chest = (1, 0.8 * math.sin(a), 6 * math.cos(a))
    P.neck = (-2, 0, -1 * math.cos(a))
    P.head = (-3 - 1.5 * math.cos(2 * a + 0.6), -1.0 * math.sin(a), -2 * math.cos(a))
    for s, k in SIDES:
        sw = math.cos(a - 0.35) * (-k)  # right arm forward when the left leg is forward
        P.hand[s] = rest_hand(k) + C(k * -0.01, 0.06 + 0.17 * sw, 0.05 + 0.06 * max(0.0, sw) ** 2 - 0.01 * sw)
        P.elbow[s] = C(k * 0.4, -1, -0.3)
        P.wrist[s] = (8 + 6 * sw, 0, k * -6)
    return P


WALK_SPEED = 2 * 0.16 / (0.72 * 0.56)  # u/s of the planted foot (= root speed for no sliding)


def blend_idle(P, t, T=3.0):
    """Base for one-shots: the idle pose at t=0 so clips start where idle is."""
    idle_base(P, 0.0, T)


@clip('receive', 0.6)
def c_receive(t):
    P = Pose()
    blend_idle(P, t)
    # (time, lean pitch, hips f, R hand chest-space, L hand chest-space, head pitch)
    lean = Tr([(0, 1.0), (0.08, -3.0), (0.27, 13.0), (0.36, 11.0), (0.5, -4.0), (0.6, 0.0)])
    hf = Tr([(0, 0.0), (0.08, -0.02), (0.27, 0.035), (0.36, 0.03), (0.5, -0.015), (0.6, 0.0)])
    head = Tr([(0, 1.0), (0.08, -4.0), (0.27, 10.0), (0.38, 8.0), (0.5, -6.0), (0.6, -2.0)])
    rh = Tr([(0, tuple(rest_hand(-1) + C(0, 0.03, 0.02))), (0.08, tuple(C(-0.36, -0.06, -0.40))),
             (0.27, tuple(C(-0.11, 0.60, 0.34))), (0.34, tuple(C(-0.10, 0.58, 0.32))),
             (0.48, tuple(C(-0.07, 0.36, 0.02))), (0.6, tuple(C(-0.08, 0.34, 0.05)))])
    lh = Tr([(0, tuple(rest_hand(1) + C(0, 0.03, 0.02))), (0.08, tuple(C(0.37, -0.05, -0.41))),
             (0.29, tuple(C(0.13, 0.56, 0.28))), (0.36, tuple(C(0.12, 0.54, 0.27))),
             (0.5, tuple(C(0.10, 0.32, -0.08))), (0.6, tuple(C(0.10, 0.31, -0.06)))])
    P.spine = (lean(t) * 0.6, P.spine[1], P.spine[2])
    P.chest = (lean(t) * 0.5, 0, 0)
    P.head = (head(t), 0, 0)
    P.neck = (head(t) * 0.3, 0, 0)
    P.hips_loc = P.hips_loc + C(0, hf(t), -0.012 * max(0.0, lean(t)) / 13)
    P.hand['R'] = Vector(rh(t))
    P.hand['L'] = Vector(lh(t))
    for s, k in SIDES:
        P.elbow[s] = C(k * 0.8, -1, -0.6)
        P.wrist[s] = (Tr([(0, 6), (0.27, -20), (0.36, -10), (0.6, 10)])(t), 0, 0)
    return P


@clip('cheer', 1.0)
def c_cheer(t):
    P = Pose()
    blend_idle(P, t)
    # hips height: crouch (anticipation) -> launch -> apex -> land squash -> rebound -> settle
    hu = Tr([(0, -0.03), (0.17, -0.17, 'flat'), (0.30, 0.10), (0.42, 0.25, 'flat'), (0.56, 0.02),
             (0.64, -0.13, 'flat'), (0.78, 0.0), (0.88, -0.045), (1.0, -0.03)])
    lean = Tr([(0, 1.0), (0.17, 14.0, 'flat'), (0.32, -6.0), (0.44, -8.0), (0.64, 9.0), (0.8, -2.0), (1.0, 1.0)])
    head = Tr([(0, 2.0), (0.17, 10.0), (0.33, -9.0), (0.46, -11.0), (0.64, 5.0), (0.8, -5.0), (1.0, 2.0)])
    up = Tr([(0, 0.0), (0.17, -0.25, 'flat'), (0.36, 1.08), (0.46, 1.0), (0.62, 0.88), (0.72, 1.06, 'flat'),
             (0.9, 0.55), (1.0, 0.0)])
    u = hu(t)
    P.hips_loc = C(0, 0.0, u)
    P.hips = (lean(t) * 0.4, 0, 0)
    P.spine = (lean(t) * 0.5, 0, 0)
    P.chest = (lean(t) * 0.35, 0, 0)
    P.neck = (head(t) * 0.35, 0, 0)
    P.head = (head(t) * 0.65, Tr([(0, 0), (0.46, 6), (0.72, -5), (1.0, 0)])(t), 0)
    # feet: planted until the legs can't reach, then hang with pointed toes; a small tuck at the apex
    air = Tr([(0, 0.0), (0.30, 0.0), (0.42, 0.20, 'flat'), (0.56, 0.0), (1.0, 0.0)])(t)
    for s, k in SIDES:
        hip_u = HIP_U + u
        reach = 0.672
        a_u = max(ANKLE_U, hip_u - reach + air * 0.5)
        P.foot[s] = C(k * 0.17, 0.02 if a_u > ANKLE_U + 0.005 else 0.0, a_u)
        P.foot_rot[s] = (min(35.0, (a_u - ANKLE_U) * 220), 0, 0)
        P.knee[s] = C(k * 0.3, 1, 0)
        e = up(t)
        # arms: down/back at the crouch (e < 0), a high V at e = 1 (fist pump overshoot > 1)
        if e < 0:
            P.hand[s] = rest_hand(k) + C(k * 0.06 * -e * 4, -0.18 * -e * 4, 0.0)
        else:
            P.hand[s] = rest_hand(k).lerp(C(k * 0.70, 0.16, 0.60), min(e, 1.0)) + C(k * 0.4, 0, 0.9) * max(0.0, e - 1)
        P.elbow[s] = C(k * 1.0, -0.4, -0.5 + 0.3 * max(0.0, e))
        P.shrug[s] = 14 * max(0.0, e)
        P.wrist[s] = (-10 * max(0.0, e), 0, 0)
    return P


@clip('pay', 0.6)
def c_pay(t):
    P = Pose()
    blend_idle(P, t)
    lean = Tr([(0, 1.0), (0.1, -2.0), (0.3, 9.0), (0.42, 7.0), (0.6, 1.0)])
    head = Tr([(0, 1.0), (0.1, 6.0), (0.28, 2.0), (0.36, 9.0), (0.44, -3.0), (0.6, 1.0)])
    rh = Tr([(0, tuple(rest_hand(-1) + C(0, 0.03, 0.02))), (0.1, tuple(C(-0.40, -0.08, -0.34))),
             (0.3, tuple(C(-0.12, 0.60, 0.34))), (0.38, tuple(C(-0.11, 0.63, 0.33))),
             (0.46, tuple(C(-0.14, 0.54, 0.28))), (0.6, tuple(C(-0.30, 0.20, -0.20)))])
    P.spine = (lean(t) * 0.6, P.spine[1], Tr([(0, 0), (0.3, -6), (0.6, 0)])(t))
    P.chest = (lean(t) * 0.4, 0, Tr([(0, 0), (0.3, -5), (0.6, 0)])(t))
    P.head = (head(t), 0, Tr([(0, 0), (0.3, 5), (0.6, 0)])(t))
    P.hips_loc = P.hips_loc + C(0, Tr([(0, 0), (0.3, 0.03), (0.6, 0)])(t), 0)
    P.hand['R'] = Vector(rh(t))
    P.elbow['R'] = C(-0.9, -1, -0.5)
    P.wrist['R'] = (Tr([(0, 6), (0.1, 20), (0.3, -15), (0.38, -25), (0.46, -8), (0.6, 4)])(t), 0, 0)
    P.hand['L'] = rest_hand(1) + C(0.0, 0.05, 0.03)
    return P


# ---------------------------------------------------------------------------- worker clips
def w_rest(P, t, T=3.2):
    idle_base(P, t, T, amp=0.7, phase=0.0)
    for s, k in SIDES:  # hands loosely together in front of the belly
        P.hand[s] = C(k * 0.07, 0.26, -0.24) + C(0, 0.01 * math.sin(TAU * t / T * 2), 0.01 * math.sin(TAU * t / T * 2))
        P.elbow[s] = C(k * 1.0, -1, -0.2)
        P.wrist[s] = (-30, k * -12, k * 30)


@clip('w_idle', 3.2, loop=True)
def c_w_idle(t):
    P = Pose()
    w_rest(P, t)
    a = TAU * t / 3.2
    P.head = (P.head[0] + 3 * math.sin(2 * a), P.head[1] + 4 * math.sin(a + 2), 10 * math.sin(a + 1.0))
    return P


@clip('w_serve', 0.6)
def c_w_serve(t):
    P = Pose()
    w_rest(P, 0.0)
    lean = Tr([(0, 1.0), (0.12, -4.0), (0.32, 12.0), (0.42, 10.0), (0.6, 1.0)])
    head = Tr([(0, 2.0), (0.12, -3.0), (0.32, 10.0), (0.42, 4.0), (0.6, 2.0)])
    P.spine = (lean(t) * 0.6, 0, 0)
    P.chest = (lean(t) * 0.45, 0, 0)
    P.head = (head(t), Tr([(0, 0), (0.32, -5), (0.6, 0)])(t), 0)
    P.hips_loc = P.hips_loc + C(0, Tr([(0, 0), (0.12, -0.02), (0.32, 0.035), (0.6, 0)])(t), 0)
    for s, k in SIDES:
        h = Tr([(0, tuple(C(k * 0.07, 0.26, -0.24))), (0.12, tuple(C(k * 0.10, 0.22, 0.02))),
                (0.32, tuple(C(k * 0.12, 0.66, 0.18))), (0.42, tuple(C(k * 0.15, 0.62, 0.22))),
                (0.6, tuple(C(k * 0.07, 0.26, -0.24)))])
        P.hand[s] = Vector(h(t))
        P.elbow[s] = C(k * 1.0, -1, -0.4)
        P.wrist[s] = (Tr([(0, -30), (0.12, -40), (0.32, -55), (0.42, -25), (0.6, -30)])(t), k * -12,
                      Tr([(0, k * 30), (0.32, k * 40), (0.6, k * 30)])(t))
    return P


@clip('w_present', 0.8)
def c_w_present(t):
    """'Ta-da': gather, then open both arms forward/up with palms up; ends held in the open pose."""
    P = Pose()
    w_rest(P, 0.0)
    lean = Tr([(0, 1.0), (0.18, 8.0, 'flat'), (0.40, -7.0), (0.52, -9.0), (0.8, -6.0)])
    hu = Tr([(0, -0.03), (0.18, -0.08, 'flat'), (0.40, -0.005), (0.52, -0.015), (0.8, -0.02)])
    head = Tr([(0, 2.0), (0.18, 9.0), (0.40, -8.0), (0.52, -10.0), (0.8, -7.0)])
    tilt = Tr([(0, 0), (0.18, 0), (0.42, 9.0), (0.56, 7.0), (0.8, 8.0)])
    P.hips_loc = C(0, 0, hu(t))
    P.hips = (0, 0, 0)
    P.spine = (lean(t) * 0.55, 0, 0)
    P.chest = (lean(t) * 0.45, 0, 0)
    P.neck = (head(t) * 0.3, 0, 0)
    P.head = (head(t) * 0.7, tilt(t), 0)
    for s, k in SIDES:
        h = Tr([(0, tuple(C(k * 0.07, 0.26, -0.24))), (0.18, tuple(C(k * 0.06, 0.24, 0.02))),
                (0.40, tuple(C(k * 0.60, 0.40, 0.26))), (0.52, tuple(C(k * 0.66, 0.42, 0.34))),
                (0.8, tuple(C(k * 0.62, 0.40, 0.29)))])
        P.hand[s] = Vector(h(t))
        P.elbow[s] = C(k * 0.6, -1, -0.8)
        P.shrug[s] = Tr([(0, 0), (0.18, 4), (0.4, 8), (0.8, 6)])(t)
        P.wrist[s] = (Tr([(0, -30), (0.18, -50), (0.4, -10), (0.8, -12)])(t), 0,
                      Tr([(0, k * 30), (0.18, k * 30), (0.4, k * -70), (0.8, k * -65)])(t))
    for s, k in SIDES:  # rise onto the toes a touch at the burst (feet stay put)
        P.foot_rot[s] = (Tr([(0, 0), (0.4, 0), (0.5, 0), (0.8, 0)])(t), 0, 0)
    return P


@clip('w_wave', 1.2, loop=True)
def c_w_wave(t):
    """Right hand high, waving twice per loop; left hand stays at the belly."""
    P = Pose()
    w_rest(P, t, T=1.2)
    a = TAU * t / 1.2
    P.hips_loc = C(-0.02 + 0.012 * math.sin(a), 0, -0.03)
    P.hips = (0, 1.5 * math.sin(a), 0)
    P.spine = (0, 3.0 + 1.5 * math.sin(a), -4)
    P.chest = (-2, 1.5 * math.sin(a), -3)
    P.head = (-2, 6 + 3 * math.sin(a - 0.7), 6)
    w = math.sin(2 * a)
    P.hand['R'] = C(-0.64 + 0.12 * w, 0.2, 0.56 + 0.04 * abs(w))
    P.elbow['R'] = C(-1.0, 0.0, -0.8)
    P.shrug['R'] = 12
    P.wrist['R'] = (-8, -18 * math.sin(2 * a - 0.8), 80)
    P.hand['L'] = C(0.07, 0.26, -0.24)
    return P


# ---------------------------------------------------------------------------- carrying (workers)
# A stack of product boxes held in front of the chest (rig units; at the empire wrapper scale 0.68 a box of
# 0.45 x 0.30 x 0.36 m is 0.66 x 0.44 x 0.53 u). Hands (palm centres) and the stack anchor `<id>_carry` (centre of
# the bottom box) are both in chest space, so the stack rides with the chest and the hands stay under it. The back of
# the stack is clear of every head (front <= 0.47 u) except the factory hard-hat brim (0.65 u).
CARRY_BOX = (0.66, 0.44, 0.53)
CARRY_BASE = C(0.0, 0.78, 0.19)          # bottom box centre, chest space (rest)
CARRY_HAND = C(0.27, 0.56, -0.12)        # left palm centre, chest space (right = mirrored)
CARRY_LEAN = (-2.0, -4.0)                # spine / chest pitch (deg, -: back) on top of the clip's own


def carry_hold(P, dip=0.0):
    for s, k in SIDES:
        P.hand[s] = C(k * CARRY_HAND.x, -CARRY_HAND.y, CARRY_HAND.z - dip)
        P.elbow[s] = C(k * 0.9, -1, -0.7)
        P.wrist[s] = (-25, k * 20, k * -10)
        P.shrug[s] = 3.0


@clip('w_carry_walk', 0.72, loop=True)
def c_w_carry_walk(t):
    """`walk` legs / hips / timing (same WALK_SPEED, same phase) with the box-stack hold: no arm swing, the chest
    twist cancelled, a slight backward lean."""
    P = Pose()
    a = walk_lower(P, t)
    P.spine = (4 + CARRY_LEAN[0] + 1.0 * math.cos(2 * a), 2.0 * math.sin(a), 5 * math.cos(a))
    P.chest = (-3 + CARRY_LEAN[1], 0.8 * math.sin(a), 3 * math.cos(a))
    P.neck = (2, 0, 0)
    P.head = (-2 - 1.0 * math.cos(2 * a + 0.6), -1.0 * math.sin(a), 0)
    carry_hold(P)
    return P


@clip('w_carry_idle', 3.2, loop=True)
def c_w_carry_idle(t):
    """Standing with the stack (w_idle weight shift + breathing, arms holding, chest leaned back, small look)."""
    P = Pose()
    idle_base(P, t, 3.2, amp=0.7)
    a = TAU * t / 3.2
    P.spine = (CARRY_LEAN[0] + P.spine[0] - 1.0, P.spine[1], P.spine[2])
    P.chest = (CARRY_LEAN[1] + P.chest[0], P.chest[1], 0)
    P.neck = (2 + P.neck[0], P.neck[1], 0)
    P.head = (-1 + P.head[0] - 2.0, P.head[1], 5.0 * math.sin(a + 1.0))
    carry_hold(P)
    return P


def sample(name, sk=REST):
    """-> (duration, loop, frames[{bone: quat}], hips_loc[]) sampled at FPS (last frame = duration)."""
    dur, loop, fn = CLIPS[name]
    n = int(round(dur * FPS))
    frames, locs = [], []
    prev = None
    for i in range(n + 1):
        t = min(dur, i / FPS)
        q, loc = solve(fn(t), sk)
        if prev:
            for b in NAMES:
                if q[b].dot(prev[b]) < 0:
                    q[b].negate()
        frames.append(q)
        locs.append(loc)
        prev = q
    if loop:  # exact seam
        frames[-1] = {b: frames[0][b].copy() for b in NAMES}
        locs[-1] = locs[0].copy()
    return dur, loop, frames, locs
