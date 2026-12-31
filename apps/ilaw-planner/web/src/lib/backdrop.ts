// What a moving background for the login can do. Two so far: books.ts and stones.ts. THEME says which one is used.
export interface Backdrop {
    readonly canvas: HTMLCanvasElement;
    size(w: number, h: number, dots: number): void;
    /** The mouse or a finger, in parts of the screen (0 to 1); null when it is gone. `down`: pressed. */
    hand(at: { x: number; y: number } | null, down?: boolean): void;
    /** Something moves by itself. Gives back where on the screen (0 to 1), so that the glass can lean to it. */
    stir(): { x: number; y: number };
    /** Seconds between two of those. */
    readonly rest: number;
    render(t: number, swayX: number, swayY: number): void;
    lighter(): void;
    /** Only the books: the wind takes the pages out, and they drift from then on (`atOnce`: already drifting). */
    blow?(atOnce?: boolean): void;
    readonly flown?: boolean;
    /** The pages are back in the books. */
    land?(): void;
    dispose(): void;
}
export type Theme = 'books' | 'stones';
export const THEME: Theme = 'books';
export const PICTURES: Record<Theme, [wide: string, phone: string]> = {
    books: ['./login/books.webp', './login/books-phone.webp'],
    stones: ['./login/slabs.webp', './login/slabs-phone.webp'],
};
/** The color in the glass, and how frosted its middle is. */
export const GLASS: Record<Theme, { tint: string; frost: number }> = {
    books: { tint: '255,253,249,.46', frost: 2 },
    stones: { tint: '10,10,10,.5', frost: 0 },
};
export const makeBackdrop = (theme: Theme, phone: boolean): Promise<Backdrop> =>
    theme === 'books' ? import('./books').then((m) => new m.BookPile(phone)) : import('./stones').then((m) => new m.StoneWall(phone));
