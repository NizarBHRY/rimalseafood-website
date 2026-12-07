# Hero upgrade: liquid reveal, "from the case to your table"

A design review of rimalseafood.com, the effect chosen for it, and how it is built.

> **Source of the analysis.** This environment's network blocks rimalseafood.com, so the live pages could not be fetched. The analysis comes from this repository, which is what Netlify deploys from `main`. The sizes and timings below come from local production builds (`npm run build` + `astro preview`), not from field data.

---

## 1. The site today

**Structure.** Astro 7, static, deployed on Netlify.

| Part | What it holds |
|---|---|
| Top bar | Hours, phone and directions; sticky on desktop |
| Header | Logo; Menu · Fish Market · Visit · Rewards; *Order delivery* |
| Phone bottom bar | Call · Order · Directions · Menu |
| Homepage, in order | Hero → Today's Catch (dark band, market list, sold-out items struck through) → Catch Your Plate (3 steps, pinned sideways scroll on desktop) → Menu preview (category chips) → Our Story (stats) → Gallery strip → Visit facts |
| Other pages | `/menu` (searchable, rebuilt from the staff dashboard every 15 min), `/market`, `/visit`, `/rewards`, staff `/manage.html`, printed-menu PDFs behind a QR code |

**Brand: "Sand & Sea".**
- **Colors:** sand `#efe6d6` and ink `#0f1c26`. Saffron `#d4733f` is used only for actions. Brass `#b08d57` draws the hairlines and sea-glass `#2f6f6a` colors the links.
- **Type:** Fraunces (display serif) and IBM Plex Sans (body), with Reem Kufi for the Arabic eyebrows.
- **Signature details:**
  - Arabic over English section labels ("Where Beirut meets Cairo")
  - arch-shaped photo frames
  - a small wave in the dividers
  - sand-grain texture
- **Imagery:** real phone photos of the case and the plates, mostly overhead, warm and generous. Some Unsplash stock remains.
- **Tone:** plain, warm and direct, e.g. "Walk in or call ahead."

**Motion rules already in the code** (`src/motion/tokens.ts`):
- 200 ms or less
- transform and opacity only
- "nothing moves just to decorate"
- reduced motion means no movement

Any new effect has to respect these rules or argue for an exception.

**Performance bottlenecks** (local build):
1. **Hero photo weight.** `market-case-1200.webp` weighs 253 KB, and the "1600w" file is the same file because the source is only 973 px wide. On a 2× desktop the LCP image is 253 KB. Re-encoding it (AVIF, or WebP at q≈70) would roughly halve that.
2. **GSAP everywhere.** About 47 KB gz of GSAP + ScrollTrigger loads on every page, for a handful of small effects.
3. **Stock photos from a second origin.** Catch Your Plate and some menu photos come from images.unsplash.com: an extra connection, less control over caching, and stock pictures where real ones would build trust.
4. **Fonts.** Phones download 6 font files (162 KB), including Plex Arabic 500 (45 KB) for a few words.

**UX gaps for a seafood restaurant:**
1. **Booking is phone-only.** In the hero, the number was buried in a sentence rather than shown as a button. There is no online reservation or request form, so someone browsing after closing time can't book. *(The button is fixed here; online booking is still to do.)*
2. **The hero led with the wrong action.** Its main button was *Catch Your Plate*, a concept first-time visitors don't know yet; what they come for is the menu and a table. *(Fixed: Menu is now the main button, Reserve second.)*
3. **No reviews or ratings anywhere** (`googleReviewUrl` is empty). Trust matters a lot when people are choosing where to buy fish.
4. **"Today's catch" is fixed at build time**, so the freshness promise can lag behind the case.
5. **Stock photos sit next to real ones**, which weakens "what you see is what we serve".

---

## 2. Which effect, and why

**Chosen: #2 Liquid cursor reveal (desktop) + #10 Liquid scroll transition (phones), as one idea.** Liquid uncovers the cooked dishes under the raw fish in the market case.

