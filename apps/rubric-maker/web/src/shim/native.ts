// Downloads done by the Android app itself (for web pages a web view may not read directly, e.g. search results).

interface NativeReply {
    status?: number;
    type?: string;
    data?: string;
    error?: string;
}
type NativeBridge = { httpGet?: (url: string, headers: string, id: string) => void };
const waiting = new Map<string, (r: NativeReply) => void>();
let count = 0;

function bridge(): NativeBridge | null {
    const b = (window as unknown as { AndroidBridge?: NativeBridge }).AndroidBridge;
    return b && typeof b.httpGet === 'function' ? b : null;
}

if (typeof window !== 'undefined') {
    const w = window as unknown as { __androidHttp?: (id: string, r: NativeReply) => void };
    w.__androidHttp = (id, r) => {
        const done = waiting.get(id);
        if (done) {
            waiting.delete(id);
            done(r);
        }
    };
}

/** GET a web page or file: through the Android app when available, else with fetch (works only where the site allows it). */
export function nativeGet(url: string, headers: Record<string, string>, ms: number): Promise<Response> {
    const b = bridge();
    if (!b || !b.httpGet) {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), ms);
        return fetch(url, { signal: ctl.signal, credentials: 'omit' }).finally(() => clearTimeout(t));
    }
    return new Promise((resolve, reject) => {
        count += 1;
        const id = 'h' + count + '-' + Date.now();
        const timer = window.setTimeout(() => {
            waiting.delete(id);
            reject(new Error('TIMEOUT'));
        }, ms + 5000);
        waiting.set(id, (r) => {
            window.clearTimeout(timer);
            if (r.error || typeof r.status !== 'number') {
                reject(new Error(r.error || 'Download failed.'));
                return;
            }
            const bin = atob(r.data || '');
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const type = (r.type || '').split(';')[0].trim() || 'application/octet-stream';
            const status = r.status >= 200 && r.status <= 599 ? r.status : 500;
            resolve(new Response(new Blob([bytes], { type: r.type || type }), { status, headers: { 'Content-Type': r.type || type } }));
        });
        b.httpGet!(url, JSON.stringify(headers), id);
    });
}
