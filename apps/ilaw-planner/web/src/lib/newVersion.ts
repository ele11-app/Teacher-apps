// A page left open keeps running the old app. When a newer one is online, a bar offers to load it (never by itself: work may be running).
const scriptOf = (html: string) => (html.match(/<script[^>]+src="([^"]*index-[^"]+\.js)"/) || [])[1] || '';

export function watchVersion(): void {
    if (!/^https?:$/.test(location.protocol)) return;
    const mine = scriptOf(document.documentElement.outerHTML);
    if (!mine) return;
    let last = 0;
    const look = async () => {
        if (document.hidden || Date.now() - last < 60000 || document.getElementById('new-version')) return;
        last = Date.now();
        try {
            const r = await fetch(location.pathname + '?check=' + last, { cache: 'no-store' });
            const now = r.ok ? scriptOf(await r.text()) : '';
            if (!now || now === mine) return;
            const b = document.createElement('button');
            b.id = 'new-version';
            b.type = 'button';
            b.textContent = 'ILAW was updated. Tap here to load the new version (after your work is finished).';
            b.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:9999;padding:12px;border-radius:12px;background:#1f3358;color:#fff;font-weight:600;box-shadow:0 4px 16px #0005';
            b.onclick = () => location.reload();
            document.body.append(b);
        } catch {
            /* offline: look again later */
        }
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('hashchange', look);
    setInterval(look, 120000);
}
