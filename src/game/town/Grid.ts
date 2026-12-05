// Burger Town / empire collision: an occupancy grid (1 m cells by default) over the town bounds, baked from AABBs (plots, buildings, props,
// water, locked districts). The player is a kinematic circle approximated by its bounding square; moves are
// axis-separated so it slides along walls. No physics library, no allocations per move.

export class Grid {
  readonly minX: number;
  readonly minZ: number;
  readonly w: number;
  readonly h: number;
  /** Cell size (m). */
  readonly cell: number;
  private inv: number;
  /** Static blocks (rebuilt only when the town layout changes). */
  private base: Uint8Array;
  /** Base + dynamic layers (locked districts): what moves test against. */
  private cells: Uint8Array;

  constructor(bounds: readonly [number, number, number, number], cell = 1) {
    this.cell = cell;
    this.inv = 1 / cell;
    this.minX = Math.floor(bounds[0]);
    this.minZ = Math.floor(bounds[1]);
    this.w = Math.ceil((Math.ceil(bounds[2]) - this.minX) * this.inv);
    this.h = Math.ceil((Math.ceil(bounds[3]) - this.minZ) * this.inv);
    this.base = new Uint8Array(this.w * this.h);
    this.cells = new Uint8Array(this.w * this.h);
  }

  clear(): void { this.base.fill(0); this.cells.fill(0); }

  /** Marks every cell the rect touches as blocked (static layer). */
  block(x0: number, z0: number, x1: number, z1: number): void { this.mark(this.base, x0, z0, x1, z1, 1); }

  /** Frees the cells inside the rect (static layer; e.g. a bridge over the water). */
  open(x0: number, z0: number, x1: number, z1: number): void { this.mark(this.base, x0, z0, x1, z1, 0); }

  /** Copies the static layer, then blocks the given rects (locked districts). */
  compose(dynamic: ReadonlyArray<readonly [number, number, number, number]>): void {
    this.cells.set(this.base);
    for (const r of dynamic) this.mark(this.cells, r[0], r[1], r[2], r[3], 1);
  }

  private mark(arr: Uint8Array, x0: number, z0: number, x1: number, z1: number, v: number): void {
    const k = this.inv;
    const i0 = Math.max(0, Math.floor((x0 - this.minX) * k)), i1 = Math.min(this.w - 1, Math.ceil((x1 - this.minX) * k) - 1);
    const j0 = Math.max(0, Math.floor((z0 - this.minZ) * k)), j1 = Math.min(this.h - 1, Math.ceil((z1 - this.minZ) * k) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) arr[j * this.w + i] = v;
  }

  /** True if a square of half-size r at (x, z) overlaps a blocked cell or leaves the grid. */
  blocked(x: number, z: number, r: number): boolean {
    const k = this.inv;
    const i0 = Math.floor((x - r - this.minX) * k), i1 = Math.floor((x + r - this.minX) * k);
    const j0 = Math.floor((z - r - this.minZ) * k), j1 = Math.floor((z + r - this.minZ) * k);
    if (i0 < 0 || j0 < 0 || i1 >= this.w || j1 >= this.h) return true;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.cells[j * this.w + i]) return true;
    return false;
  }

  /**
   * Moves `p` by (dx, dz) with axis-separated slide. A position that already overlaps a block (spawned inside,
   * a district just locked around it) may move freely until it is out. Writes the result into p.
   */
  move(p: { x: number; z: number }, dx: number, dz: number, r: number): void {
    const stuck = this.blocked(p.x, p.z, r);
    if (dx !== 0) {
      const nx = p.x + dx;
      if (stuck || !this.blocked(nx, p.z, r)) p.x = nx;
      else {
        // close the gap to the wall in small steps (steps are tiny at 60 Hz, at most a few iterations)
        const s = Math.sign(dx) * 0.05;
        for (let k = 0; k < 8 && Math.abs(s) * (k + 1) <= Math.abs(dx) && !this.blocked(p.x + s, p.z, r); k++) p.x += s;
      }
    }
    if (dz !== 0) {
      const nz = p.z + dz;
      if (stuck || !this.blocked(p.x, nz, r)) p.z = nz;
      else {
        const s = Math.sign(dz) * 0.05;
        for (let k = 0; k < 8 && Math.abs(s) * (k + 1) <= Math.abs(dz) && !this.blocked(p.x, p.z + s, r); k++) p.z += s;
      }
    }
  }

  /** Nearest free point to (x, z) by a small ring search (spawn safety). */
  nearestFree(x: number, z: number, r: number, out: { x: number; z: number }): void {
    out.x = x; out.z = z;
    if (!this.blocked(x, z, r)) return;
    for (let rad = 1; rad <= 12; rad++) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const px = x + Math.cos(ang) * rad, pz = z + Math.sin(ang) * rad;
        if (!this.blocked(px, pz, r)) { out.x = px; out.z = pz; return; }
      }
    }
  }
}
