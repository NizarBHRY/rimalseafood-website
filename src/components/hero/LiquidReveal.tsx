/** @jsxImportSource react */
// Hero photo: "from the case to your table". The market-case photo (raw fish
// on ice) sits over a photo of the same kitchen's cooked dishes, and liquid
// uncovers one from the other. Same story, a different input on each device:
//
//   Everyone        A switch, "Show it cooked", fills the frame with the cooked
//                   photo. Plain HTML checkbox + CSS :has(), so it works with no
//                   JavaScript, by keyboard, and with reduced motion (instant).
//   Phones, touch   A waterline rises over the photo as you scroll past it.
//                   CSS scroll-driven animation (transform only, on the
//                   compositor); no JavaScript, React is never downloaded.
//   Mouse, motion   This component hydrates (client:media in index.astro): the
//                   cursor leaves a liquid trail that reveals the cooked dishes
//                   and evaporates; the switch floods the frame from the cursor.
//
// The market-case photo is the page's LCP image. It is server-rendered with
// fetchpriority="high" and never waits on, or is hidden by, this script.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { animate, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { DURATION, EASE_IN, SPRING } from '../../motion/tokens';
import { LiquidMask } from './liquid-mask';
import './liquid-reveal.css';

export interface RevealPhoto {
  src: string;
  srcSet: string;
  alt: string;
  width: number;
  height: number;
}

interface Props {
  /** The photo shown first (the LCP image). */
  before: RevealPhoto;
  /** The photo the liquid reveals. */
  after: RevealPhoto;
  sizes: string;
  /** Labels on the photo for each state, e.g. "In the case" / "On your table". */
  beforeTag: string;
  afterTag: string;
  switchLabel: string;
  note: string;
  link: { href: string; label: string };
}

/** Devices that get the cursor trail. Keep in step with client:media in index.astro. */
export const LIVE_MEDIA = '(hover: hover) and (pointer: fine)';

/** The trail follows the cursor through a soft spring: liquid lags a little. */
const TRAIL_SPRING = { stiffness: 220, damping: 26, mass: 0.6 } as const;

export default function LiquidReveal({ before, after, sizes, beforeTag, afterTag, switchLabel, note, link }: Props) {
  const reduce = useReducedMotion();
  const [fine, setFine] = useState(false);
  const [on, setOn] = useState(false);
  const live = fine && !reduce;

  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const afterImg = useRef<HTMLImageElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const engine = useRef<LiquidMask | null>(null);
  const inside = useRef(false);
  const flooding = useRef(false);
  const wake = useRef<() => void>(() => {});

  // Cursor position (px, py) and the spring-smoothed point the trail follows.
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, TRAIL_SPRING);
  const sy = useSpring(py, TRAIL_SPRING);
  // 0..1: how much of the frame the switch has flooded.
  const flood = useMotionValue(0);

  // After hydration: which device is this, and was the switch flipped before
  // the script arrived? (The checkbox is uncontrolled, so the DOM is the truth.)
  useEffect(() => {
    const mq = matchMedia(LIVE_MEDIA);
    const sync = () => setFine(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    if (input.current?.checked) setOn(true);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // The render loop. It runs only while something changes (a drop evaporating,
  // the trail spring settling, the flood moving) and stops itself otherwise.
  useEffect(() => {
    if (!live || !canvas.current || !afterImg.current) return;
    const mask = new LiquidMask(canvas.current, afterImg.current);
    engine.current = mask;
    let raf = 0;

    const tick = () => {
      const now = performance.now();
      if (inside.current) {
        const p = { x: sx.get(), y: sy.get() };
        mask.head = p;
        mask.stamp(p.x, p.y, now);
      }
      const busy = mask.draw(now, flood.get()) || flooding.current || sx.isAnimating() || sy.isAnimating();
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };

    const ro = new ResizeObserver(() => {
      mask.resize();
      wake.current();
    });
    ro.observe(canvas.current);

    // The cooked photo is lazy (it must not compete with the LCP photo); on a
    // desktop that will use it, fetch it now and repaint once it arrives.
    const img = afterImg.current;
    img.loading = 'eager';
    const onLoad = () => wake.current();
    img.addEventListener('load', onLoad);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      img.removeEventListener('load', onLoad);
      engine.current = null;
      wake.current = () => {};
    };
  }, [live, sx, sy, flood]);

  // The switch: flood the frame from the cursor (or the centre) with the
  // site's press spring; recede with the exit curve.
  useEffect(() => {
    const mask = engine.current;
    if (!live || !mask) return;
    if (on) mask.origin = mask.head ? { ...mask.head } : mask.centre;
    flooding.current = true;
    wake.current();
    const controls = animate(
      flood,
      on ? 1 : 0,
      on
        ? { type: 'spring', stiffness: SPRING.stiffness, damping: SPRING.damping, restDelta: 0.001 }
        : { duration: DURATION.exit, ease: [...EASE_IN] },
    );
    controls.then(() => {
      flooding.current = false;
      wake.current();
    });
    return () => controls.stop();
  }, [on, live, flood]);

  const local = (e: PointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const enter = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const p = local(e);
    // Start the trail where the cursor came in, not where it last left.
    px.set(p.x);
    py.set(p.y);
    sx.jump(p.x);
    sy.jump(p.y);
    inside.current = true;
    wake.current();
  };
  const move = (e: PointerEvent) => {
    if (!inside.current) return enter(e);
    const p = local(e);
    px.set(p.x);
    py.set(p.y);
    wake.current();
  };
  const leave = () => {
    if (!inside.current) return;
    inside.current = false;
    engine.current?.release(performance.now());
    wake.current();
  };

  return (
    <figure className="reveal" data-live={live ? '' : undefined}>
      <div
        className="reveal-frame"
        ref={frame}
        onPointerEnter={live ? enter : undefined}
        onPointerMove={live ? move : undefined}
        onPointerLeave={live ? leave : undefined}
      >
        <img
          className="reveal-before"
          src={before.src}
          srcSet={before.srcSet}
          sizes={sizes}
          width={before.width}
          height={before.height}
          alt={before.alt}
          fetchPriority="high"
          decoding="async"
        />
        <div className="reveal-water">
          <img
            ref={afterImg}
            src={after.src}
            srcSet={after.srcSet}
            sizes={sizes}
            width={after.width}
            height={after.height}
            alt={after.alt}
            loading="lazy"
            fetchPriority="low"
            decoding="async"
          />
        </div>
        {live && <canvas ref={canvas} className="reveal-canvas" aria-hidden="true" />}
        <p className="reveal-tag" aria-hidden="true">
          <span className="reveal-tag-before">{beforeTag}</span>
          <span className="reveal-tag-after">{afterTag}</span>
        </p>
      </div>
      <figcaption className="reveal-caption">
        <label className="reveal-switch">
          <input ref={input} type="checkbox" role="switch" onChange={(e) => setOn(e.currentTarget.checked)} />
          <span className="reveal-switch-track" aria-hidden="true" />
          {switchLabel}
        </label>
        <p className="reveal-note">
          {note} <a href={link.href}>{link.label}</a>
          <span className="reveal-hint reveal-hint--scroll"> Or scroll on, and watch it cook.</span>
          {live && <span className="reveal-hint"> Or run your cursor over the fish.</span>}
        </p>
      </figcaption>
    </figure>
  );
}
