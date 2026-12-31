export const KIND: Record<string, number>;
export interface Flying {
    left: number;
    top: number;
    width: number;
    height: number;
    rad: number;
    /** How much the outline wobbles (px), and its own rhythm. */
    wob: number;
    seed: number;
    frost: number;
    /** Part of the tint (0 to 1). */
    tint: number;
    bezel: number;
    refract: number;
}
export class GlassStage {
    el: HTMLElement;
    visible: boolean;
    painted?: boolean;
    only?: HTMLElement[];
    at?: Map<Element, Flying>;
    fluid?: { k: number; land: number };
    constructor(el: HTMLElement, atlas: HTMLCanvasElement, code: HTMLCanvasElement);
    canvas: HTMLCanvasElement;
    gl: WebGL2RenderingContext | null;
    src: HTMLCanvasElement | null;
    kind: number;
    behind?: HTMLElement;
    cap?: number;
    params: { refract: number; bezel: number; disp: number; frost: number; spec: number; shadow: number; tint: number };
    after?: (t: number) => void;
    stateOf(el: Element): { rx: number; ry: number };
    tap(el: Element, x: number, y: number): void;
    drop(x: number, y: number, strength: number): void;
    render(t: number): void;
}
