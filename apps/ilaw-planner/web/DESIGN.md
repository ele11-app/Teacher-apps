# ILAW design rules

ILAW means light. Night is navy, and the lamp is the only bright thing on the screen.

- **Colors:** the `--ilaw-*` list in `src/index.css`. Orange (lamp) marks the one main action on a screen, what is chosen now, and nothing else. App icons keep their own colors; the cards behind them stay navy.
- **Landing page:** the Kiln look of Hallmark: near-black ground, cream Gloock titles, one ember button, light only where the lamp is (`--k-*` in `src/landing.css`).
- **Login:** one slab of thick liquid glass over dark stone (its edge bends the background, `src/lib/lens.ts`), black and white with the flame as the only color (`--g-*` in `src/login.css`). The slanted light glass sweeps over the card only when changing between Sign in and Create account.
- **Two moods:** landing page and Home are night. Pages where teachers type or read for long (forms, finished plans, store) are light paper.
- **Type:** Bricolage for big titles only. The body font for everything else, 16px or more for reading. No all-capital labels.
- **One idea per screen.** One orange button. Sizes and space show importance, not more boxes or colors.
- **Buttons:** at least 44px tall, with a visible outline when reached by keyboard.
- **Motion:** only when something opens or changes, and off when the phone asks for less motion.
- **Honest:** real ILAW screens and samples only. No made-up ratings, users or quotes.

Checked with Hallmark (MIT, github.com/Nutlope/hallmark).
