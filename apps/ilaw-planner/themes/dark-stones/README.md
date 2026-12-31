# ILAW theme: Dark Stones

Saved December 31, 2026. A copy to keep: ILAW itself does not read this folder, so changing the app does not change it.

Dark stone fragments float like pieces on water behind one slab of clear, thick glass. The stones sink under the mouse or a
finger and bob back up. On touch screens they also move by themselves. White and gray light only. Pictures: `preview/`.

## What is here

- `src/lib/stones.ts`: the stones (the background).
- `src/lib/liveglass.ts`: joins the stones and the glass, and follows the mouse and the finger.
- `src/vendor/liquid-glass/`: the glass (MIT license, keep the LICENSE file).
- `src/lib/lens.ts` and `public/login/`: the still picture for old or slow devices.
- `src/Login.tsx`, `src/login.css`: the login page as it was, with the colors at the top of the CSS file.

## To use it again

1. Copy `src/` and `public/` over the same places in `apps/ilaw-planner/web`. For the background only, copy `src/lib`,
   `src/vendor` and `public`, and call `startLiveGlass` from the page (see the end of `useEffect` in `Login.tsx`).
2. Packages: `three` 0.188.0, `d3-delaunay` 6, `gsap` 3.15 (and `@types/three`, `@types/d3-delaunay`).
3. If `Login.tsx` has changed since, take only its look: sign-in rules may be newer in the app.
