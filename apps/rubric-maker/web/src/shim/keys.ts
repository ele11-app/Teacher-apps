// The teacher's own free Gemini key, kept only on this phone (never in the app or on any server).
const KEY = 'rubricMaker.geminiKey';

export function loadGeminiKey(): string {
    try {
        return (localStorage.getItem(KEY) || '').trim();
    } catch {
        return '';
    }
}

export function saveGeminiKey(key: string): void {
    try {
        if (key.trim()) localStorage.setItem(KEY, key.trim());
        else localStorage.removeItem(KEY);
    } catch {
        // storage not available
    }
    window.dispatchEvent(new Event('gemini-key-changed'));
}
