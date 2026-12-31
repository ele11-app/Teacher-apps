import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import Generator from './Generator';
import Home from './Home';
import type { AppStatus, NewLesson } from './Home';
import Plans from './Plans';
import Creator from './Creator';
import Panindutai from './Panindutai';
import Ims from './Ims';
import Activities from './Activities';
import { DOC_CSS } from './renderPlan';
import { receiveResults } from './lib/game';
import { AccountPage } from './Account';
import AdminPage from './Admin';
import AdminActivity from './components/AdminActivity';
import GetApp, { onWeb } from './GetApp';
import Store from './Store';
import { refreshCredits, useCredits } from './lib/credits';
import { type Account, accountsOn, mayMake, cachedAccount, myAccount, pendingCode, signedIn } from './lib/account';
import { loadForm, saveForm } from './lib/storage';
import { DEFAULT_FORM } from './options';

const Landing = lazy(() => import('./Landing'));
const Login = lazy(() => import('./Login'));

type View = 'welcome' | 'signin' | 'signup' | 'home' | 'mugnai' | 'panindutai' | 'ims' | 'plans' | 'creator' | 'account' | 'admin' | 'app' | 'store' | 'activities';
interface Route {
    view: View;
    /** Lesson Plans: [subject] or [subject, term]. */
    path: string[];
}

/** '' for the home screen, else the address of a screen ("#/mugnai", "#/plans/science/2"). */
function norm(hash: string): string {
    return !hash || hash === '#' || hash === '#/' ? '' : hash;
}

/** The screen named in the address, or null for an in-page link (#something) that is not a screen. */
function routeOf(hash: string): Route | null {
    const h = norm(hash);
    if (!h) return { view: 'home', path: [] };
    if (!h.startsWith('#/')) return null;
    const parts = h
        .slice(2)
        .split(/[?]/)[0]
        .split('/')
        .filter(Boolean)
        .map((x) => {
            try {
                return decodeURIComponent(x);
            } catch {
                return x;
            }
        });
    if (parts[0] === 'mugnai') return { view: 'mugnai', path: [] };
    if (parts[0] === 'plans') return { view: 'plans', path: parts.slice(1, 3) };
    if (parts[0] === 'panindutai') return { view: 'panindutai', path: parts.slice(1, 5) };
    if (parts[0] === 'ims') return { view: 'ims', path: parts.slice(1, 2) };
    if (parts[0] === 'activities') return { view: 'activities', path: parts.slice(1, 2) };
    if (parts[0] === 'creator') return { view: 'creator', path: [] };
    if (parts[0] === 'account') return { view: 'account', path: [] };
    if (parts[0] === 'app' && onWeb()) return { view: 'app', path: [] };
    if (parts[0] === 'welcome' && onWeb()) return { view: 'welcome', path: [] };
    if (parts[0] === 'signin' || parts[0] === 'signup') return { view: parts[0], path: parts.slice(1, 2) };
    if (parts[0] === 'store') return { view: 'store', path: [] };
    if (parts[0] === 'admin') return { view: 'admin', path: parts.slice(1, 2) };
    return { view: 'home', path: [] };
}

/** The account's name and school go into step 1 of the plan form when it is still empty. */
function fillForm(a: Account) {
    const f = loadForm();
    if (f && (f.teacher || f.school)) return;
    saveForm({ ...DEFAULT_FORM, ...(f || {}), teacher: a.full_name, school: a.school, region: a.region, division: a.division });
}

/** Region and division for the top of the plan, from the account, only while the teacher has never set them. */
function fillPlace(a: Account | null) {
    const f = loadForm();
    if (!a || !a.exists || !f || (f.region !== undefined && f.division !== undefined)) return;
    saveForm({ ...DEFAULT_FORM, ...f, region: f.region ?? a.region ?? '', division: f.division ?? a.division ?? '' });
}

