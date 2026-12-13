// The PowerPoint designs the teacher chooses from (in MugnAi and in PanindutAi), each after one of her references.
export type DesignId = 'editorial' | 'geometric' | 'vintage' | 'papercraft' | 'scrapbook' | 'notebook';

export interface Design {
    id: DesignId;
    name: string;
    /** What it looks like, in a few words. */
    about: string;
    /** Ready to use (a design still being built shows as "coming soon"). */
    ready: boolean;
}

export const DESIGNS: Design[] = [
    { id: 'editorial', name: 'Editorial', about: 'Off-white pages, five dots and a line, heavy titles, chevron lists, circle photos', ready: true },
    { id: 'geometric', name: 'Geometric', about: 'Angled colour blocks, diagonal photo cuts, chevron arrows, round icon badges', ready: false },
    { id: 'vintage', name: 'Vintage', about: 'Deep maroon and aged paper, black-and-white cut-out photos, heavy capitals', ready: false },
    { id: 'papercraft', name: 'Papercraft', about: 'Layered cut-paper hills and shapes with soft shadows, storybook feel', ready: false },
    { id: 'scrapbook', name: 'Scrapbook', about: 'Kraft paper, torn strips, tape and clips, polaroid photos, sticky notes', ready: false },
    { id: 'notebook', name: 'Notebook', about: 'Notebook and grid paper, halftone photo cut-outs, clips, yellow labels', ready: false },
];

export const DEFAULT_DESIGN: DesignId = 'editorial';

export function designOf(id: string | undefined | null): Design {
    const d = DESIGNS.find((x) => x.id === id);
    return d && d.ready ? d : DESIGNS[0];
}

/** The preview picture of a design (made from real decks of the app). */
export function designPreview(id: DesignId): string {
    return './designs/' + id + '.png';
}
