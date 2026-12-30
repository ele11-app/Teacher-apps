// The AI models a teacher may choose for writing plans, and which ones the ILAW admin allows.

export interface AiModelInfo {
    id: string;
    name: string;
    /** What it is like, for the teacher (speed, quality, cost of a 3-session plan). */
    note: string;
    provider: 'gemini' | 'claude';
}

/** Costs: a 3-session plan reads about 200,000 tokens and writes about 30,000 (December 2026 prices). */
export const AI_MODELS: AiModelInfo[] = [
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', note: 'Fast. About ₱15–20 for a 3-session plan until Dec 31, then about ₱30–40.', provider: 'gemini' },
    { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', note: "Google's newest fast model. About ₱30 for a 3-session plan.", provider: 'gemini' },
    { id: 'gemini-4-neon', name: 'Gemini 4 Neon', note: 'Stronger, but slower. About ₱60 or more for a 3-session plan.', provider: 'gemini' },
    { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', note: 'Strongest, slowest. About ₱80 or more for a 3-session plan.', provider: 'gemini' },
    { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'Needs your own Claude key. Slower and wordier in ILAW.', provider: 'claude' },
];

/** What every teacher may choose until the admin decides otherwise. */
export const DEFAULT_ALLOWED = ['gemini-3.8-flash', 'gemini-4-hydrogen', 'claude-haiku-5-5'];

export const DEFAULT_GEMINI = 'gemini-3.8-flash';

/** The admin's setting ("id,id,…"; empty = the default) as a list of known models. */
export function readAllowed(setting: string | null | undefined): string[] {
    if (setting == null || !String(setting).trim()) return DEFAULT_ALLOWED.slice();
    const ids = String(setting)
        .split(',')
        .map((x) => x.trim())
        .filter((x) => AI_MODELS.some((m) => m.id === x));
    // At least one Gemini model, so plans can always be made.
    return ids.some((x) => x.startsWith('gemini-')) ? ids : [DEFAULT_GEMINI, ...ids];
}

export function modelName(id: string): string {
    const m = AI_MODELS.find((x) => x.id === id);
    return m ? m.name : id;
}