- **It is the product, not decoration.** Rimal's pitch is "pick your fish from the case, we cook it". The effect shows exactly that, so it passes the site's own rule that nothing moves just to decorate.
- **It is made of the food photography.** There are no 3D models, particles or rendered fish: just two real photos, the case and the table. Effects built on 3D models (#3, #4, #7) would replace the appetizing photos with plasticky renders.
- **It matches the brand.** *Rimal* means sand: the brand is sand and sea, and its dividers already carry a wave. Water fits the brand; neon and sci-fi don't.
- **It never gets in the way of the user's intent.** It sits beside the Menu / Reserve / Order buttons, never covers them, never takes over the scroll, and never gates content.
- **Phones get their own version.** Touch screens have no cursor, so phones get the scroll version of the same reveal: a waterline rises as the photo crosses the screen. It is pure CSS on the compositor, with no JavaScript at all.
- **Accessibility.** A real switch, "Show it cooked", does the same thing for keyboard and screen-reader users, under reduced motion, and with JavaScript off.

**Why the others don't fit:**

| # | Effect | Problem for Rimal |
|---|---|---|
| 1 | Agentic build | Reads as an AI or tech demo, and it delays the content. Diners want the menu now. |
| 3 | Particle disintegration | Needs 3D food models, and food bursting into particles isn't appetizing. Heavy WebGL. |
| 4 | Exploded view | A trope for gadgets and sneakers. A fish taken apart layer by layer is off-putting, and it takes over the scroll. |
| 5 | 3D page fly-through | Tilting the page hurts the readability of dishes and prices, risks motion sickness, and fights native scrolling, which the site promises to keep. |
| 6 | Object click momentum | Toy-like. On a restaurant site, clicks should book or order, not throw things around. Adds a physics library. |
| 7 | 3D product flip | Built for a single product, and Rimal has 60+ dishes. Scanned food looks worse than their photos. |
| 8 | Hyperspace tunnel | Neon sci-fi is the opposite of a warm Mediterranean room, and it's GPU-heavy. |
| 9 | Spiral gallery | Hides prices and details, works poorly on phones and keyboards, and the existing gallery strip already does the job. |

---

## 3. What was built

| File | Role |
|---|---|
| `src/components/hero/LiquidReveal.tsx` | Preact component (like the site's other islands): markup, the switch, pointer handling. Motion uses Framer Motion's framework-free core: `springValue` for the trail's liquid lag, `animate` for the flood. |
| `src/components/hero/liquid-mask.ts` | Canvas 2D engine: drops, evaporation, the rippled flood, a cover-fit photo |
| `src/components/hero/liquid-reveal.css` | Arch frame, wavy waterline, scroll-driven animation, tag, switch |
| `src/pages/index.astro` | Hero uses the island. CTAs are now **See the menu** · **Reserve · (347) 497-4002** · Order delivery. *Catch Your Plate* moves under the photo. |
| `astro.config.mjs` | The Preact integration also covers `src/components/hero/`. The pattern starts with `**/` because Astro checks server-rendered components by absolute path. |
| `tests/liquid-reveal.spec.ts` | 11 tests: switch, keyboard, trail, flood, reduced motion, phone scroll, no-JS, island script not loaded on phones, LCP attributes, CTA order |
| `tests/motion.spec.ts` | The 450 ms duration check now skips scroll-driven animations, which follow the scroll rather than the clock |

**Behavior by situation:**

| Situation | What happens | JS for the effect |
|---|---|---|
| Mouse, motion allowed | Cursor leaves a liquid trail that reveals the dishes; drops spread and evaporate (0.7 s). The switch floods the frame from the cursor with the site's press spring. | ~39 KB gz, loaded after the page |
| Phone or tablet, stacked layout | The waterline rises 1:1 with scrolling while the photo crosses the screen, and the tag swaps to "On your table" | **0** |
| Reduced motion (any device) | Nothing moves; the switch swaps the photo instantly | 0 |
| JavaScript off | The switch works (checkbox + CSS `:has()`) | 0 |
| No scroll-driven animation support (Firefox today) | The switch only | 0 |

**One documented exception to the house rules:** the evaporating trail (0.7 s) and the flood spring (~450 ms) run longer than 200 ms. Both answer the user's own input and never delay content, and the spring is the same one buttons already use on release. If 200 ms must hold everywhere, set `LIFE` in `liquid-mask.ts` to 200.

---

## 4. Performance and fallbacks

- **LCP is untouched.** The market-case photo is still server-rendered HTML with `fetchpriority="high"`, never hidden, and never waiting on a script. Locally the LCP is that photo on desktop (136 ms) and the H1 on phones (80 ms).
- **Phones download no script for it.** `client:media="(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)"` hydrates only on mouse devices with motion allowed. A test asserts that phones never request the component or its renderer.
- **What desktop downloads:** about 39 KB gz in all. Framer Motion's animation core is ~28 KB of that, and Preact (runtime, hooks, renderer) ~8 KB. These are module scripts that load after parsing and don't block rendering. The first version used React, which came to ~80 KB. **Remaining win:** replacing Framer Motion with a 20-line spring would bring it to about 10 KB.
- **Page weight:** CSS +0.9 KB gz; HTML +2.9 KB gz, mostly the island's serialized props.
- **Cooked photo:** `loading="lazy" fetchpriority="low"`, so it never competes with the LCP photo. On desktop it is fetched once the island hydrates.
- **Canvas cost:**
  - device-pixel-ratio capped at 1.5
  - at most 90 drops
  - frames run only while something changes (evaporating, settling, flooding); the loop stops itself
  - no WebGL and no per-pixel CPU work
- **Phone scroll effect:** transform-only, scroll-driven CSS that runs on the compositor and is gated by `@supports`, reduced motion, touch input and stacked layout.
- **Not measured here:** real-network load time. The 2 s target should be checked with Lighthouse or WebPageTest on the Netlify deploy preview. The hero photo re-encode in §1 is the biggest lever for it.

**Recommended next steps** (not in this change):
1. Re-encode the hero photo (−120 KB on the LCP).
2. Add online booking: OpenTable, Resy or Tock, or at least a request form.
3. Show Google reviews.
4. Replace the remaining stock photos with Rimal's own.
5. Drop Plex Arabic 500 on phones (45 KB).
