"""Future Kitchen decor: navy gloss, white shells, cyan/magenta/lime light lines, server towers, bots, drones.
The hologram panels and the holo burger stay procedural (additive transparent sets in EnvKitchens); the holo
stands here sit exactly where those panels are placed."""
import math

from mathutils import Vector
from PIL import ImageDraw, ImageFilter

from . import decor_conv as C
from .decor_kit import (INTER, Part, _text, band, bar, disc, frame_picture, mix, panel, rbox, rot, top_decal, uvq)

NAVY, CYAN, MAGENTA, LIME = '#16224a', '#2ff3ff', '#ff3fd2', '#a6ff3a'
WHITE, PALE = '#eef3fb', '#cfd9ea'
WALL_X = 30.0
FLOOR = C.FLOOR_Y
CY = C.COUNTER_Y

CONV = C.ConvPal(rail=WHITE, cap=CYAN, panel_c=NAVY, slot='#0a1028', hub=MAGENTA, bolt_c=PALE, leg='#2a3766',
                 rail_cell='gloss', cap_cell='gloss', panel_cell='gloss', cap_glow='g_cyan', hub_glow='g_magenta',
                 motor=WHITE, motor_cell='gloss', wear='#ffffff')
CTR = C.CtrPal(body=WHITE, top='#1b2a5c', nose=CYAN, door='#dfe7f5', handle_c=CYAN, kick='#0a1028', back=WHITE,
               body_cell='gloss', top_cell='gloss', nose_cell='gloss', door_cell='gloss', nose_glow='g_cyan',
               plain_top=True, back_region='fu_back')

GLOW = {'conv', 'convLite', 'ctrLite', 'ctrA', 'ctrB', 'ctrC', 'serverTower', 'drone', 'lamp', 'wall', 'holoPillar'}


