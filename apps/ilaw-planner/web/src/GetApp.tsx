// "Get the app" (website only): downloads the newest Android app, with the steps to install it. On a laptop a QR code
// opens this page on the teacher's phone. Anyone can open it without signing in: #/app
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, Download, Share, Smartphone } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { creditsOn } from './lib/credits';

/** The Android app shows the same screens: there is nothing to download there. */
export const onWeb = () => typeof window !== 'undefined' && !(window as unknown as { AndroidBridge?: unknown }).AndroidBridge;

const REPO = 'ele11-app/Teacher-apps';
const TAG = 'ilaw-planner-latest';
/** Used while the newest file is being looked up, and when it cannot be. */
const RELEASE_PAGE = 'https://github.com/' + REPO + '/releases/tag/' + TAG;

interface AppFile {
    url: string;
    version: string;
    size: string;
    date: string;
}

/** The newest signed app file (its name changes with every version). */
async function newestApp(): Promise<AppFile | null> {
    try {
        const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/tags/' + TAG, { headers: { Accept: 'application/vnd.github+json' } });
        if (!r.ok) return null;
        const d = (await r.json()) as { assets?: { name: string; size: number; updated_at: string; browser_download_url: string }[] };
        const a = (d.assets || []).find((x) => /\.apk$/i.test(x.name));
        if (!a || !a.browser_download_url.startsWith('https://github.com/' + REPO + '/')) return null;
        const v = a.name.match(/(\d+(?:\.\d+)+)/);
        return {
            url: a.browser_download_url,
            version: v ? v[1] : '',
            size: (a.size / 1048576).toFixed(0) + ' MB',
            date: new Date(a.updated_at).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' }),
        };
    } catch {
        return null;
    }
}

const agent = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent);
const isAndroid = () => /android/i.test(agent());
const isApple = () => /iphone|ipad|ipod/i.test(agent()) || (/macintosh/i.test(agent()) && navigator.maxTouchPoints > 1);

function Steps(props: { items: React.ReactNode[] }) {
    return (
        <ol className="mt-3 space-y-2.5">
            {props.items.map((x, i) => (
                <li key={i} className="flex gap-3 text-sm text-stone-800">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">{i + 1}</span>
                    <span className="min-w-0 pt-0.5">{x}</span>
                </li>
            ))}
        </ol>
    );
}

export default function GetApp(props: { onBack: () => void }) {
    const [file, setFile] = useState<AppFile | null>(null);
    const [looked, setLooked] = useState(false);
    useEffect(() => {
        void newestApp().then((f) => {
            setFile(f);
            setLooked(true);
        });
    }, []);
    const android = isAndroid();
    const apple = isApple();
    const here = window.location.origin + window.location.pathname + '#/app';
    const qr = useMemo(() => {
        if (android || apple) return '';
        const q = qrcode(0, 'M');
        q.addData(here);
        q.make();
        return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
    }, [android, apple, here]);
    const card = 'rounded-2xl border border-stone-200 bg-white p-5 shadow-sm';

    return (
        <div className="min-h-screen bg-paper">
            <header className="border-b border-stone-200 bg-navy text-white">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button type="button" onClick={props.onBack} aria-label="Back" className="flex h-10 shrink-0 items-center rounded-lg pl-1 pr-1.5 text-white/90 hover:bg-white/10">
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <img src="./icons/getapp.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Get the app</h1>
                        <p className="truncate text-[11px] text-amber-200/90">ILAW Planner for Android</p>
                    </div>
                </div>
            </header>
            <main className="mx-auto max-w-xl space-y-4 px-4 pb-16 pt-5">
                {apple && (
                    <section className={card}>
                        <h2 className="flex items-center gap-2 text-lg font-semibold text-navy">
                            <Smartphone className="h-5 w-5" /> On an iPhone or iPad
                        </h2>
                        <p className="mt-1 text-sm text-stone-700">The Android app does not work on Apple devices, but you can put this website on your Home Screen:</p>
                        <Steps
                            items={[
                                'Open this website in Safari.',
                                <>
                                    Tap <b>Share</b> <Share className="inline h-4 w-4 align-text-bottom" />, then <b>Add to Home Screen</b>.
                                </>,
                                'Open ILAW from its new icon.',
                            ]}
                        />
                    </section>
                )}

                {!android && !apple && (
                    <section className={card + ' text-center'}>
                        <h2 className="text-lg font-semibold text-navy">You are on a computer</h2>
                        <p className="mt-1 text-sm text-stone-700">ILAW works here in your browser: there is nothing to install. For your Android phone, scan this code with its camera:</p>
                        <div className="mx-auto mt-3 h-44 w-44" role="img" aria-label={'QR code for ' + here} dangerouslySetInnerHTML={{ __html: qr }} />
                        <p className="mt-1 break-all text-xs text-stone-600">{here.replace(/^https?:\/\//, '')}</p>
                    </section>
                )}

                {!apple && (
                    <section className={card}>
                        <h2 className="flex items-center gap-2 text-lg font-semibold text-navy">
                            <Smartphone className="h-5 w-5" /> Android app
                        </h2>
                        <a
                            href={file ? file.url : RELEASE_PAGE}
                            {...(file ? {} : { target: '_blank', rel: 'noreferrer' })}
                            className={'mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-bold ' + (android ? 'bg-navy text-white' : 'border border-navy bg-white text-navy')}
                        >
                            <Download className="h-5 w-5" /> {android ? 'Download the app' : 'Download the app file (.apk)'}
                        </a>
                        <p className="mt-2 text-center text-xs text-stone-600">
                            {file
                                ? [file.version && 'Version ' + file.version, file.size, file.date].filter(Boolean).join(' · ')
                                : looked
                                  ? 'The button opens the download page: tap the file that ends in .apk.'
                                  : 'Finding the newest version…'}
                        </p>
                        <Steps
                            items={[
                                <>
                                    Tap <b>Download the app</b>. If your browser says this type of file can be harmful, check that it is <b>ILAW-Planner</b>, then keep it.
                                </>,
                                'Open the downloaded file.',
                                <>
                                    The first time, Android asks to allow installing apps from your browser. Allow it, go back, then tap <b>Install</b>.
                                </>,
                                'Open ILAW Planner and sign in with your DepEd email.',
                            ]}
                        />
                        <div className="mt-4 space-y-1.5 rounded-xl bg-amber-50 p-3 text-xs text-stone-700">
                            <p>
                                <b>To update:</b> download again and install over the old app. Do not uninstall it first, because that deletes your saved plans.
                            </p>
                            <p>
                                <b>Saved plans{creditsOn() ? '' : ' and AI keys'}</b> stay where they were made: the app and this website do not share them. Your account {creditsOn() ? 'and credits work' : 'works'} on both.
                            </p>
                            <p>Download ILAW only from this website. Needs Android 7 or newer.</p>
                        </div>
                    </section>
                )}
            </main>
        </div>
    );
}
