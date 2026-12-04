"""Burger Factory decor: steel, safety yellow/black, machine blue, robot orange, pipes and gauges."""
import math

from mathutils import Vector
from PIL import ImageDraw

from . import decor_conv as C
from .decor_kit import (INTER, Part, _text, band, bar, bolt, disc, frame_picture, mix, panel, rbox, rivet, rot,
                        top_decal, wall_clock)

SAFETY, MBLUE, ROBOT = '#ffcc1a', '#1f6fe0', '#ff6d00'
STEEL, STEEL_D, INK = '#9aa4ae', '#3d4652', '#24262b'
WALL_X = 30.0
FLOOR = C.FLOOR_Y
CY = C.COUNTER_Y

CONV = C.ConvPal(rail=STEEL_D, cap=SAFETY, panel_c=MBLUE, slot='#15191f', hub='#c9d3de', bolt_c=SAFETY, leg=STEEL_D,
                 rail_cell='metal', cap_cell='satin', panel_cell='gloss', cap_stripes='fa_hazard', motor=ROBOT,
                 motor_cell='gloss', wear='#f4f6f8')
CTR = C.CtrPal(body='#2d3540', top=STEEL, nose=SAFETY, door=MBLUE, handle_c='#d7dee6', kick=INK, back=SAFETY,
               body_cell='metal', top_cell='brushed', nose_cell='satin', door_cell='gloss', plain_top=True,
               back_region='fa_hazard')

GLOW = {'ctrA', 'lamp'}