# ====================================================================== textures
def textures(T):
    def back(im, d, W, H):
        d.rectangle((0, 0, W, H), fill=WHITE)
        for x in range(0, W, 96):
            d.rounded_rectangle((x + 4, 6, x + 92, H - 6), 10, fill='#dfe7f5', outline='#c3d0e6', width=3)
        d.rectangle((0, H * 0.44, W, H * 0.56), fill='#2ff3ff')
    T.poster('fu_back', 512, 48, back, rough=0.2)

    def rack(im, d, W, H):
        """Server rack front: 12 blade units with LED rows and vents (glow texture)."""
        d.rectangle((0, 0, W, H), fill='#060b1c')
        n = 12
        uh = H / n
        for i in range(n):
            y0 = i * uh + 4
            d.rounded_rectangle((8, y0, W - 8, y0 + uh - 8), 6, fill='#101a3c')
            for k in range(10):
                d.rectangle((24 + k * 14, y0 + uh * 0.35, 32 + k * 14, y0 + uh * 0.65), fill='#1d2b58')
            cols = ['#a6ff3a', '#2ff3ff', '#2ff3ff', '#ff3fd2']
            for k in range(5):
                c = cols[(i * 3 + k) % 4] if (i + k) % 3 else '#1d2b58'
                d.ellipse((W - 120 + k * 20, y0 + uh * 0.32, W - 108 + k * 20, y0 + uh * 0.32 + 12), fill=c)
            d.rectangle((W - 120, y0 + uh * 0.62, W - 120 + 40 + (i * 37) % 60, y0 + uh * 0.62 + 6), fill='#3b5bd9')
    T.glow_panel('fu_rack', 128, 256, rack)

    def screen(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#06102e')
        T.paste_burger(im, int(W * 0.3), int(H * 0.52), int(W * 0.42))
        d = ImageDraw.Draw(im)
        _text(im, 'ORDER', W * 0.72, H * 0.24, INTER, W * 0.4, H * 0.16, '#2ff3ff', 0.0)
        _text(im, '#3000', W * 0.72, H * 0.44, INTER, W * 0.4, H * 0.16, '#ff3fd2', 0.0)
        for k in range(3):
            d.rounded_rectangle((W * 0.54, H * (0.6 + k * 0.11), W * (0.9 - k * 0.08), H * (0.66 + k * 0.11)), 4,
                                fill='#a6ff3a' if k == 0 else '#2a4386')
    T.glow_panel('fu_screen', 160, 96, screen)

    def face(im, d, W, H):  # helper bot visor: two eyes + smile
        d.rectangle((0, 0, W, H), fill='#08122e')
        for cx in (W * 0.32, W * 0.68):
            d.rounded_rectangle((cx - W * 0.08, H * 0.25, cx + W * 0.08, H * 0.62), 12, fill='#2ff3ff')
        d.arc((W * 0.36, H * 0.4, W * 0.64, H * 0.82), 20, 160, fill='#2ff3ff', width=6)
    T.glow_panel('fu_face', 96, 48, face)

    def wall_panel(im, d, W, H):
        d.rectangle((0, 0, W, H), fill=WHITE)
        d.rounded_rectangle((8, 8, W - 8, H - 8), 18, fill='#e4ebf6', outline='#c3d0e6', width=4)
        for k in range(4):
            d.rectangle((W * 0.7, H * (0.12 + k * 0.05), W * 0.86, H * (0.12 + k * 0.05) + 6), fill='#9fb3d6')
        d.ellipse((W * 0.12, H * 0.82, W * 0.2, H * 0.82 + W * 0.08), fill='#9fb3d6')
    T.poster('fu_wall', 128, 192, wall_panel, rough=0.2)

    def poster(im, d, W, H):
        g = ImageDraw.Draw(im)
        for y in range(H):
            t = y / H
            g.line((0, y, W, y), fill=(int(20 + 40 * t), int(30 + 10 * t), int(90 + 60 * t)))
        for k in range(8):  # perspective grid
            y = H * (0.62 + k * k * 0.006)
            g.line((0, y, W, y), fill='#ff3fd2', width=2)
        for k in range(-6, 7):
            g.line((W / 2, H * 0.6, W / 2 + k * W * 0.2, H), fill='#ff3fd2', width=2)
        g.ellipse((W * 0.3, H * 0.28, W * 0.7, H * 0.6), fill='#ffb347')
        for k in range(5):
            g.rectangle((W * 0.28, H * (0.48 + k * 0.025), W * 0.72, H * (0.485 + k * 0.025)), fill='#1a2a6a')
        T.paste_burger(im, int(W / 2), int(H * 0.32), int(W * 0.5))
        _text(im, 'BURGER 3000', W / 2, H * 0.08, INTER, W * 0.86, H * 0.08, '#2ff3ff', 0.0)
    T.glow_panel('fu_poster', 160, 224, poster)


# ====================================================================== small props
def holo_stand(p, x, y, z, yaw):
    """Base of a hologram panel (the panel itself stays a procedural additive set at the same matrix)."""
    R = rot(math.degrees(yaw))
    o = Vector((x, y, z))
    W = lambda vx, vy, vz: tuple(o + R @ Vector((vx, vy, vz)))  # noqa: E731
    rbox(p, 0, 0, 0, 1.0, 0.15, 0.7, WHITE, bev=0.07, seg=2, cell='gloss', pos=W(0, 0, 0), R=R)
    p.box(0, 0, 0, 0.8, 0.02, 0.04, '#ffffff', cell='g_cyan', mat=1, pos=W(0, 0.15, 0.25), R=R, ao=False)
    p.cyl(0, 0, 0, 0.06, 1.1, PALE, seg=8, cell='chrome', pos=W(0, 0.15, 0), R=R)
    rbox(p, 0, 0, 0, 1.86, 0.08, 0.1, WHITE, bev=0.03, seg=1, cell='gloss', pos=W(0, 1.2, 0), R=R)
    p.box(0, 0, 0, 1.8, 0.03, 0.06, '#ffffff', cell='g_cyan', mat=1, pos=W(0, 1.28, 0), R=R, ao=False)


def printer_pod(p, x, y, z, s=1.0, yaw=0.0):
    S = lambda prof: [(r * s, yy * s) for r, yy in prof]  # noqa: E731
    R = rot(yaw)
    o = Vector((x, y, z))
    p.lathe(S([(0, 0), (0.7, 0), (0.8, 0.3), (0.8, 1.6), (0.6, 2.0), (0, 2.1)]), x, y, z, '#f4f7fb', seg=16,
            cell='gloss')
    # glass window with a burger being printed inside, glow ring, status bar
    band(p, x, y + 0.45 * s, z, 0.805 * s, 0.85 * s, 'fu_screen', seg=16, arc=0.3, phase=math.radians(126), mat=1)
    p.torus(x, y + 1.6 * s, z, 0.81 * s, 0.05 * s, '#ffffff', seg=16, seg2=4, cell='g_cyan', mat=1, ao=False)
    p.cyl(x, y + 2.08 * s, z, 0.2 * s, 0.06 * s, '#ffffff', seg=8, cell='g_magenta', mat=1, ao=False)
    q = o + R @ Vector((0, 0.18 * s, 0.79 * s))
    p.box(0, 0, 0, 0.6 * s, 0.06 * s, 0.04, '#ffffff', cell='g_magenta', mat=1, pos=tuple(q), R=R, ao=False)


def helper_bot(p, x, y, z, yaw=0.0, s=1.0):
    R = rot(math.degrees(yaw))
    o = Vector((x, y, z))
    W = lambda vx, vy, vz: tuple(o + R @ (Vector((vx, vy, vz)) * s))  # noqa: E731
    S = lambda prof: [(r * s, yy * s) for r, yy in prof]  # noqa: E731
    p.lathe(S([(0, 0), (0.5, 0), (0.6, 0.5), (0.55, 1.0), (0.3, 1.2), (0, 1.2)]), x, y, z, '#f4f7fb', seg=14,
            cell='gloss')
    p.torus(x, y + 0.5 * s, z, 0.6 * s, 0.04 * s, '#ffffff', seg=14, seg2=3, cell='g_cyan', mat=1, ao=False)
    p.sphere(*W(0, 1.6, 0), 0.48 * s, '#f4f7fb', seg=14, rings=8, sy=0.85, cell='gloss')
    # visor with the face (glow), ear pods, antenna
    rbox(p, 0, 0, 0, 0.74 * s, 0.36 * s, 0.2 * s, NAVY, bev=0.1 * s, seg=2, cell='glass', pos=W(0, 1.42, 0.3), R=R)
    c = Vector(W(0, 1.6, 0.405))
    ex = R @ Vector((1, 0, 0))
    up = Vector((0, 1, 0))
    uvq(p, [tuple(c - ex * 0.3 * s - up * 0.15 * s), tuple(c + ex * 0.3 * s - up * 0.15 * s),
            tuple(c + ex * 0.3 * s + up * 0.15 * s), tuple(c - ex * 0.3 * s + up * 0.15 * s)], 'fu_face', mat=1)
    for sx in (-1, 1):
        p.cyl(0, 0, 0, 0.13 * s, 0.1 * s, PALE, seg=8, cell='gloss', pos=W(sx * 0.46, 1.6, 0), R=R @ rot(0, 0, -90 * sx))
    p.cyl(*W(0, 1.95, 0), 0.03 * s, 0.4 * s, PALE, seg=5, cell='chrome')
    p.sphere(*W(0, 2.38, 0), 0.08 * s, '#ffffff', seg=6, rings=4, cell='g_magenta', mat=1)
    # stubby arms holding a tray with a burger
    for sx in (-1, 1):
        bar(p, W(sx * 0.55, 0.9, 0.05), W(sx * 0.45, 0.8, 0.5), 0.07 * s, PALE, seg=6, cell='gloss')
    rbox(p, 0, 0, 0, 0.9 * s, 0.04 * s, 0.5 * s, WHITE, bev=0.02, seg=1, cell='gloss', pos=W(0, 0.8, 0.55), R=R)
    bq = Vector(W(0, 0.84, 0.55))
    p.lathe(S([(0, 0), (0.17, 0), (0.18, 0.05), (0, 0.05)]), *bq, '#f2a24a', seg=8, cell='gloss')
    p.cyl(bq.x, bq.y + 0.05 * s, bq.z, 0.18 * s, 0.05 * s, '#c4126e', seg=8, cell='satin')
    p.lathe(S([(0, 0), (0.18, 0), (0.16, 0.08), (0.1, 0.13), (0, 0.14)]), bq.x, bq.y + 0.1 * s, bq.z, '#f2a24a', seg=8,
            cell='gloss')


def tablet(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))
    p.box(0, 0, 0, 0.3, 0.05, 0.2, PALE, cell='gloss', pos=tuple(o), R=R)
    tilt = R @ rot(0, 60)
    q = o + Vector((0, 0.05, 0))
    rbox(p, 0, 0, 0, 0.9, 0.04, 0.6, WHITE, bev=0.02, seg=1, cell='gloss', pos=tuple(q + R @ Vector((0, 0, 0.05))),
         R=tilt)
    c = q + R @ Vector((0, 0, 0.05)) + tilt @ Vector((0, 0.045, 0))
    ex, ez = tilt @ Vector((1, 0, 0)), tilt @ Vector((0, 0, 1))
    uvq(p, [tuple(c - ex * 0.4 + ez * 0.26), tuple(c + ex * 0.4 + ez * 0.26), tuple(c + ex * 0.4 - ez * 0.26),
            tuple(c - ex * 0.4 - ez * 0.26)], 'fu_screen', mat=1)


