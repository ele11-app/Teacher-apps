// The frame of every page behind Home: the drifting pages, and the cards (`.pane`) as slabs of glass. See lib/page.ts.
import { type ReactNode, useRef } from 'react';
import '../theme.css';
import '../page.css';
import { type PageWays, useGlassPage } from '../lib/page';

export function Page({ children, className = '', ...ways }: PageWays & { children: ReactNode; className?: string }) {
    const host = useRef<HTMLDivElement>(null);
    const { live, still } = useGlassPage(host, ways);
    return (
        <div className={'pg ' + className} data-live={live} data-still={still}>
            <div className="pg-host" data-host ref={host}>
                {children}
            </div>
        </div>
    );
}
