// Inline SVG glyphs for UI chrome (crisp at any size, identical on every OS; color = currentColor).
// Object icons (coin, upgrades, businesses, kitchens, stations, obstacles) are 3D renders: render/UiIcons.ts.

const S = (body: string, fill = false) =>
  `<svg class="gl" viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"'}>${body}</svg>`;

export const G = {
  pause: S('<rect x="5" y="4" width="5" height="16" rx="2"/><rect x="14" y="4" width="5" height="16" rx="2"/>', true),
  play: S('<path d="M7.5 4.6c0-1.2 1.3-1.9 2.3-1.3l10.1 6.9c.9.6.9 2 0 2.6L9.8 20.7c-1 .7-2.3 0-2.3-1.3z"/>', true),
  back: S('<path d="M15 5l-7 7 7 7"/>'),
  next: S('<path d="M9 5l7 7-7 7"/>'),
  close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: S('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  arrow: S('<path d="M4 12h15M13 6l6 6-6 6"/>'),
  up: S('<path d="M12 19V6M6 11l6-6 6 6"/>'),
  lock: S('<path d="M7 10V8a5 5 0 0 1 10 0v2h.5A2.5 2.5 0 0 1 20 12.5v6a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-6A2.5 2.5 0 0 1 6.5 10zm3 0h4V8a2 2 0 0 0-4 0z"/>', true),
  star: S('<path d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>', true),
  restart: S('<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/>'),
  sound: S('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>'),
  soundOff: S('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  music: S('<path d="M9 17.5V6l11-2.5v11.5" /><circle cx="6.5" cy="17.5" r="2.8" fill="currentColor"/><circle cx="17.5" cy="15" r="2.8" fill="currentColor"/>'),
  musicOff: S('<path d="M9 17.5V6l11-2.5v6" /><circle cx="6.5" cy="17.5" r="2.8" fill="currentColor"/><path d="M15 14l5 5M20 14l-5 5"/>'),
  trash: S('<path d="M4 7h16M10 3.5h4M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>'),
  clock: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  infinity: S('<path d="M12 12c-2-2.8-3.6-4.2-5.5-4.2a4.2 4.2 0 0 0 0 8.4c1.9 0 3.5-1.4 5.5-4.2s3.6-4.2 5.5-4.2a4.2 4.2 0 0 1 0 8.4c-1.9 0-3.5-1.4-5.5-4.2z"/>'),
  flag: S('<path d="M5 21V4"/><path d="M5 4.5h12l-2.5 4 2.5 4H5" fill="currentColor"/>'),
  /** Cartoon pointing hand for the drag hint (white glove, dark outline). */
  hand: `<svg class="gl hand-svg" viewBox="0 0 64 72" aria-hidden="true"><g stroke="#3a2414" stroke-width="6" stroke-linejoin="round" fill="#3a2414">
    <rect x="22" y="4" width="13" height="38" rx="6.5"/><rect x="14" y="30" width="36" height="34" rx="13"/><rect x="34" y="27" width="11" height="20" rx="5.5"/><rect x="43" y="30" width="10" height="20" rx="5"/>
    <rect x="5" y="36" width="20" height="11" rx="5.5" transform="rotate(32 15 41)"/></g>
    <g fill="#ffffff"><rect x="22" y="4" width="13" height="38" rx="6.5"/><rect x="14" y="30" width="36" height="34" rx="13"/><rect x="34" y="27" width="11" height="20" rx="5.5"/><rect x="43" y="30" width="10" height="20" rx="5"/>
    <rect x="5" y="36" width="20" height="11" rx="5.5" transform="rotate(32 15 41)"/></g>
    <path d="M26 10h5" stroke="#e8dccd" stroke-width="3" stroke-linecap="round"/></svg>`,
} as const;

export type GlyphId = keyof typeof G;
