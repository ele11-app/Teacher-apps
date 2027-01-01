// A lesson of several sessions can be made in parts: all sessions are planned together (so they follow each other), but only
// the chosen ones are written. The others can be made later, in the same plan.

/** The sessions chosen on the form: all of them when nothing (or nothing that fits) was chosen. */
export function chosenOf(pick: number[], count: number): number[] {
    const all = Array.from({ length: count }, (_, i) => i + 1);
    const some = all.filter((k) => pick.includes(k));
    return some.length ? some : all;
}

/** The sessions this plan has (or is making). `picked` is only kept with a plan that does not have all. */
export const pickedOf = (d: { picked?: number[] }, count: number) => chosenOf(d.picked || [], count);

/** "3 sessions", "1 session", "2 of 3 sessions" */
export function sessionsText(d: { picked?: number[] }, count: number): string {
    const made = pickedOf(d, count).length;
    return (made < count ? made + ' of ' : '') + count + (count === 1 ? ' session' : ' sessions');
}
