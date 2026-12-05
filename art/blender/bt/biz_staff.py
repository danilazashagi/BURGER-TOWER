"""Rigid staff figures for the plaza businesses (town person builder, brand uniforms). 1.75 m, facing +z."""
from . import town_props as TP

SKIN, HAIR = TP.SKIN, TP.HAIR


def staff_props():
    P = TP.person
    out = [
        P('prop_staff_chef', '#ffffff', '#3a3a44', SKIN[1], HAIR[0], hat='chef', extra='apron'),
        P('prop_staff_cashier', '#e8342a', '#2a2a34', SKIN[0], HAIR[1], hat='cap', extra='apron'),
        P('prop_staff_diner', '#19b3a6', '#2a2a34', SKIN[2], HAIR[3], 'bun', extra='apron'),
        P('prop_staff_barista', '#f2c14e', '#5a3a26', SKIN[3], HAIR[0], 'short', extra='apron'),
        P('prop_staff_waiter', '#1f3d33', '#1c1c22', SKIN[0], HAIR[2], 'short', extra='suit'),
        P('prop_staff_worker', '#2f6fc0', '#2a3550', SKIN[1], None, hat='hard', extra='vest'),
        P('prop_staff_doorman', '#1d3a7a', '#1c1c22', SKIN[2], None, hat='top', extra='suit'),
        P('prop_staff_fiesta', '#ff4f9a', '#2a3550', SKIN[2], HAIR[0], 'long', extra='apron'),
        P('prop_staff_noodle', '#b8231c', '#1c1c22', SKIN[1], HAIR[3], 'short', extra='apron'),
        P('prop_staff_sailor', '#ffffff', '#1d3a7a', SKIN[0], HAIR[1], 'short', hat='beanie'),
    ]
    return {o.name: o for o in out}