def smart_cup(p, x, y, z, glow='g_cyan', c=MAGENTA):
    p.lathe([(0, 0), (0.17, 0), (0.21, 0.5), (0.22, 0.52), (0, 0.52)], x, y, z, WHITE, seg=10, cell='gloss')
    p.torus(x, y + 0.2, z, 0.19, 0.02, '#ffffff', seg=10, seg2=3, cell=glow, mat=1, ao=False)
    p.lathe([(0.2, 0.52), (0.08, 0.62), (0, 0.62)], x, y, z, c, seg=10, cell='gloss')
    bar(p, (x + 0.03, y + 0.6, z), (x + 0.12, y + 0.95, z), 0.025, LIME, seg=4, cell='gloss')


def capsules(p, x, y, z):
    """Rack of sauce capsules (glowing tips)."""
    rbox(p, x, y, z, 1.0, 0.12, 0.42, WHITE, bev=0.04, seg=1, cell='gloss')
    for i, c in enumerate(('#ff3b30', '#ffc21c', '#a6ff3a', '#ff3fd2')):
        cx = x - 0.36 + i * 0.24
        p.lathe([(0, 0), (0.08, 0), (0.09, 0.35), (0.05, 0.45), (0, 0.46)], cx, y + 0.12, z, c, seg=8, cell='glass')
        p.cyl(cx, y + 0.56, z, 0.045, 0.04, '#ffffff', seg=6, cell='g_white', mat=1, ao=False)


