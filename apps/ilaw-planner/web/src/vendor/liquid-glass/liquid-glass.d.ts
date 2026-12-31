export const KIND: Record<string, number>;
export class GlassStage {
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
    drop(el: Element, x: number, y: number, strength: number): void;
    render(t: number): void;
}
