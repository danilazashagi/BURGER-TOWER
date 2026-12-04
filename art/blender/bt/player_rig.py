"""Burger Town player: clips on the shared people skeleton (bt/people_rig.py: same 20 bones, identity rest).

Clips are authored like people_rig (Pose channels -> IK solve -> local quaternions + a hips offset).
Loops are in place; root speeds are given in rig units per second (multiply by the wrapper scale for
metres). Walk and run share the phase convention: phase 0 = the LEFT foot touches down in front, so
the runtime can crossfade them with synced normalized time.
"""
import math

from mathutils import Vector

from . import people_rig as R
from .people_rig import ANKLE_U, C, HIP_U, SIDES, TAU, Pose, Tr, solve

FPS = 30
CLIP_FPS = {'walk': 60, 'run': 60}  # fast cycles get 60 fps samples (linear interpolation)
SK = R.skeleton(sw=0.33)
CLIPS = {}


def clip(name, dur, loop=False):
    def deco(fn):
        CLIPS[name] = (dur, loop, fn)
        return fn
    return deco


def rest_hand(k):
    return SK['hand_' + ('L' if k > 0 else 'R')] - SK['chest']


def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


# ---------------------------------------------------------------------------- idle
IDLE_T = 4.0
LOOK = Tr([(0, 0.0), (0.55, 0.0), (0.95, 26.0), (1.6, 22.0), (2.0, 0.0), (2.45, -20.0), (3.05, -17.0),
           (3.45, 0.0), (4.0, 0.0)], loop=True)


def idle_pose(P, t):
    """Lively idle: weight shift over planted feet, 3 breaths, a toy bounce, a look left and right."""
    a = TAU * t / IDLE_T
    sway = math.sin(a)
    br = math.sin(3 * a)
    bob = 0.5 - 0.5 * math.cos(2 * a)
    P.hips_loc = C(0.032 * sway, 0.004 * math.sin(2 * a), -0.03 - 0.012 * sway * sway - 0.01 * bob)
    P.hips = (0, -2.4 * sway, 2.0 * math.sin(a + 0.6))
    look = LOOK(t)
    P.spine = (1.5 + 1.2 * br, 2.8 * sway, -1.2 * math.sin(a + 0.6) + look * 0.12)
    P.chest = (-1.6 * br, 0.6 * math.sin(a - 0.5), look * 0.18)
    P.neck = (0.8 * br, -1.0 * math.sin(a - 0.8), look * 0.25)
    P.head = (1.5 - 1.2 * br + 2.0 * bob, -1.5 * math.sin(a - 1.2) + look * 0.12, look * 0.55)
    for s, k in SIDES:
        lag = math.sin(a - 0.9)
        P.hand[s] = rest_hand(k) + C(k * 0.02 - 0.012 * lag, 0.04 + 0.012 * math.sin(2 * a + k), 0.03 + 0.01 * br)
        P.shrug[s] = 1.8 * br
        P.wrist[s] = (8, 0, k * -6)
        P.elbow[s] = C(k * 0.4, -1, -0.2)


@clip('idle', IDLE_T, loop=True)
def c_idle(t):
    P = Pose()
    idle_pose(P, t)
    return P


def base(P):
    idle_pose(P, 0.0)


# ---------------------------------------------------------------------------- gaits
WALK_T, WALK_STANCE, WALK_A = 0.5, 0.54, 0.21
RUN_T, RUN_STANCE, RUN_A = 1 / 3, 0.19, 0.28
WALK_SPEED = 2 * WALK_A / (WALK_T * WALK_STANCE)  # rig u/s of the planted foot = root speed (no sliding)
RUN_SPEED = 2 * RUN_A / (RUN_T * RUN_STANCE)