# ====================================================================== counters
def ctr_a():
    p = C.counter(CTR, name='ctrA')
    holo_stand(p, 7.4, CY, -1.4, -math.pi / 2 + 0.3)
    printer_pod(p, 9.2, CY, 2.0, yaw=-90)
    smart_cup(p, 6.4, CY, 1.4)
    smart_cup(p, 6.9, CY, 2.1, glow='g_magenta', c=CYAN)
    capsules(p, 9.6, CY, -2.6)
    return p


def ctr_b():
    p = C.counter(CTR, name='ctrB')
    helper_bot(p, 7.0, CY, 1.2, yaw=-0.6)
    printer_pod(p, 9.4, CY, -1.8, s=0.8, yaw=-90)
    tablet(p, 6.6, CY, -2.2, yaw=-70)
    capsules(p, 9.4, CY, 2.6)
    return p


def ctr_c():
    p = C.counter(CTR, name='ctrC')
    holo_stand(p, 8.0, CY, 0.4, -math.pi / 2 - 0.3)
    helper_bot(p, 6.6, CY, -2.4, yaw=0.4, s=0.85)
    smart_cup(p, 6.3, CY, 2.0)
    tablet(p, 9.4, CY, 2.6, yaw=-110)
    return p


# ====================================================================== floor decor
def server_tower():
    p = Part('serverTower')
    rbox(p, 0, 0, 0, 2.6, 9, 2.0, NAVY, bev=0.3, seg=2, cell='gloss')
    rbox(p, 0, 9, 0, 2.7, 0.4, 2.1, WHITE, bev=0.15, seg=2, cell='gloss')
    rbox(p, 0, -0.02, 0, 2.7, 0.4, 2.1, WHITE, bev=0.12, seg=1, cell='gloss')
    # recessed glass door over the glowing rack, light pipes up the edges, a top vent
    p.box(0, 0.6, 0.96, 2.0, 7.9, 0.08, '#0a1028', cell='glass')
    panel(p, 0, 0.75, 1.0, 1.8, 7.6, 'fu_rack', face='+z', mat=1)
    for s in (-1, 1):
        p.box(s * 1.12, 0.6, 1.0, 0.1, 7.9, 0.06, '#ffffff', cell='g_cyan' if s > 0 else 'g_magenta', mat=1, ao=False)
    for k in range(5):
        p.box(0, 9.4, -0.6 + k * 0.3, 2.0, 0.06, 0.12, '#0a1028', cell='matte', ao=False)
    return p


