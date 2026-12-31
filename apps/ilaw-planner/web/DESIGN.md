# ILAW design rules

ILAW means light. Night is navy, and the lamp is the only bright thing on the screen.

- **Colors:** the `--ilaw-*` list in `src/index.css`. Orange (lamp) marks the one main action on a screen, what is chosen now, and nothing else. App icons keep their own colors; the cards behind them stay navy.
- **Landing page:** the Kiln look of Hallmark: near-black ground, cream Gloock titles, one ember button, light only where the lamp is (`--k-*` in `src/landing.css`).
- **Login:** one slab of clear, thick glass over a wall of dark stone fragments. The stones float as on water, sink under the mouse or a finger and bob back up; on touch screens they are also pressed by themselves (`src/lib/stones.ts`: three.js, d3-delaunay, GSAP); the slab is ray-traced (`src/vendor/liquid-glass`, MIT) and leans a little with each press, so the light slides. White and gray light only: no colors in the glass. It lies still while someone types. Reduced motion, old phones and slow devices get a still picture (`src/lib/lens.ts`).
- **Two moods:** landing page and Home are night. Pages where teachers type or read for long (forms, finished plans, store) are light paper.
- **Type:** Bricolage for big titles only. The body font for everything else, 16px or more for reading. No all-capital labels.
- **One idea per screen.** One orange button. Sizes and space show importance, not more boxes or colors.
- **Buttons:** at least 44px tall, with a visible outline when reached by keyboard.
- **Motion:** only when something opens or changes, and off when the phone asks for less motion.
- **Honest:** real ILAW screens and samples only. No made-up ratings, users or quotes.

Checked with Hallmark (MIT, github.com/Nutlope/hallmark).
