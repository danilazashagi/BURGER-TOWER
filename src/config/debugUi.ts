// Dev / test UI switches. Turn `fps` off for release builds (or `?fps=0` per page load; `?fps=1` forces it on).

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('fps') : null;

/** Release default of the FPS readout (dev phase: on). */
const FPS_DEFAULT = true;

export const DEBUG_UI = {
  /** FPS readout under the pause button (runs, plaza, menus). */
  fps: q === '0' ? false : q === '1' ? true : FPS_DEFAULT,
  /** Averaging window and update rate of the readout (s). */
  fpsWindow: 0.25,
} as const;
