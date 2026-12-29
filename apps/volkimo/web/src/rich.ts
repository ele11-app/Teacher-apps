// @ts-nocheck
// Golden-hour light, sky, fog, natural colours and automatic quality for a 3D
// volcano scene. Every scene (the eruption island in volcano.ts and the real
// volcanoes in activity.ts and eruptstyle.ts) makes one of these.
import * as THREE from 'three';
import { LX, LuxFx, STEPS, softShadows, makeSky, mistFloor, skyLight, translucent } from './lux';

export const canRich = (R, hero) => !hero && R.capabilities.isWebGL2;

// Direction to the low sun, for a view from azimuth az: low at the right
// of the screen
export function goldenLight(az) {
  const lr = 0.95,
    lf = 0.2,
    le = 0.5,
    x = lr * Math.cos(az) + lf * Math.sin(az),
    z = -lr * Math.sin(az) + lf * Math.cos(az),
    l = Math.hypot(x, z);
  return new THREE.Vector3((x / l) * Math.cos(le), Math.sin(le), (z / l) * Math.cos(le));
}
// Colours of the lamps at golden hour (also used on the home page)
export function goldenLamps(dl, hemi, studio) {
  dl.color.set(0xffc792);
  dl.intensity = 1.7;
  hemi.color.set(0xb4bfd2);
  hemi.groundColor.set(0x5a5442);
  hemi.intensity = 0.5;
  studio[0].color.set(0xa6b4d2);
  studio[0].intensity = 0.26;
  studio[1].color.set(0xffdcb8);
  studio[1].intensity = 0.32;
}

// o: R, S, C, CT, dl, hemi, studio, size() -> [width, height], half (of the
// block), water (material), drops (materials of glowing particles), smoke
// (its material), onStep(step), onFail()
export function createRich(o) {
  const { R, S, C, CT, dl, hemi, studio } = o;
  softShadows();
  const FX = new LuxFx(R),
    sky = makeSky(),
    sky0 = LX.sun.value.copy(goldenLight(0.7)),
    env = skyLight(R),
    floor = S.children.find((m) => m.renderOrder === -2),
    fix = /[?&]fx=(\d)/.exec(location.search);
  goldenLamps(dl, hemi, studio);
  // (most of the soft light now comes from the sky itself)
  hemi.intensity = 0.42;
  S.environment = env.texture;
  S.add(sky);
  if (floor) {
    floor.material.dispose();
    floor.material = mistFloor();
  }
  if (o.smoke) translucent(o.smoke, 0.4, [1.0, 0.92, 0.8]);
  if (o.water) o.water.roughness = 0.4;
  for (const m of o.drops || []) {
    // drops of lava glow: they lower alpha instead of raising it (see lux.ts)
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.SrcAlphaFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.color.setScalar(1.5);
  }
  LX.sss.value = 1;
  R.shadowMap.type = THREE.PCFShadowMap; // stands for the soft shadows
  dl.shadow.normalBias = 0.04;
  dl.shadow.bias = -0.0009;

  let step = 0,
    bad = false,
    last = 0,
    t0 = performance.now(),
    n = 0,
    sum = 0,
    checks = 0;
  try {
    step = Math.min(STEPS.length - 1, Math.max(0, +localStorage.getItem('volkimo-fx') || 0));
  } catch (e) {}
  if (fix) step = Math.min(STEPS.length - 1, +fix[1]);
  function apply() {
    const q = STEPS[step],
      [w, h] = o.size();
    R.setPixelRatio(Math.min(window.devicePixelRatio, q.pr));
    if (w && h) R.setSize(w, h);
    dl.shadow.radius = q.soft;
    // the last step also goes back to plainer shadows
    const type = q.fx ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if (R.shadowMap.type !== type) {
      R.shadowMap.type = type;
      S.traverse((m) => {
        if (m.material) for (const k of Array.isArray(m.material) ? m.material : [m.material]) k.needsUpdate = true;
      });
    }
    if (o.onStep) o.onStep(q);
  }
  apply();
  // cut: the cross-section is open (no fog over it)
  function draw(cut) {
    const now = performance.now(),
      gap = now - last;
    last = now;
    if (bad) {
      R.render(S, C);
      return;
    }
    LX.t.value = (LX.t.value + Math.min(0.05, gap / 1000)) % 3600;
    LX.sss.value = 1;
    LX.sun.value.copy(dl.position).normalize();
    LX.sunV.value.copy(LX.sun.value).transformDirection(C.matrixWorldInverse);
    const q = STEPS[step],
      mid = C.position.distanceTo(CT.target);
    if (q.fx) FX.render(S, C, dl, { taps: q.ao, rays: false, fog: cut || q.fog ? 0 : 0.07, vol: cut ? 0 : 0.6, steps: q.fog, box: o.half, mid });
    else R.render(S, C);
    if (++checks < 400 && checks % 20 === 5)
      for (const p of R.info.programs || [])
        if (p.diagnostics && p.diagnostics.runnable === false) {
          console.warn('Rich rendering is not supported on this device; using the plain look.', p.diagnostics.programLog);
          bad = true;
          S.environment = null;
          hemi.intensity = 0.55;
          LX.sss.value = 0;
          if (o.onFail) o.onFail();
          return;
        }
    // if frames take too long, quality goes down a step
    if (fix || step >= STEPS.length - 1 || now - t0 < 3000 || gap > 4000 || document.hidden) return;
    sum += gap;
    if (++n < 40 && sum < 3000) return;
    if (sum / n > 42) {
      step++;
      t0 = now;
      apply();
      try {
        localStorage.setItem('volkimo-fx', step);
      } catch (e) {}
    }
    n = sum = 0;
  }
  return {
    draw,
    get q() {
      return STEPS[step];
    },
    // (after something slow that is not the drawing, such as a new scene)
    rest() {
      t0 = performance.now();
      n = sum = 0;
    },
    refresh: apply,
    dispose() {
      FX.dispose();
      env.dispose();
      LX.sss.value = 0;
    },
  };
}
