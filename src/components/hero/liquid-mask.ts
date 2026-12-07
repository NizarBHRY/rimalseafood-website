// The drawing engine behind the hero's liquid reveal (LiquidReveal.tsx).
// Plain 2D canvas, no WebGL: each frame paints soft "drops" where the cursor
// has been, then fills them with the cooked-dish photo (source-in), so the
// photo only shows through the liquid. Drops spread a little and evaporate.
//
// Cost: one canvas the size of the photo (device pixel ratio capped at 1.5),
// a few dozen radial gradients per frame, and frames only while something is
// changing. The component stops the loop the moment draw() returns false.

interface Drop {
  x: number;
  y: number;
  r: number;
  born: number;
}

/** How long a drop takes to evaporate, in ms. */
const LIFE = 700;
/** Oldest drops are dropped past this, so a scribbling cursor stays cheap. */
const MAX_DROPS = 90;
/** Drops are stamped this far apart (x radius), so fast moves leave no gaps. */
const SPACING = 0.35;
/** Device pixel ratio ceiling: sharper than this costs fill rate for nothing. */
const MAX_DPR = 1.5;

export class LiquidMask {
  private ctx: CanvasRenderingContext2D;
  private drops: Drop[] = [];
  private last: { x: number; y: number } | null = null;
  private dpr = 1;
  private w = 0;
  private h = 0;

  /** Where the cursor rests (a drop that doesn't evaporate), or null. */
  head: { x: number; y: number } | null = null;
  /** Centre of the full flood the switch sets off. */
  origin = { x: 0, y: 0 };

  constructor(
    private canvas: HTMLCanvasElement,
    private photo: HTMLImageElement,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  /** Match the canvas to its box. Call on mount and whenever the box resizes. */
  resize() {
    const { width, height } = this.canvas.getBoundingClientRect();
    this.w = width;
    this.h = height;
    this.dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
  }

  /** Drop radius: about an eighth of the photo, never tiny. */
  get radius() {
    return Math.max(36, this.w * 0.13);
  }

  /** Add drops along the path from the last point to (x, y). */
  stamp(x: number, y: number, now: number) {
    const r = this.radius;
    const step = r * SPACING;
    const from = this.last ?? { x, y };
    const dist = Math.hypot(x - from.x, y - from.y);
    if (this.last && dist < step) return;
    const n = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      this.drops.push({ x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t, r, born: now });
    }
    if (this.drops.length > MAX_DROPS) this.drops.splice(0, this.drops.length - MAX_DROPS);
    this.last = { x, y };
  }

  /** The cursor left: its resting drop evaporates like the rest, and the next
   *  stamp starts a new stroke. */
  release(now: number) {
    if (this.head) this.drops.push({ ...this.head, r: this.radius, born: now });
    this.head = null;
    this.last = null;
  }

  /** Centre of the canvas, in CSS pixels. */
  get centre() {
    return { x: this.w / 2, y: this.h / 2 };
  }

  /** True while drops are still evaporating (the caller keeps animating). */
  get wet() {
    return this.drops.length > 0;
  }

  /**
   * Paint one frame. `flood` is 0..1: the share of the photo the switch has
   * filled, as a circle with a rippled edge growing from `origin`.
   * Returns true while another frame would look different.
   */
  draw(now: number, flood: number): boolean {
    const { ctx, w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);

    this.drops = this.drops.filter((d) => now - d.born < LIFE);
    const photoReady = this.photo.complete && this.photo.naturalWidth > 0;
    if (!photoReady) return this.wet || this.head !== null;

    let painted = false;
    for (const d of this.drops) {
      const age = (now - d.born) / LIFE;
      // Evaporate (ease-in fade) while spreading out by up to 40%.
      this.drop(d.x, d.y, d.r * (1 + 0.4 * age), (1 - age) ** 1.6);
      painted = true;
    }
    if (this.head) {
      this.drop(this.head.x, this.head.y, this.radius, 1);
      painted = true;
    }
    if (flood > 0.001) {
      this.ripple(flood);
      painted = true;
    }
    if (painted) {
      ctx.globalCompositeOperation = 'source-in';
      this.cover();
      ctx.globalCompositeOperation = 'source-over';
    }
    return this.wet;
  }

  /** A soft round drop: solid core, feathered rim, so overlapping drops pool. */
  private drop(x: number, y: number, r: number, alpha: number) {
    const { ctx } = this;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`);
    g.addColorStop(0.55, `rgba(0,0,0,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /** The flood: a circle whose edge ripples, reaching every corner at 1. */
  private ripple(flood: number) {
    const { ctx, w, h, origin } = this;
    const far = Math.max(
      Math.hypot(origin.x, origin.y),
      Math.hypot(w - origin.x, origin.y),
      Math.hypot(origin.x, h - origin.y),
      Math.hypot(w - origin.x, h - origin.y),
    );
    // 1.1: the ripple's troughs clear the far corner too.
    const R = flood * far * 1.1;
    const STEPS = 72;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    for (let i = 0; i <= STEPS; i++) {
      const a = (i / STEPS) * Math.PI * 2;
      const r = R * (1 + 0.035 * Math.sin(a * 7 + flood * 5));
      const x = origin.x + Math.cos(a) * r;
      const y = origin.y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.fill();
  }

  /** Draw the photo like object-fit: cover, centred. */
  private cover() {
    const { photo, w, h } = this;
    const scale = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
    const dw = photo.naturalWidth * scale;
    const dh = photo.naturalHeight * scale;
    this.ctx.drawImage(photo, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }
}
