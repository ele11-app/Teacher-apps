// The interactive activity types shared with Classroom Quiz (shared/activity-kit.js).
// ILAW's AI only fills in the content; the kit checks it, previews it, prints the paper
// version, and Classroom Quiz runs it on the groups' phones.
import '../../../../../shared/geo-land.js';
import '../../../../../shared/activity-kit.js';

/** One task of a group activity, as the kit keeps it (see shared/activity-kit.js). */
export interface ActivityItem {
    id: string;
    type: string;
    text: string;
    points: number;
    media?: { kind: 'image' | 'video'; src: string; alt?: string; caption?: string; ratio?: number };
    table?: { headers: string[]; rows: string[][] };
    hint?: string;
    hintCost?: number;
    explain?: string;
    // type-specific content (choices, items, groups, cards, pairs, scene, zones, tokens, vars, ...)
    [key: string]: unknown;
}

export interface KitView {
    value(): unknown;
    answered(): boolean;
    destroy(): void;
}

interface Kit {
    TYPES: Record<string, { name: string; icon: string }>;
    isInteractive(type: string): boolean;
    normalize(raw: unknown, problems?: string[]): ActivityItem | null;
    prepare(item: ActivityItem): { pub: Record<string, unknown>; key: unknown };
    grade(item: ActivityItem, value: unknown, usedHint?: boolean): { earned: number; correct: boolean | null; parts: Record<string, number> };
    slotCount(item: ActivityItem): number;
    render(el: HTMLElement, item: ActivityItem, opts?: Record<string, unknown>): KitView;
    answerHtml(item: ActivityItem, opts?: Record<string, unknown>): string;
    reviewHtml(item: ActivityItem, value: unknown, detail?: unknown, opts?: Record<string, unknown>): string;
    printHtml(item: ActivityItem, opts?: Record<string, unknown>): string;
    answerText(item: ActivityItem): string;
    sceneSvg(scene: unknown): string;
    formula(src: string): (vars: Record<string, number>) => number;
    injectCss(doc?: Document): void;
    fit(root: HTMLElement): void;
    css: string;
    uid(n?: number): string;
}

export const AK = (window as unknown as { ActivityKit: Kit }).ActivityKit;
