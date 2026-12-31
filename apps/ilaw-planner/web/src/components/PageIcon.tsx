import { Coins, Download, FileText, Gamepad2, type LucideIcon, NotebookPen, PenLine, Presentation, ShieldCheck, Sparkles, User } from 'lucide-react';

/** The picture of each part of ILAW, the same on Home and on its own page. */
export const ICONS: Record<string, LucideIcon> = {
    mugnai: PenLine,
    panindutai: Presentation,
    ims: NotebookPen,
    activities: Gamepad2,
    plans: FileText,
    store: Coins,
    account: User,
    admin: ShieldCheck,
    getapp: Download,
    creator: Sparkles,
};
export function PageIcon({ id, big }: { id: string; big?: boolean }) {
    const Icon = ICONS[id];
    return <Icon className={'shrink-0 text-amber-800 ' + (big ? 'mx-auto h-12 w-12' : 'ml-1 h-6 w-6')} strokeWidth={big ? 1.2 : 1.6} aria-hidden="true" />;
}