@clip('walk', WALK_T, loop=True)
def c_walk(t):
    """Brisk toy walk, in place. Phase 0 = left heel strike."""
    T, st, A = WALK_T, WALK_STANCE, WALK_A
    P = Pose()
    p = t / T
    for s, k in SIDES:
        ph = (p + (0.0 if s == 'L' else 0.5)) % 1.0
        if ph < st:
            q = ph / st
            f = A - 2 * A * q
            lift = 0.0
            pitch = 24 * max(0.0, (q - 0.7) / 0.3) ** 1.5 - 12 * max(0.0, 1 - q / 0.14)
        else:
            q = (ph - st) / (1 - st)
            e = q * q * (3 - 2 * q)
            f = -A + 2 * A * e
            lift = 0.13 * math.sin(math.pi * min(1.0, q * 1.08)) ** 1.2
            pitch = 26 * (1 - q) ** 2 - 12 * q ** 3
        P.foot[s] = C(k * 0.155, f + 0.01, ANKLE_U + lift + 0.04 * max(0.0, pitch) / 24)
        P.foot_rot[s] = (pitch, 0, 0)
        P.knee[s] = C(k * 0.1, 1, 0)
    a = TAU * p
    P.hips_loc = C(0.022 * math.sin(a), 0.01, -0.05 - 0.02 * math.cos(2 * a))
    P.hips = (4, -3.0 * math.sin(a), -9 * math.cos(a))
    P.spine = (4 + 1.2 * math.cos(2 * a), 2.4 * math.sin(a), 4.5 * math.cos(a))
    P.chest = (1.5, 1.0 * math.sin(a), 7 * math.cos(a))
    P.neck = (-2, 0, -1.5 * math.cos(a))
    P.head = (-3 - 2.0 * math.cos(2 * a + 0.6), -1.5 * math.sin(a), -2.5 * math.cos(a))
    for s, k in SIDES:
        sw = math.cos(a - 0.35) * (-k)  # right arm forward when the left leg is forward
        P.hand[s] = rest_hand(k) + C(k * 0.0, 0.07 + 0.26 * sw, 0.06 + 0.1 * max(0.0, sw) ** 2 - 0.01 * sw)
        P.elbow[s] = C(k * 0.4, -1, -0.3)
        P.wrist[s] = (8 + 8 * sw, 0, k * -6)
        P.shrug[s] = 2 + 2 * max(0.0, sw)
    return P


@clip('run', RUN_T, loop=True)
def c_run(t):
    """Cartoony sprint, in place: short contacts, a flight phase, heel kicks, pumping bent arms,
    a strong forward lean. Phase 0 = left foot touchdown."""
    T, st, A = RUN_T, RUN_STANCE, RUN_A
    P = Pose()
    p = t / T
    for s, k in SIDES:
        ph = (p + (0.0 if s == 'L' else 0.5)) % 1.0
        if ph < st:
            q = ph / st
            f = A - 2 * A * q
            lift = 0.0
            pitch = 38 * max(0.0, (q - 0.55) / 0.45) ** 1.6 - 10 * max(0.0, 1 - q / 0.3)
            ank = 0.05 * max(0.0, pitch) / 38
        else:
            q = (ph - st) / (1 - st)
            # back + up (heel kick toward the seat), then the knee drives the foot forward
            e = ss((q - 0.18) / 0.74)
            f = -A - 0.07 * math.sin(math.pi * min(1.0, q / 0.42)) + 2 * A * e
            lift = 0.36 * math.sin(math.pi * min(1.0, q / 0.92) ** 0.75) ** 1.2
            pitch = 55 * math.sin(math.pi * min(1.0, q / 0.6)) * (1 - q) + 30 * (1 - q) ** 6 - 12 * ss((q - 0.7) / 0.3)
            ank = 0.0
        P.foot[s] = C(k * 0.14, f - 0.02, ANKLE_U + lift + ank)
        P.foot_rot[s] = (pitch, 0, 0)
        P.knee[s] = C(k * 0.12, 1, -0.1)
    a = TAU * p
    # vertical bounce: low at mid stance, high in flight (twice per cycle)
    hz = -0.085 - 0.035 * math.cos(2 * TAU * (p - st / 2))
    P.hips_loc = C(0.012 * math.sin(a), 0.03, hz)
    P.hips = (10, -3.0 * math.sin(a), -11 * math.cos(a))
    P.spine = (12 + 2.0 * math.cos(2 * TAU * (p - st / 2) + 0.6), 2.0 * math.sin(a), 8 * math.cos(a))
    P.chest = (8, 1.0 * math.sin(a), 10 * math.cos(a))
    P.neck = (-6, 0, -3 * math.cos(a))
    P.head = (-12 - 3.0 * math.cos(2 * TAU * (p - st / 2) + 1.0), -1.5 * math.sin(a), -5 * math.cos(a))
    for s, k in SIDES:
        sw = -k * math.cos(a - 0.25)  # +1 = arm forward
        e = 0.5 + 0.5 * sw
        back = C(k * 0.36, -0.30, -0.36)
        fwd = C(k * 0.17, 0.36, -0.06)
        P.hand[s] = back.lerp(fwd, e) + C(0, 0, 0.06 * math.sin(math.pi * e))
        P.elbow[s] = C(k * 0.45, -1, -0.5)
        P.wrist[s] = (-10 + 25 * e, 0, k * -10)
        P.shrug[s] = 3 + 5 * e
    return P