# ====================================================================== textures
def textures(T):
    def hazard(im, d, W, H, a=SAFETY, b=INK, step=40):
        d.rectangle((0, 0, W, H), fill=a)
        for x in range(-H, W + H, step * 2):
            d.polygon([(x, H), (x + step, H), (x + step + H, 0), (x + H, 0)], fill=b)
    T.poster('fa_hazard', 512, 48, hazard, rough=0.45)
    T.poster('fa_hazard_sq', 128, 128, lambda im, d, W, H: hazard(im, d, W, H, step=36), rough=0.45)

    def tread(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#aab3bd')
        for y in range(0, H, 32):
            for x in range(0, W, 32):
                cx, cy = x + (16 if (y // 32) % 2 else 0) + 8, y + 16
                s = 1 if (y // 32) % 2 else -1
                d.line((cx - 10, cy - 7 * s, cx + 10, cy + 7 * s), fill='#d9dfe5', width=6)
                d.line((cx - 10, cy - 7 * s + 4, cx + 10, cy + 7 * s + 4), fill='#6f7882', width=2)
    T.poster('fa_tread', 128, 128, tread, rough=0.4)
    T.brushed('fa_steel', '#cfd6de', w=128, h=128)

    def stencil(text, bg, fg, sub=None):
        def draw(im, d, W, H):
            d.rectangle((0, 0, W, H), fill=bg)
            d.rectangle((10, 10, W - 10, H - 10), outline=fg, width=6)
            _text(im, text, W / 2, H * (0.42 if sub else 0.5), INTER, W * 0.8, H * 0.42, fg, 0.0)
            if sub:
                _text(im, sub, W / 2, H * 0.78, INTER, W * 0.7, H * 0.16, fg, 0.0)
        return draw
    T.poster('fa_crate_buns', 128, 96, stencil('BUNS', '#d6a565', '#6b3e17', 'LINE 4'), rough=0.8)
    T.poster('fa_crate_up', 128, 96, stencil('THIS SIDE UP', '#d6a565', '#6b3e17'), rough=0.8)
    T.poster('fa_crate_patty', 128, 96, stencil('PATTIES', '#cfa063', '#8e1b18', 'KEEP COLD'), rough=0.8)
    T.label('lb_ketchup_drum', '#e53935', '#ffffff', 'KETCHUP', sub='200 L', band='#ffffff', w=160, h=96)
    T.label('lb_bbq_drum', '#5a2a14', '#ffcc1a', 'BBQ', sub='SAUCE', band=SAFETY, w=160, h=96)
    T.label('lb_oil_drum', MBLUE, '#ffffff', 'OIL', sub='FRYER', band='#ffffff', w=160, h=96)
    T.label('lb_mustard_drum', SAFETY, '#24262b', 'MUSTARD', band=INK, w=160, h=96)

    def gauge(im, d, W, H):
        d.ellipse((4, 4, W - 4, H - 4), fill='#ffffff')
        c = W / 2
        for k in range(9):
            a = math.radians(-135 + k * 33.75)
            d.line((c + W * 0.34 * math.sin(a), c - W * 0.34 * math.cos(a), c + W * 0.42 * math.sin(a),
                    c - W * 0.42 * math.cos(a)), fill=INK if k < 7 else '#e53935', width=5)
        d.arc((W * 0.12, H * 0.12, W * 0.88, H * 0.88), 60, 135, fill='#e53935', width=10)
        d.arc((W * 0.12, H * 0.12, W * 0.88, H * 0.88), -45, 60, fill='#43d35a', width=10)
        a = math.radians(30)
        d.line((c, c, c + W * 0.36 * math.sin(a), c - W * 0.36 * math.cos(a)), fill='#e53935', width=7)
        d.ellipse((c - 10, c - 10, c + 10, c + 10), fill=INK)
    T.poster('fa_gauge', 96, 96, gauge, rough=0.1)

    def screen(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#06281a')
        for k in range(6):  # bar chart + a line graph + header
            h = H * (0.2 + 0.1 * ((k * 37) % 5))
            d.rectangle((W * (0.08 + k * 0.08), H * 0.9 - h, W * (0.13 + k * 0.08), H * 0.9), fill='#3dff9a')
        pts = [(W * (0.58 + i * 0.05), H * (0.7 - 0.4 * abs(math.sin(i * 0.9)))) for i in range(8)]
        d.line(pts, fill='#b6ff3a', width=5)
        d.rectangle((0, 0, W, H * 0.12), fill='#0e4a30')
        _text(im, 'LINE 4  OK', W * 0.3, H * 0.06, INTER, W * 0.5, H * 0.1, '#3dff9a', 0.0)
    T.glow_panel('fa_screen', 128, 80, screen)

    def poster_hat(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#1f6fe0')
        d.rectangle((0, 0, W, H * 0.22), fill='#ffffff')
        _text(im, 'HARD HAT', W / 2, H * 0.11, INTER, W * 0.84, H * 0.16, '#1f6fe0', 0.0)
        d.ellipse((W * 0.18, H * 0.3, W * 0.82, H * 0.78), fill='#ffffff')
        d.pieslice((W * 0.28, H * 0.36, W * 0.72, H * 0.8), 180, 360, fill=SAFETY)  # helmet pictogram
        d.rectangle((W * 0.22, H * 0.57, W * 0.78, H * 0.62), fill=SAFETY)
        _text(im, 'AREA', W / 2, H * 0.88, INTER, W * 0.6, H * 0.14, '#ffffff', 0.0)
    T.poster('fa_poster_hat', 128, 176, poster_hat)

    def poster_days(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#ffffff')
        d.rectangle((0, 0, W, H * 0.12), fill='#43a047')
        _text(im, 'SAFETY BOARD', W / 2, H * 0.06, INTER, W * 0.8, H * 0.08, '#ffffff', 0.0)
        d.rectangle((W * 0.25, H * 0.18, W * 0.75, H * 0.56), fill=INK)
        _text(im, '128', W / 2, H * 0.37, INTER, W * 0.42, H * 0.28, '#ffcc1a', 0.0)
        _text(im, 'DAYS WITHOUT', W / 2, H * 0.66, INTER, W * 0.86, H * 0.08, INK, 0.0)
        _text(im, 'A BURNT PATTY', W / 2, H * 0.78, INTER, W * 0.86, H * 0.08, '#e53935', 0.0)
        T.paste_burger(im, int(W / 2), int(H * 0.9), int(W * 0.2))
    T.poster('fa_poster_days', 176, 224, poster_days)
    T.clock('fa_clock', face='#ffffff', ink=INK, rim=INK)


# ====================================================================== small props
def control_panel(p, x, y, z, yaw):
    """Tilted control console: screen (glow), 4 lit buttons, two dials, a big red mushroom button."""
    R = rot(yaw)
    o = Vector((x, y, z))
    W = lambda vx, vy, vz: tuple(o + R @ Vector((vx, vy, vz)))  # noqa: E731
    rbox(p, 0, 0, 0, 2.6, 1.0, 1.4, '#3a4350', bev=0.08, seg=1, cell='metal', pos=W(0, 0, 0), R=R)
    tilt = R @ rot(0, 26)
    rbox(p, 0, 0, 0, 2.6, 0.22, 1.36, '#2a3039', bev=0.06, seg=1, cell='satin', pos=W(0, 0.98, 0.02), R=tilt)
    # face plate on the tilted top (local frame of the slope)
    top0 = Vector(W(0, 0.98, 0.02))
    T = lambda vx, vz, h=0.0: tuple(top0 + tilt @ Vector((vx, 0.22 + h, vz)))  # noqa: E731
    cols = ['#ff3b30', '#43d35a', SAFETY, '#2f8cff']
    for i, c in enumerate(cols):
        p.cyl(0, 0, 0, 0.11, 0.06, '#1a1d22', seg=8, cell='satin', pos=T(-1.0 + i * 0.3, 0.32), R=tilt)
        p.cyl(0, 0, 0, 0.08, 0.1, c, seg=8, cell='g_red' if i == 0 else 'g_green' if i == 1 else 'g_amber' if i == 2 else 'g_blue',
              mat=1, pos=T(-1.0 + i * 0.3, 0.32), R=tilt, ao=False)
    for vx in (0.45, 0.85):
        p.cyl(0, 0, 0, 0.17, 0.06, '#d7dee6', seg=10, cell='chrome', pos=T(vx, 0.3), R=tilt)
        p.box(0, 0, 0, 0.04, 0.06, 0.15, INK, cell='satin', pos=T(vx, 0.3, 0.05), R=tilt)
    # big red stop button on a yellow collar
    p.cyl(0, 0, 0, 0.2, 0.05, SAFETY, seg=10, cell='satin', pos=T(0.65, -0.3), R=tilt)
    p.lathe([(0, 0), (0.08, 0), (0.08, 0.06), (0.17, 0.1), (0.15, 0.17), (0, 0.19)], 0, 0, 0, '#ff2d24', seg=10,
            cell='gloss', pos=T(0.65, -0.3, 0.05), R=tilt)
    # screen (glow) in a bezel
    p.box(0, 0, 0, 1.24, 0.05, 0.76, '#15191f', cell='satin', pos=T(-0.55, -0.3), R=tilt)
    c = Vector(T(-0.55, -0.3, 0.056))
    ex, ez = tilt @ Vector((1, 0, 0)), tilt @ Vector((0, 0, 1))
    corners = [c - ex * 0.56 + ez * 0.32, c + ex * 0.56 + ez * 0.32, c + ex * 0.56 - ez * 0.32, c - ex * 0.56 - ez * 0.32]
    from .decor_kit import uvq
    uvq(p, [tuple(v) for v in corners], 'fa_screen', mat=1)


def gauge_pipe(p, x, y, z, yaw=0.0):
    p.cyl(x, y, z, 0.25, 2.6, '#c62828', seg=10, cell='gloss')
    for yy in (0.0, 1.2):
        p.cyl(x, y + yy, z, 0.34, 0.15, STEEL, seg=10, cell='metal')
        for k in range(4):
            a = k * math.pi / 2 + 0.4
            p.cyl(x + math.cos(a) * 0.28, y + yy + 0.15, z + math.sin(a) * 0.28, 0.035, 0.05, SAFETY, seg=5,
                  cell='metal', ao=False)
    R = rot(yaw)
    g = Vector((x, y + 2.0, z)) + R @ Vector((0, 0, 0.18))
    p.cyl(0, 0, 0, 0.1, 0.2, STEEL, seg=6, cell='metal', pos=(x, y + 2.0, z), R=R @ rot(0, 90))
    p.lathe([(0, 0), (0.4, 0), (0.42, 0.06), (0.4, 0.14), (0, 0.14)], 0, 0, 0, INK, seg=14, cell='metal',
            pos=tuple(g), R=R @ rot(0, 90))
    disc(p, *(g + R @ Vector((0, 0, 0.145))), 0.36, 'fa_gauge', seg=14, R=R)
    # hand wheel valve on top
    p.cyl(x, y + 2.6, z, 0.08, 0.16, STEEL, seg=6, cell='metal')
    p.torus(x, y + 2.8, z, 0.38, 0.05, '#ff3b30', seg=12, seg2=4, cell='gloss')
    for k in range(3):
        a = k * math.pi / 3
        bar(p, (x - math.cos(a) * 0.36, y + 2.8, z - math.sin(a) * 0.36),
            (x + math.cos(a) * 0.36, y + 2.8, z + math.sin(a) * 0.36), 0.03, '#ff3b30', seg=4, cell='gloss')


def toolbox(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))
    W = lambda vx, vy, vz: tuple(o + R @ Vector((vx, vy, vz)))  # noqa: E731
    rbox(p, 0, 0, 0, 1.6, 0.9, 0.8, '#e53935', bev=0.06, seg=1, cell='gloss', pos=W(0, 0, 0), R=R)
    for i in range(2):  # drawer seams + chrome pulls (belt side)
        p.box(0, 0, 0, 1.62, 0.03, 0.82, '#8e1b18', cell='satin', pos=W(0, 0.3 + i * 0.3, 0), R=R, ao=False)
        p.box(0, 0, 0, 0.5, 0.05, 0.04, '#e6ebf0', cell='chrome', pos=W(0, 0.18 + i * 0.3, -0.42), R=R, ao=False)
    bar(p, W(-0.5, 1.2, 0), W(0.5, 1.2, 0), 0.05, INK, seg=6, cell='rubber')
    for s in (-1, 1):
        p.box(0, 0, 0, 0.06, 0.32, 0.06, INK, cell='metal', pos=W(s * 0.5, 0.88, 0), R=R, ao=False)
    # wrench + screwdriver lying on the lid
    bar(p, W(-0.6, 0.93, 0.15), W(0.2, 0.93, 0.3), 0.04, '#cfd6de', seg=5, cell='chrome')
    p.torus(0, 0, 0, 0.1, 0.035, '#cfd6de', seg=8, seg2=3, cell='chrome', pos=W(-0.68, 0.93, 0.13), R=R)
    bar(p, W(0.0, 0.93, -0.22), W(0.6, 0.93, -0.12), 0.02, '#cfd6de', seg=4, cell='chrome')
    bar(p, W(0.6, 0.93, -0.12), W(0.85, 0.93, -0.08), 0.05, SAFETY, seg=6, cell='gloss')


def bun_crate(p, x, y, z, c, yaw=0.0, levels=2):
    R = rot(yaw)
    o = Vector((x, y, z))
    W = lambda vx, vy, vz: tuple(o + R @ Vector((vx, vy, vz)))  # noqa: E731
    for lv in range(levels):
        yy = lv * 0.75
        p.box(0, 0, 0, 1.8, 0.1, 1.3, c, cell='gloss', pos=W(0, yy, 0), R=R)
        for s in (-1, 1):
            rbox(p, 0, 0, 0, 1.8, 0.7, 0.08, c, bev=0.025, seg=1, cell='gloss', pos=W(0, yy, s * 0.62), R=R)
            rbox(p, 0, 0, 0, 0.08, 0.7, 1.3, c, bev=0.025, seg=1, cell='gloss', pos=W(s * 0.86, yy, 0), R=R)
            p.box(0, 0, 0, 0.02, 0.14, 0.4, mix(c, '#000000', 0.5), cell='matte', pos=W(s * 0.9, yy + 0.42, 0), R=R,
                  ao=False)  # hand hole
        for i in range(6):
            bx, bz = -0.55 + (i % 3) * 0.55, -0.3 + (i // 3) * 0.6
            p.lathe([(0, 0), (0.25, 0), (0.27, 0.06), (0.22, 0.16), (0.12, 0.22), (0, 0.24)], 0, 0, 0,
                    ['#f2a24a', '#f2a24a', '#e8903a', '#d97a2a', '#d97a2a'], seg=10, cell='gloss',
                    pos=W(bx, yy + 0.1, bz), R=R)


def hard_hat(p, x, y, z, c=SAFETY):
    p.lathe([(0, 0), (0.42, 0), (0.42, 0.03), (0.3, 0.05), (0.3, 0.2), (0.24, 0.34), (0.12, 0.4), (0, 0.41)], x, y, z,
            c, seg=12, cell='gloss')
    bar(p, (x, y + 0.38, z - 0.3), (x, y + 0.38, z + 0.3), 0.035, mix(c, '#000000', 0.15), seg=4, cell='gloss')


def clipboard(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))
    p.box(0, 0, 0, 0.6, 0.03, 0.8, '#7a5530', cell='wood', pos=tuple(o), R=R)
    p.box(0, 0, 0, 0.52, 0.01, 0.66, '#ffffff', cell='matte', pos=tuple(o + R @ Vector((0, 0.03, 0.03))), R=R)
    p.box(0, 0, 0, 0.24, 0.05, 0.08, '#cfd6de', cell='chrome', pos=tuple(o + R @ Vector((0, 0.03, -0.36))), R=R)
    for k in range(4):
        p.box(0, 0, 0, 0.36, 0.004, 0.02, '#5a6270', cell='matte', pos=tuple(o + R @ Vector((0, 0.041, -0.15 + k * 0.12))),
              R=R, ao=False)


def oil_can(p, x, y, z):
    p.lathe([(0, 0), (0.22, 0), (0.22, 0.32), (0.08, 0.42), (0, 0.42)], x, y, z, ['#e53935', '#e53935', SAFETY, SAFETY],
            seg=8, cell='gloss')
    bar(p, (x, y + 0.42, z), (x + 0.32, y + 0.7, z), 0.025, '#cfd6de', seg=4, cell='chrome')


def patty_tray(p, x, y, z, n=6, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))
    rbox(p, 0, 0, 0, 1.3, 0.12, 0.9, '#cfd6de', bev=0.03, seg=1, cell='brushed', pos=tuple(o), R=R)
    for i in range(n):
        q = o + R @ Vector((-0.4 + (i % 3) * 0.4, 0.08, -0.2 + (i // 3) * 0.4))
        p.lathe([(0, 0), (0.17, 0), (0.18, 0.05), (0.15, 0.08), (0, 0.08)], *q, '#e8838a', seg=8, cell='satin')


# ====================================================================== counters
def ctr_a():
    p = C.counter(CTR, name='ctrA')
    control_panel(p, 7.6, CY, -1.2, -90)
    gauge_pipe(p, 9.6, CY, 2.4, yaw=-90)
    clipboard(p, 6.3, CY, 1.4, yaw=-12)
    hard_hat(p, 7.2, CY, 2.6)
    return p


def ctr_b():
    p = C.counter(CTR, name='ctrB')
    bun_crate(p, 7.4, CY, -1.6, SAFETY, yaw=6)
    toolbox(p, 8.6, CY, 2.0, yaw=-11)
    oil_can(p, 6.4, CY, 2.6)
    patty_tray(p, 6.6, CY, 0.4, yaw=8)
    return p


def ctr_c():
    p = C.counter(CTR, name='ctrC')
    bun_crate(p, 7.2, CY, 1.4, MBLUE)
    gauge_pipe(p, 9.6, CY, -2.0, yaw=-90)
    hard_hat(p, 6.4, CY, -2.4, c='#ffffff')
    patty_tray(p, 6.8, CY, -0.8, n=5, yaw=-6)
    return p


# ====================================================================== floor decor
def robot_arm():
    """Six-axis industrial arm (robot orange) holding up a burger, on a bolted steel base with a hazard ring."""
    p = Part('robotArm')
    p.lathe([(0, 0), (1.5, 0), (1.5, 0.2), (1.3, 0.3), (1.3, 0.6), (0, 0.6)], 0, 0, 0, '#2d3540', seg=16, cell='metal')
    band(p, 0, 0.32, 0, 1.31, 0.24, 'fa_hazard', seg=16)
    for k in range(8):
        a = k * math.pi / 4 + 0.2
        bolt(p, math.cos(a) * 1.38, 0.2, -math.sin(a) * 1.38, 0.06, SAFETY, face='+y')
    p.lathe([(0, 0), (1.05, 0), (1.05, 0.7), (0.9, 0.95), (0, 0.95)], 0, 0.6, 0, ROBOT, seg=16, cell='gloss')
    # shoulder yoke + joint
    for s in (-1, 1):
        rbox(p, 0, 1.4, s * 0.55, 1.0, 1.0, 0.24, ROBOT, bev=0.1, seg=1, cell='gloss')
    p.cyl(0, 0, 0, 0.55, 1.4, '#2d3540', seg=14, cell='metal', pos=(0, 1.95, -0.7), R=rot(0, 90))
    for s in (-1, 1):
        p.cyl(0, 0, 0, 0.36, 0.04, '#cfd6de', seg=12, cell='chrome', pos=(0, 1.95, s * 0.7 + (0.0 if s > 0 else -0.04)),
              R=rot(0, 90))
    # upper arm (tilted forward), elbow, forearm, wrist, gripper
    a1, L1 = math.radians(20), 4.2
    e = Vector((math.sin(a1) * L1, 1.95 + math.cos(a1) * L1, 0))
    rbox(p, 0, 0, 0, 0.8, L1, 0.8, ROBOT, bev=0.22, seg=2, cell='gloss', pos=(0, 1.95, 0), R=rot(0, 0, -20))
    bar(p, (0.45, 2.4, 0.38), (e.x + 0.25, e.y - 0.6, 0.38), 0.07, '#24262b', seg=6, cell='rubber')  # cable
    p.cyl(0, 0, 0, 0.48, 1.0, '#2d3540', seg=14, cell='metal', pos=(e.x, e.y, -0.5), R=rot(0, 90))
    a2, L2 = math.radians(115), 3.2
    w = e + Vector((math.sin(a2) * L2, math.cos(a2) * L2, 0))
    rbox(p, 0, 0, 0, 0.62, L2, 0.62, ROBOT, bev=0.18, seg=2, cell='gloss', pos=tuple(e), R=rot(0, 0, -115))
    p.box(0, 0, 0, 0.64, 0.5, 0.64, SAFETY, cell='satin', pos=tuple(e + Vector((math.sin(a2), math.cos(a2), 0)) * 0.7),
          R=rot(0, 0, -115), ao=False)
    p.sphere(w.x, w.y, w.z, 0.36, '#2d3540', seg=10, rings=6, cell='metal')
    p.cyl(w.x, w.y - 0.55, w.z, 0.3, 0.35, '#cfd6de', seg=10, cell='chrome')
    for s in (-1, 1):  # gripper fingers holding a burger
        rbox(p, w.x + s * 0.32, w.y - 1.25, w.z, 0.12, 0.75, 0.4, '#cfd6de', bev=0.04, seg=1, cell='chrome')
    by = w.y - 1.18
    p.lathe([(0, 0), (0.28, 0), (0.29, 0.07), (0, 0.07)], w.x, by, w.z, '#f2a24a', seg=10, cell='gloss')
    p.cyl(w.x, by + 0.07, w.z, 0.3, 0.08, '#6b3e1f', seg=10, cell='satin')
    p.cyl(w.x, by + 0.15, w.z, 0.31, 0.03, '#ffc21c', seg=10, cell='gloss')
    p.lathe([(0, 0), (0.29, 0), (0.28, 0.12), (0.18, 0.24), (0, 0.27)], w.x, by + 0.18, w.z, '#f2a24a', seg=10,
            cell='gloss')
    # status beacon on the base
    p.cyl(0.95, 1.55, 0.75, 0.12, 0.12, INK, seg=8, cell='metal')
    p.lathe([(0.1, 0), (0.1, 0.18), (0.06, 0.25), (0, 0.26)], 0.95, 1.67, 0.75, '#43d35a', seg=8, cell='glass')
    return p


def crates():
    """Pallet with stenciled cardboard boxes and a blue bun crate."""
    p = Part('crates')
    p.box(0, 0, 0, 4.2, 0.12, 3.2, '#b88350', cell='wood')
    for z in (-1.4, 0, 1.4):
        p.box(0, 0.12, z, 4.2, 0.26, 0.36, '#9c6c3d', cell='wood')
    for i in range(5):
        p.box(0, 0.38, -1.4 + i * 0.7, 4.2, 0.08, 0.5, '#d9a86a', cell='wood')

    def box(x, y, z, w, h, d, yaw, region):
        R = rot(math.degrees(yaw))
        o = Vector((x, y, z))
        rbox(p, 0, 0, 0, w, h, d, '#d6a565', bev=0.05, seg=1, cell='matte', pos=tuple(o), R=R)
        p.box(0, 0, 0, w + 0.02, 0.04, 0.3, '#c9b48a', cell='satin', pos=tuple(o + R @ Vector((0, h - 0.02, 0))), R=R,
              ao=False)  # tape
        for f, ww in (('+z', w), ('-z', w), ('+x', d), ('-x', d)):
            n = {'+z': Vector((0, 0, d / 2)), '-z': Vector((0, 0, -d / 2)), '+x': Vector((w / 2, 0, 0)),
                 '-x': Vector((-w / 2, 0, 0))}[f]
            if f in ('+z', '-x'):
                c = o + R @ n
                Rf = R @ {'+z': rot(), '-x': rot(-90)}[f]
                ex = Rf @ Vector((1, 0, 0))
                nn = Rf @ Vector((0, 0, 1)) * 0.006
                hw, hh = ww * 0.4, h * 0.32
                base = c + Vector((0, h * 0.25, 0)) + nn
                from .decor_kit import uvq
                uvq(p, [tuple(base - ex * hw), tuple(base + ex * hw), tuple(base + ex * hw + Vector((0, hh * 2, 0))),
                        tuple(base - ex * hw + Vector((0, hh * 2, 0)))], region)
    box(-1.0, 0.46, -0.7, 2.0, 1.6, 1.6, 0.05, 'fa_crate_buns')
    box(1.1, 0.46, -0.6, 1.8, 1.4, 1.6, -0.08, 'fa_crate_patty')
    box(-0.9, 0.46, 0.9, 1.9, 1.5, 1.3, 0.0, 'fa_crate_up')
    box(-0.2, 2.06, -0.4, 2.0, 1.4, 1.8, 0.2, 'fa_crate_buns')
    bun_crate(p, 1.2, 0.46, 0.9, MBLUE, yaw=6, levels=1)
    return p


def tank():
    """Stainless sauce tank: domed top, safety band, gauge, ladder, outlet pipe with a red valve."""
    p = Part('tank')
    prof = [(0, 0), (2.2, 0), (2.2, 2.6), (2.21, 2.6), (2.21, 3.4), (2.2, 3.4), (2.2, 8), (1.8, 9.2), (0.8, 9.7),
            (0, 9.8)]
    p.lathe(prof, 0, 0, 0, ['#c9d3de', '#c9d3de', SAFETY, SAFETY, SAFETY, '#c9d3de', '#c9d3de', '#c9d3de', '#c9d3de'],
            seg=20, cell='brushed')
    band(p, 0, 2.62, 0, 2.215, 0.76, 'fa_hazard', seg=20)
    for y in (5.4, 8.0):  # weld seams
        p.torus(0, y, 0, 2.2, 0.03, '#aab3bd', seg=20, seg2=3, cell='metal', ao=False)
    # manhole + vent on the dome
    p.cyl(0.4, 9.4, 0, 0.45, 0.3, '#aab3bd', seg=10, cell='metal')
    bar(p, (0.4, 9.7, -0.2), (0.4, 9.7, 0.2), 0.04, INK, seg=4, cell='metal')
    # gauge
    p.lathe([(0, 0), (0.62, 0), (0.64, 0.1), (0.6, 0.18), (0, 0.18)], 0, 0, 0, INK, seg=14, cell='metal',
            pos=(0, 5, 2.18), R=rot(0, 90))
    disc(p, 0, 5, 2.37, 0.56, 'fa_gauge', seg=14, R=rot())
    # ladder
    for s in (-1, 1):
        bar(p, (-1.6 + s * 0.4, 0.2, 1.85), (-1.6 + s * 0.4, 8.4, 1.85), 0.05, '#3a4350', seg=5, cell='metal')
    for i in range(11):
        bar(p, (-2.0, 0.6 + i * 0.7, 1.85), (-1.2, 0.6 + i * 0.7, 1.85), 0.035, SAFETY, seg=4, cell='satin')
    # outlet pipe + valve
    p.cyl(1.7, 0, 1.0, 0.4, 3, MBLUE, seg=10, cell='gloss')
    p.cyl(1.7, 2.0, 1.0, 0.48, 0.16, STEEL, seg=10, cell='metal')
    p.torus(1.7, 3.15, 1.0, 0.5, 0.07, '#ff3b30', seg=12, seg2=4, cell='gloss')
    p.cyl(1.7, 3.0, 1.0, 0.08, 0.15, STEEL, seg=6, cell='metal')
    # legs ring (base skirt)
    p.cyl(0, 0, 0, 2.3, 0.3, '#3a4350', seg=20, cell='metal')
    return p


def barrels():
    p = Part('barrels')

    def b(x, z, c, region, rz=0.0):
        p.lathe([(0, 0), (0.75, 0), (0.82, 0.3), (0.85, 1.15), (0.82, 2.0), (0.75, 2.3), (0.6, 2.32), (0, 2.32)],
                x, 0, z, c, seg=14, cell='gloss', phase=rz)
        band(p, x, 0.75, z, 0.856, 0.8, region, seg=14, phase=rz)
        for y in (0.55, 1.75):
            p.torus(x, y, z, 0.855, 0.05, mix(c, '#000000', 0.35), seg=14, seg2=4, cell='gloss', ao=False)
        p.torus(x, 2.3, z, 0.72, 0.04, mix(c, '#000000', 0.2), seg=14, seg2=3, cell='gloss', ao=False)
        p.cyl(x + 0.38, 2.3, z + 0.1, 0.12, 0.06, '#cfd6de', seg=6, cell='chrome')  # bung
    b(-0.9, -0.5, MBLUE, 'lb_oil_drum', 0.4)
    b(0.9, -0.6, SAFETY, 'lb_mustard_drum', 1.7)
    b(0, 0.9, '#e53935', 'lb_ketchup_drum', 2.9)
    return p


def lamp():
    """Factory cage lamp: green enamel shade, wire guard, glowing bulb (glow)."""
    p = Part('lamp')
    p.lathe([(0.2, 0.8), (0.35, 0.7), (1.1, 0.1), (1.15, 0)], 0, 0, 0, '#2e5d3a', seg=16, cell='gloss', caps=False)
    p.torus(0, 0, 0, 1.15, 0.04, '#24402a', seg=16, seg2=3, cell='gloss', ao=False)
    p.lathe([(1.12, 0.01), (1.0, 0.1), (0.3, 0.66)], 0, 0, 0, '#ffffff', seg=16, cell='g_bulb', mat=1, caps=False)
    p.sphere(0, -0.02, 0, 0.34, '#ffffff', seg=10, rings=6, cell='g_white', mat=1)
    for i in range(3):  # wire guard
        p.torus(0, 0, 0, 0.42, 0.022, INK, seg=10, seg2=3, cell='metal', pos=(0, -0.05, 0), R=rot(i * 60, 90), ao=False)
    p.torus(0, -0.05, 0, 0.42, 0.022, INK, seg=10, seg2=3, cell='metal', ao=False)
    p.cyl(0, 0.8, 0, 0.12, 0.2, INK, seg=8, cell='metal')
    p.cyl(0, 1.0, 0, 0.03, 6.0, INK, seg=5, cell='metal', caps=False)
    return p


def wall():
    """Hazard-stripe dado, an I-beam column, three coloured pipes with flanges/brackets, posters, a clock."""
    p = Part('wall')
    M, x = 16.0, WALL_X - 0.2
    p.box(x, FLOOR, 0, 0.3, 2.0, M, INK, cell='satin')
    panel(p, x - 0.15, FLOOR + 0.05, 0, M, 1.9, 'fa_hazard', face='-x')
    p.box(x - 0.05, FLOOR + 2.0, 0, 0.4, 0.12, M, '#3a4350', cell='metal', ao=False)
    # I-beam column at the module edge
    z = -M / 2 + 0.3
    p.box(x - 0.4, FLOOR, z, 0.8, 26, 0.16, '#3d4652', cell='metal')
    for s in (-1, 1):
        p.box(x - 0.4, FLOOR, z + s * 0.32, 1.2, 26, 0.12, '#4a5562', cell='metal')
    for k in range(6):
        y = FLOOR + 2.4 + k * 3.8
        for s in (-1, 1):
            rivet(p, x - 1.0, y, z + s * 0.32, 0.05, '#cfd6de', face='-x')
    # pipe runs (red / yellow / blue), flanges every 8 u, wall brackets
    for y, c in ((FLOOR + 11, '#e53935'), (FLOOR + 12.4, SAFETY), (FLOOR + 13.8, MBLUE)):
        p.cyl(0, 0, 0, 0.45, M, c, seg=12, cell='gloss', pos=(x - 1.0, y, -M / 2), R=rot(0, 90), caps=False)
        for zz in (2.0, -6.0):
            p.cyl(0, 0, 0, 0.56, 0.3, STEEL, seg=12, cell='metal', pos=(x - 1.0, y, zz - 0.15), R=rot(0, 90))
        for zz in (-2.0, 6.0):
            p.box(x - 0.5, y - 0.05, zz, 0.9, 0.1, 0.24, '#3a4350', cell='metal', ao=False)
            p.torus(0, 0, 0, 0.48, 0.04, '#3a4350', seg=12, seg2=3, cell='metal', pos=(x - 1.0, y, zz), R=rot(0, 90),
                    ao=False)
    # valve wheel on the blue pipe, posters, a clock
    p.torus(0, 0, 0, 0.4, 0.06, '#ff3b30', seg=10, seg2=4, cell='gloss', pos=(x - 1.75, FLOOR + 13.8, 4.0),
            R=rot(0, 0, 90))
    bar(p, (x - 1.45, FLOOR + 13.8, 4.0), (x - 1.75, FLOOR + 13.8, 4.0), 0.06, STEEL, seg=6, cell='metal')
    frame_picture(p, x - 0.15, FLOOR + 5.6, 4.0, 1.9, 2.6, 'fa_poster_hat', frame='#3a4350', face='-x', cell='metal')
    frame_picture(p, x - 0.15, FLOOR + 5.8, -3.0, 2.3, 2.9, 'fa_poster_days', frame='#43a047', face='-x', cell='gloss')
    wall_clock(p, x - 0.12, FLOOR + 8.6, 0.6, 'fa_clock', r=0.7, rim=INK)
    # fire extinguisher on a bracket
    p.lathe([(0, 0), (0.24, 0), (0.25, 0.9), (0.16, 1.1), (0, 1.12)], x - 0.45, FLOOR + 2.4, -5.2, '#e53935', seg=10,
            cell='gloss')
    p.cyl(x - 0.45, FLOOR + 3.52, -5.2, 0.05, 0.2, INK, seg=6, cell='metal')
    bar(p, (x - 0.45, FLOOR + 3.66, -5.2), (x - 0.7, FLOOR + 3.4, -5.2), 0.03, INK, seg=4, cell='rubber')
    return p


def pipes():
    """Overhead pipe run beyond the counters (x 14.5 / 16.2): flanged sections, hangers, an elbow box."""
    p = Part('pipes')
    for x, y, c, r in ((14.5, 7.2, '#e53935', 0.42), (16.2, 8.2, SAFETY, 0.34)):
        p.cyl(0, 0, 0, r, 16, c, seg=12, cell='gloss', pos=(x, y, -8), R=rot(0, 90), caps=False)
        for z in (-4, 4):
            p.cyl(0, 0, 0, r + 0.12, 0.35, STEEL, seg=12, cell='metal', pos=(x, y, z - 0.175), R=rot(0, 90))
            for k in range(6):
                a = k * math.pi / 3
                p.cyl(0, 0, 0, 0.035, 0.42, '#5a6270', seg=4, cell='metal',
                      pos=(x + math.cos(a) * (r + 0.07), y + math.sin(a) * (r + 0.07), z - 0.21), R=rot(0, 90), ao=False)
    p.box(15.3, 7.6, 0, 0.3, 1.6, 0.3, '#3d4652', cell='metal')
    p.box(15.35, 9.0, 0, 2.6, 0.14, 0.4, '#3d4652', cell='metal')
    bar(p, (15.35, 9.1, 0), (15.35, 14.0, 0), 0.05, '#3d4652', seg=4, cell='metal')
    return p


def build():
    return [C.conveyor_drive(CONV, name='conv'), C.conveyor(CONV, True, 'convLite'), ctr_a(), ctr_b(), ctr_c(),
            C.counter_lite(CTR), robot_arm(), crates(), tank(), barrels(), lamp(), wall(), pipes()]


LOD = {'conv': 'convLite', 'ctrA': 'ctrLite', 'ctrB': 'ctrLite', 'ctrC': 'ctrLite'}