function App() {
    // ILAW accounts (when this copy uses them): the app opens only for a signed-in teacher with details.
    const [account, setAccount] = useState<Account | null>(() => {
        const a = accountsOn() ? cachedAccount() : null;
        fillPlace(a);
        return a;
    });
    const [gate, setGate] = useState<'' | 'signin' | 'details'>(() => (accountsOn() && !signedIn() ? 'signin' : ''));
    useEffect(() => {
        if (!accountsOn() || !signedIn()) return;
        myAccount()
            .then((a) => {
                setAccount(a);
                if (!a.exists) setGate('details');
            })
            .catch((e) => {
                // signed out elsewhere or removed: sign in again (no internet: carry on with what was kept)
                if ((e as { status?: number }).status === 401) setGate('signin');
            });
    }, []);
    // Credits (when they are on): read at the start, after signing in, and when the teacher comes back to the app.
    const credit = useCredits();
    /** The credits were asked for, whatever came back: Home knows all its boxes. */
    const [asked, setAsked] = useState(false);
    useEffect(() => {
        if (gate) return;
        void refreshCredits()
            .catch(() => null)
            .then(() => setAsked(true));
        let last = Date.now();
        const on = () => {
            if (document.visibilityState !== 'visible' || Date.now() - last < 15000) return;
            last = Date.now();
            void refreshCredits();
        };
        document.addEventListener('visibilitychange', on);
        return () => document.removeEventListener('visibilitychange', on);
    }, [gate]);
    const [route, setRoute] = useState<Route>(() => routeOf(window.location.hash) || { view: 'home', path: [] });
    // A college student's account opens only what it may make.
    const kindOf: Partial<Record<View, string>> = { mugnai: 'plan', plans: 'plan', panindutai: 'ppt', ims: 'ims', activities: 'act' };
    const allowed = (v: View) => !kindOf[v] || mayMake(account, kindOf[v]!);
    const view: View = allowed(route.view) ? route.view : 'home';
    // MugnAi stays open in the background once started, so a plan being made keeps going on the other screens.
    const [started, setStarted] = useState(view === 'mugnai');
    const [stage, setStage] = useState('form');
    // Objectives or a plan that finished while the teacher was on another screen.
    const [ready, setReady] = useState<'' | 'review' | 'ready'>('');
    const [opening, setOpening] = useState<{ x: number; y: number } | null>(null);
    /** A new lesson, begun on Home. */
    const [make, setMake] = useState<(NewLesson & { n: number }) | null>(null);
    const [openRequest, setOpenRequest] = useState<{ id: string; n: number } | null>(null);
    // Changes when a plan is deleted in Lesson Plans, so MugnAi reads its saved plans again.
    const [plansVersion, setPlansVersion] = useState(0);
    // The screens visited in this visit, so Back goes where the teacher came from instead of adding a page.
    const trail = useRef<string[]>([norm(window.location.hash)]);
    const scrollY = useRef(0);
    const viewRef = useRef(view);
    viewRef.current = view;

    // Classroom Quiz sends a group activity's scores straight to this app (Android), or the teacher opens the file.
    useEffect(() => {
        const w = window as unknown as { __androidIncoming?: (name: string, text: string) => void; AndroidBridge?: { takeIncoming?: () => string } };
        w.__androidIncoming = (_name, text) => {
            const msg = receiveResults(text);
            window.setTimeout(() => window.alert(msg), 50);
        };
        try {
            const x = w.AndroidBridge && w.AndroidBridge.takeIncoming ? w.AndroidBridge.takeIncoming() : '';
            if (x) {
                const o = JSON.parse(x) as { name: string; text: string };
                w.__androidIncoming(o.name, o.text);
            }
        } catch {
            // nothing was sent
        }
        return () => {
            delete w.__androidIncoming;
        };
    }, []);

    useEffect(() => {
        // The app puts each screen back where it was itself (the browser would scroll the wrong screen on Back).
        if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
        const onHash = () => {
            const r = routeOf(window.location.hash);
            if (!r) return;
            const h = norm(window.location.hash);
            const t = trail.current;
            if (t.length > 1 && t[t.length - 2] === h) t.pop();
            else if (t[t.length - 1] !== h) t.push(h);
            if (viewRef.current === 'mugnai' && r.view !== 'mugnai') scrollY.current = window.scrollY;
            setRoute(r);
        };
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);

    useEffect(() => {
        if (view === 'mugnai') {
            setStarted(true);
            setReady('');
            window.scrollTo(0, scrollY.current);
        } else {
            window.scrollTo(0, 0);
        }
        // The page behind the home screen's wallpaper (seen when a phone bounces at the edges).
        document.body.style.backgroundColor = view === 'home' ? '#f3e7d1' : '';
    }, [view, route.path.join('/')]);

    const stageRef = useRef(stage);
    const onStage = useCallback((s: string) => {
        const wasBusy = stageRef.current === 'framing' || stageRef.current === 'building';
        stageRef.current = s;
        setStage(s);
        if (wasBusy && viewRef.current !== 'mugnai' && (s === 'review' || s === 'done')) setReady(s === 'review' ? 'review' : 'ready');
    }, []);

    const go = useCallback((hash: string) => {
        window.location.hash = hash;
    }, []);

    /** One screen up: back in history when the teacher came from there, else straight to it. */
    const up = useCallback((parent: string) => {
        const t = trail.current;
        if (t.length > 1 && t[t.length - 2] === parent) {
            window.history.back();
            return;
        }
        if (viewRef.current === 'mugnai') scrollY.current = window.scrollY;
        window.history.replaceState(window.history.state, '', parent || window.location.pathname + window.location.search);
        t[t.length - 1] = parent;
        setRoute(routeOf(parent) || { view: 'home', path: [] });
    }, []);

    const open = (id: string, from: DOMRect) => {
        if (id === 'mugnai') {
            // Where the icon is, on the page MugnAi will show (it comes back at its last scroll position).
            setOpening({ x: from.left + from.width / 2, y: from.top + from.height / 2 + scrollY.current });
            go('#/mugnai');
        } else if (id === 'panindutai') {
            go('#/panindutai');
        } else if (id === 'activities') {
            go('#/activities');
        } else if (id === 'ims') {
            go('#/ims');
        } else if (id === 'plans') {
            go('#/plans');
        } else if (id === 'creator') {
            go('#/creator');
        } else if (id === 'account') {
            go('#/account');
        } else if (id === 'admin') {
            go('#/admin');
        } else if (id === 'store') {
            go('#/store');
        } else if (id === 'app') {
            go('#/app');
        }
    };

    const openPlan = useCallback(
        (id: string) => {
            scrollY.current = 0;
            setOpening(null);
            setOpenRequest({ id, n: Date.now() });
            go('#/mugnai');
        },
        [go],
    );

    // MugnAi's back button goes to the screen it was opened from.
    const from = trail.current.length > 1 ? trail.current[trail.current.length - 2] : '';
    const mugnaiBack = useCallback(() => up(trail.current.length > 1 ? trail.current[trail.current.length - 2] : ''), [up]);
    const status: AppStatus = stage === 'framing' || stage === 'building' ? 'busy' : ready || 'idle';

    // Anyone may get the Android app, before signing in too.
    if (view === 'app' && !started) return <GetApp onBack={() => up('')} />;

    // The website's first page, for visitors who are not signed in (and anyone at #/welcome).
    if (view === 'welcome' || (gate === 'signin' && view === 'home' && onWeb() && !pendingCode()))
        return (
            <Suspense fallback={null}>
                <Landing onSignUp={() => go(gate ? '#/signup' : '#/')} onSignIn={() => go(gate ? '#/signin' : '#/')} onApp={() => go('#/app')} />
            </Suspense>
        );

    // #/signin/look: the login page, for someone who is signed in and only wants to see it.
    const look = !gate && view === 'signin' && route.path[0] === 'look';
    if (gate || look)
        return (
            <Suspense fallback={null}>
                <Login
                    create={view === 'signup'}
                    look={look}
                    needDetails={gate === 'details'}
                    onDone={(a) => {
                        if (!a) return go('#/home');
                        setAccount(a);
                        fillForm(a);
                        setGate('');
                        if (route.path[0] === 'look') go('#/home');
                    }}
                />
            </Suspense>
        );

    return (
        <>
            <style>{DOC_CSS}</style>
            {(view === 'home' || view === 'signin' || view === 'signup') && (
                <Home
                    onPlan={openPlan}
                    onMake={(w) => {
                        scrollY.current = 0;
                        setOpening(null);
                        setMake({ ...w, n: Date.now() });
                        go('#/mugnai');
                    }}
                    ready={asked}
                    prices={credit ? credit.prices : undefined}
                    credits={credit ? credit.credits : undefined}
                    name={account && account.full_name ? account.full_name : undefined}
                    apps={(
                        [
                        {
                            id: 'mugnai',
                            name: 'MugnAi',
                            icon: './icons/mugnai.svg',
                            about: 'ILAW lesson plans from your Budget of Work',
                            status,
                        },
                        {
                            id: 'panindutai',
                            name: 'PanindutAi',
                            icon: './icons/panindutai.svg',
                            about: 'PowerPoint presentations from your lesson plans, in the design you choose, and all your PowerPoints in folders',
                            status: 'idle',
                        },
                        {
                            id: 'ims',
                            name: 'Materials',
                            icon: './icons/ims.svg',
                            about: 'Learning materials (IMs) for the sessions you choose, from your lesson plan in any format',
                            status: 'idle',
                        },
                        {
                            id: 'activities',
                            name: 'Activities',
                            icon: './icons/activities.svg',
                            about: 'Interactive group activities on phones, from your lesson plan (needs the Classroom Quiz app)',
                            status: 'idle',
                        },
                        {
                            id: 'plans',
                            name: 'Lesson Plans',
                            icon: './icons/plans.svg',
                            about: 'The lesson plans you made, by subject and term',
                            status: 'idle',
                        },
                        ...(credit
                            ? [{ id: 'store', name: 'Credits', icon: './icons/store.svg', about: 'Your credits: what things cost, buying more with GCash, and your history', status: 'idle' as AppStatus }]
                            : []),
                        {
                            id: 'creator',
                            name: 'Creator',
                            icon: './icons/creator.svg',
                            about: 'About the teacher who made this app',
                            status: 'idle',
                        },
                        ...(onWeb()
                            ? [{ id: 'app', name: 'Get the app', icon: './icons/getapp.svg', about: 'Download ILAW Planner for your Android phone', status: 'idle' as AppStatus }]
                            : []),
                        ...(accountsOn()
                            ? [{ id: 'account', name: 'Account', icon: './icons/account.svg', about: 'Your ILAW account: your details, today’s lesson plans, sign out', status: 'idle' as AppStatus }]
                            : []),
                        ...(account && account.is_admin
                            ? [{ id: 'admin', name: 'Admin', icon: './icons/admin.svg', about: 'ILAW teachers, how much they generate, credits and payments', status: 'idle' as AppStatus }]
                            : []),
                    ] as { id: string; name: string; icon: string; about: string; status: AppStatus }[]).filter((x) => allowed(x.id as View))}
                    onOpen={open}
                />
            )}
            {view === 'plans' && (
                <Plans
                    path={route.path}
                    version={stage + ready + plansVersion}
                    go={go}
                    up={up}
                    backLabel="Home"
                    openPlan={openPlan}
                    openMugnai={() => go('#/mugnai')}
                    onDeleted={() => setPlansVersion((v) => v + 1)}
                />
            )}
            {view === 'panindutai' && <Panindutai path={route.path} go={go} up={up} openPlan={openPlan} backLabel="Home" />}
            {view === 'store' && <Store onBack={() => up('')} backLabel="Home" />}
            {view === 'app' && <GetApp onBack={() => up('')} />}
            {view === 'activities' && <Activities path={route.path} go={go} up={up} />}
            {view === 'ims' && <Ims path={route.path} go={go} up={up} />}
            {view === 'creator' && <Creator onBack={() => up('')} backLabel="Home" />}
            {view === 'account' && accountsOn() && (
                <AccountPage
                    onBack={() => up('')}
                    onAdmin={() => go('#/admin')}
                    onSignedOut={() => {
                        setAccount(null);
                        setGate('signin');
                        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
                        setRoute({ view: 'home', path: [] });
                    }}
                />
            )}
            {view === 'admin' && accountsOn() && account && account.is_admin && (route.path[0] === 'generations' ? <AdminActivity onBack={() => up('#/admin')} /> : <AdminPage onBack={() => up('')} />)}
            {started && (
                <div
                    hidden={view !== 'mugnai'}
                    className={opening && view === 'mugnai' ? 'app-open' : undefined}
                    style={opening ? { transformOrigin: opening.x + 'px ' + opening.y + 'px' } : undefined}
                    onAnimationEnd={(e) => {
                        if (e.target === e.currentTarget) setOpening(null);
                    }}
                >
                    <Generator
                        onHome={mugnaiBack}
                        backLabel={from.startsWith('#/plans') ? 'Lesson Plans' : from.startsWith('#/panindutai') ? 'PanindutAi' : 'Home'}
                        onStage={onStage}
                        openRequest={openRequest}
                        make={make}
                        plansVersion={plansVersion}
                    />
                </div>
            )}
        </>
    );
}

export default App;