def drone():
    """Delivery drone: white shell, cyan eye strip, four rotor rings (glow), a burger box under the belly."""
    p = Part('drone')
    p.lathe([(0, -0.3), (0.7, -0.2), (0.9, 0.05), (0.6, 0.35), (0.25, 0.45), (0, 0.46)], 0, 0, 0, '#f4f7fb', seg=16,
            cell='gloss')
    p.box(0, -0.06, 0.8, 0.7, 0.1, 0.12, '#ffffff', cell='g_cyan', mat=1, ao=False)
    p.sphere(0, 0.42, 0, 0.18, NAVY, seg=8, rings=4, cell='glass')
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        x, z = math.cos(a) * 1.4, -math.sin(a) * 1.4
        bar(p, (x * 0.4, 0.05, z * 0.4), (x, 0.05, z), 0.07, PALE, seg=6, cell='gloss')
        p.cyl(x, -0.05, z, 0.13, 0.22, NAVY, seg=8, cell='gloss')
        p.torus(x, 0.18, z, 0.55, 0.04, '#ffffff', seg=16, seg2=3, cell='g_cyan', mat=1, ao=False)
        for k in range(2):  # rotor blades
            b = a + k * math.pi / 2
            p.box(0, 0, 0, 0.9, 0.02, 0.1, '#cfd9ea', cell='satin', pos=(x, 0.2, z), R=rot(math.degrees(b)), ao=False)
    # box (brand stripe) on two clamps
    for s in (-1, 1):
        bar(p, (s * 0.35, -0.25, 0), (s * 0.35, -0.55, 0), 0.04, PALE, seg=4, cell='chrome')
    rbox(p, 0, -1.05, 0, 0.9, 0.5, 0.7, '#ffffff', bev=0.04, seg=1, cell='satin')
    p.box(0, -0.85, 0, 0.92, 0.1, 0.72, MAGENTA, cell='satin', ao=False)
    return p