# ---------------------------------------------------------------------------- one-shots
def env(t, t0, t1, t2, t3):
    """0 before t0, eases to 1 by t1, holds, eases back to 0 from t2 to t3."""
    if t <= t0 or t >= t3:
        return 0.0
    if t < t1:
        return ss((t - t0) / (t1 - t0))
    if t <= t2:
        return 1.0
    return 1 - ss((t - t2) / (t3 - t2))


@clip('cheer', 1.2)
def c_cheer(t):
    """Purchase done: crouch, jump with both arms up in a V, fist-pump shake at the apex, land, settle."""
    P = Pose()
    base(P)
    h0 = P.hips_loc.z
    hu = Tr([(0, h0), (0.16, -0.18, 'flat'), (0.30, 0.10), (0.42, 0.27, 'flat'), (0.56, 0.02),
             (0.64, -0.15, 'flat'), (0.80, 0.0), (0.92, -0.05), (1.2, h0)])
    lean = Tr([(0, 1.5), (0.16, 15.0, 'flat'), (0.32, -7.0), (0.44, -9.0), (0.64, 10.0), (0.82, -2.0), (1.2, 1.5)])
    head = Tr([(0, 1.5), (0.16, 10.0), (0.33, -10.0), (0.46, -13.0), (0.64, 6.0), (0.82, -5.0), (1.2, 1.5)])
    up = Tr([(0, 0.0), (0.16, -0.25, 'flat'), (0.36, 1.08), (0.46, 0.98), (0.54, 1.06), (0.62, 0.9),
             (0.74, 1.04, 'flat'), (0.98, 0.4), (1.2, 0.0)])
    u = hu(t)
    P.hips_loc = C(0, 0.0, u)
    P.hips = (lean(t) * 0.4, 0, 0)
    P.spine = (lean(t) * 0.5, 0, 0)
    P.chest = (lean(t) * 0.35, 0, 0)
    P.neck = (head(t) * 0.35, 0, 0)
    P.head = (head(t) * 0.65, Tr([(0, 0), (0.46, 7), (0.74, -6), (1.2, 0)])(t), 0)
    air = Tr([(0, 0.0), (0.30, 0.0), (0.42, 0.22, 'flat'), (0.56, 0.0), (1.2, 0.0)])(t)
    for s, k in SIDES:
        hip_u = HIP_U + u
        a_u = max(ANKLE_U, hip_u - 0.672 + air * 0.5)
        P.foot[s] = C(k * 0.17, 0.02 if a_u > ANKLE_U + 0.005 else 0.0, a_u)
        P.foot_rot[s] = (min(38.0, (a_u - ANKLE_U) * 220), 0, 0)
        P.knee[s] = C(k * 0.3, 1, 0)
        e = up(t)
        r0 = rest_hand(k) + C(k * 0.02, 0.04, 0.03)
        if e < 0:
            P.hand[s] = r0 + C(k * 0.06 * -e * 4, -0.18 * -e * 4, 0.0)
        else:
            P.hand[s] = r0.lerp(C(k * 0.68, 0.18, 0.62), min(e, 1.0)) + C(k * 0.4, 0, 0.9) * max(0.0, e - 1)
        P.elbow[s] = C(k * 1.0, -0.4, -0.5 + 0.3 * max(0.0, e))
        P.shrug[s] = 15 * max(0.0, e)
        P.wrist[s] = (-12 * max(0.0, e), 0, k * -40 * max(0.0, min(1.0, e)))
    return P


