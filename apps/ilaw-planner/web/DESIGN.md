# ILAW design rules

ILAW means light. Night is navy, and the lamp is the only bright thing on the screen.

- **Colors:** the `--ilaw-*` list in `src/index.css`. Orange (lamp) marks the one main action on a screen, what is chosen now, and nothing else. App icons keep their own colors; the cards behind them stay navy.
- **Landing page:** the Kiln look of Hallmark: near-black ground, cream Gloock titles, one ember button, light only where the lamp is (`--k-*` in `src/landing.css`).
- **Login:** one slab of thick, ray-traced glass (`src/vendor/liquid-glass`, MIT) over a background that moves. The background is chosen by `THEME` in `src/lib/backdrop.ts`: `books` (now; a pile of open books, pages turn the way the hand moves, `src/lib/books.ts`) or `stones` (floating stone fragments, `src/lib/stones.ts`; also kept in `themes/dark-stones`). The glass leans a little, has no colors at its edge, and lies still while someone types. On touch screens the background also moves by itself. Reduced motion, old phones and slow devices get a still picture (`src/lib/lens.ts`).
- **Home ("Payapa"):** `src/Home.tsx`, `src/home.css`. Warm paper, brown-orange (`--h-amber`) for the one action, Newsreader upright (never italic) for titles, Figtree for the rest. Every part lies on its own slab of thick glass (`.gl`, painted by `src/lib/glass.ts`), over loose book pages that drift. The background (`src/lib/sky.ts`) is shared with the login: when a teacher signs in, the wind takes the pages out of the books and the same pages drift on behind Home. The glass is shared too: the login box draws together into a drop of water in the middle, waits until Home is ready, then splits and flows to the boxes (`gather`, `split`). The glass program (`src/vendor/liquid-glass/slab.ts`) must stay small: a large one is never ready on some Windows graphics cards, and then nothing moves. New effects get a program of their own, prepared after the glass is on the screen. `#/signin/look` with `?check` before the `#` shows what a device does. Never add a second WebGL glass, never cover the background with a solid page color, and never switch lights or shadows on or off while something moves: each of these shows as a flash or a stop.
- **Moods:** the landing page is night. Login and Home are warm paper and glass. Pages where teachers type or read for long (forms, finished plans, store) are light paper.
- **Type:** Bricolage for big titles only. The body font for everything else, 16px or more for reading. No all-capital labels.
- **One idea per screen.** One orange button. Sizes and space show importance, not more boxes or colors.
- **Buttons:** at least 44px tall, with a visible outline when reached by keyboard.
- **Motion:** only when something opens or changes, and off when the phone asks for less motion.
- **Honest:** real ILAW screens and samples only. No made-up ratings, users or quotes.

Checked with Hallmark (MIT, github.com/Nutlope/hallmark).
