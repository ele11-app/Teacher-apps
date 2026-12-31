/** ILAW's flame. */
export function Flame({ className = '' }: { className?: string }) {
    return (
        <svg className={'lp-flame ' + className} viewBox="150 70 212 276" aria-hidden="true">
            <defs>
                <linearGradient id="lp-f" x1="256" y1="84" x2="256" y2="330" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#ffb347" />
                    <stop offset="1" stopColor="#f4732a" />
                </linearGradient>
            </defs>
            <path fill="url(#lp-f)" d="M256 84 C304 152 344 192 344 248 C344 300 304 332 256 332 C208 332 168 300 168 248 C168 192 208 152 256 84 Z" />
            <path className="lp-core" fill="#ffe9b0" d="M256 176 C280 212 298 234 298 264 C298 292 279 310 256 310 C233 310 214 292 214 264 C214 234 232 212 256 176 Z" />
        </svg>
    );
}