@clip('wave', 1.6)
def c_wave(t):
    """A district opens: right arm up high, three big waves, lean and head tilt, arm back down."""
    P = Pose()
    base(P)
    e = env(t, 0.0, 0.26, 1.24, 1.6)
    w = math.sin(TAU * (t - 0.26) / 0.33) if 0.26 < t < 1.24 else 0.0
    w *= env(t, 0.2, 0.36, 1.12, 1.3)
    P.hips_loc = P.hips_loc + C(-0.025 * e, 0, -0.01 * e)
    P.hips = (P.hips[0], P.hips[1] + 2.0 * e, P.hips[2])
    P.spine = (P.spine[0] - 2 * e, P.spine[1] + 4.0 * e + 1.2 * w * e, P.spine[2] - 5 * e)
    P.chest = (P.chest[0] - 3 * e, P.chest[1] + 2.0 * e, P.chest[2] - 4 * e)
    P.head = (P.head[0] - 4 * e, P.head[1] + 8 * e + 3 * w * e, P.head[2] + 6 * e)
    r0 = Vector(P.hand['R'])
    hi = C(-0.62 + 0.13 * w, 0.22, 0.6 + 0.04 * abs(w))
    P.hand['R'] = r0.lerp(hi, e)
    P.elbow['R'] = P.elbow['R'].lerp(C(-1.0, 0.0, -0.8), e)
    P.shrug['R'] = 14 * e
    P.wrist['R'] = (8 - 16 * e, -22 * w * e, -6 + 86 * e)
    # the free hand swings out a little for balance
    P.hand['L'] = Vector(P.hand['L']) + C(0.06 * e, 0.02 * e, 0.02 * e)
    return P


@clip('step_on_pad', 0.5)
def c_step_on_pad(t):
    """Small anticipation on a build pad: a quick knee dip, look down at the pad, a ready shrug."""
    P = Pose()
    base(P)
    h0 = P.hips_loc.z
    hz = Tr([(0, h0), (0.12, h0 - 0.075, 'flat'), (0.3, h0 + 0.012), (0.5, h0)])(t)
    look = Tr([(0, 0.0), (0.12, 14.0), (0.3, 6.0), (0.5, 0.0)])(t)
    arm = Tr([(0, 0.0), (0.12, 1.0), (0.3, -0.4), (0.5, 0.0)])(t)
    P.hips_loc = C(P.hips_loc.x, P.hips_loc.y, hz)
    P.spine = (P.spine[0] + look * 0.3, P.spine[1], P.spine[2])
    P.neck = (P.neck[0] + look * 0.3, P.neck[1], P.neck[2])
    P.head = (P.head[0] + look * 0.6, P.head[1], P.head[2])
    for s, k in SIDES:
        P.hand[s] = Vector(P.hand[s]) + C(k * 0.06 * arm, 0.04 * arm, 0.03 * arm)
        P.shrug[s] = P.shrug[s] + 8 * max(0.0, -arm) * 2
        P.knee[s] = C(k * 0.25, 1, 0)
    return P


def sample(name, sk=SK):
    """-> (duration, loop, frames[{bone: quat}], hips_loc[]) sampled at CLIP_FPS (last frame = duration)."""
    dur, loop, fn = CLIPS[name]
    fps = CLIP_FPS.get(name, FPS)
    n = int(round(dur * fps))
    frames, locs = [], []
    prev = None
    for i in range(n + 1):
        t = min(dur, i / fps)
        q, loc = solve(fn(t), sk)
        if prev:
            for b in R.NAMES:
                if q[b].dot(prev[b]) < 0:
                    q[b].negate()
        frames.append(q)
        locs.append(loc)
        prev = q
    if loop:
        frames[-1] = {b: frames[0][b].copy() for b in R.NAMES}
        locs[-1] = locs[0].copy()
    return dur, loop, frames, locs