def holo_pillar():
    p = Part('holoPillar')
    p.lathe([(0, 0), (1.45, 0), (1.45, 0.2), (1.4, 0.6), (1.05, 0.95), (1.0, 1.0), (0, 1.0)], 0, 0, 0,
            ['#0a1028', WHITE, WHITE, WHITE, WHITE, WHITE], seg=20, cell='gloss')
    p.torus(0, 0.6, 0, 1.41, 0.05, '#ffffff', seg=20, seg2=3, cell='g_cyan', mat=1, ao=False)
    p.torus(0, 0.3, 0, 1.46, 0.03, '#ffffff', seg=20, seg2=3, cell='g_magenta', mat=1, ao=False)
    p.cyl(0, 1.0, 0, 1.0, 0.1, '#ffffff', seg=20, cell='g_cyan', mat=1)
    for k in range(6):  # emitter nubs around the lens
        a = k * math.pi / 3
        p.cyl(math.cos(a) * 1.18, 0.98, -math.sin(a) * 1.18, 0.1, 0.12, PALE, seg=6, cell='chrome')
    return p


def lamp():
    p = Part('lamp')
    p.torus(0, 0, 0, 1.1, 0.12, '#ffffff', seg=24, seg2=6, cell='g_cyan', mat=1)
    p.torus(0, 0.12, 0, 1.1, 0.16, WHITE, seg=24, seg2=5, cell='gloss', ao=False)
    p.cyl(0, 0.1, 0, 0.3, 0.12, WHITE, seg=10, cell='gloss')
    for i in range(3):
        a = i * 2.1
        bar(p, (math.cos(a) * 1.1, 0.25, -math.sin(a) * 1.1), (0, 1.0, 0), 0.025, PALE, seg=4, cell='chrome')
    p.cyl(0, 1.0, 0, 0.03, 5.0, PALE, seg=5, cell='chrome', caps=False)
    return p


def wall():
    """Navy dado with light lines, white shell panels, a pilaster with a light pipe, a glowing poster."""
    p = Part('wall')
    M, x = 16.0, WALL_X - 0.2
    p.box(x, FLOOR, 0, 0.3, 3.0, M, NAVY, cell='gloss')
    p.box(x - 0.03, FLOOR + 3.0, 0, 0.32, 0.14, M, '#ffffff', cell='g_cyan', mat=1, ao=False)
    p.box(x - 0.03, FLOOR + 9.5, 0, 0.32, 0.1, M, '#ffffff', cell='g_magenta', mat=1, ao=False)
    p.box(x - 0.03, FLOOR + 16, 0, 0.32, 0.1, M, '#ffffff', cell='g_cyan', mat=1, ao=False)
    for i in range(3):  # shell panels between the light lines
        z = -4.6 + i * 4.6
        rbox(p, x - 0.08, FLOOR + 3.4, z, 0.16, 5.6, 4.2, '#e4ebf6', bev=0.08, seg=1, cell='gloss')
        panel(p, x - 0.165, FLOOR + 3.6, z, 3.8, 5.2, 'fu_wall', face='-x')
    z = -M / 2 + 0.2
    rbox(p, x - 0.4, FLOOR, z, 1.0, 24, 0.9, WHITE, bev=0.3, seg=2, cell='gloss')
    p.box(x - 0.92, FLOOR + 1, z, 0.1, 22, 0.14, '#ffffff', cell='g_cyan', mat=1, ao=False)
    frame_picture(p, x - 0.1, FLOOR + 12.6, 2.4, 2.4, 3.4, 'fu_poster', frame=WHITE, face='-x', cell='gloss',
                  border=0.16, mat=1)
    return p


def build():
    return [C.conveyor_drive(CONV, name='conv'), C.conveyor(CONV, True, 'convLite'), ctr_a(), ctr_b(), ctr_c(),
            C.counter_lite(CTR), server_tower(), drone(), holo_pillar(), lamp(), wall()]


LOD = {'conv': 'convLite', 'ctrA': 'ctrLite', 'ctrB': 'ctrLite', 'ctrC': 'ctrLite'}
