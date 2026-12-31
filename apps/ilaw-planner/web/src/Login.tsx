// Signing in and creating an account, both with a 6-digit code sent by email. One frosted glass card, cut by a slanted
// line: the form is on the dark side, a greeting on the light side. Changing between the two sweeps the light glass over
// the whole card and opens it on the other side.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { gsap } from 'gsap';
import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp';
import { ArrowRight, BookOpen, Briefcase, Building2, ChevronLeft, Download, GraduationCap, Mail, Map, MapPin, User, type LucideIcon } from 'lucide-react';
import './login.css';
import { EMPTY, POSITIONS, PrivacyNotice, REGIONS, missingDetails } from './Account';
import { onWeb } from './GetApp';
import { Flame } from './components/Flame';
import { GLASS, PICTURES, THEME } from './lib/backdrop';
import type { Glass as ThickGlass } from './lib/glass';
import { glassNow, mayMove, openSky, skyNow } from './lib/sky';
import { show, wait as sleep } from './lib/page';
import { paintSlab } from './lib/lens';
import { GRADE_LEVELS } from './options';
import {
    type Account,
    type Profile,
    DEPED,
    ROLES,
    clearPending,
    isDepEd,
    isEmail,
    myAccount,
    pendingCode,
    saveProfile,
    sendCode,
    signedInEmail,
    signupOpen,
    verifyCode,
} from './lib/account';

type Mode = 'signin' | 'create';
const YEARS = ['1st year', '2nd year', '3rd year', '4th year', '5th year', 'Graduate student'];
/** How far the slanted line leans from the middle, and how far past the card it goes when hidden. */
const LEAN = { wide: 0.052, tall: 0.032 };
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wide = () => window.matchMedia('(min-width: 860px)').matches;

/** A field drawn as one line: an icon, the text, and a label that moves up when something is typed. */
function Line({ icon: Icon, id, label, children }: { icon: LucideIcon; id: string; label: string; children: ReactNode }) {
    return (
        <div className="lg-line">
            <Icon aria-hidden="true" />
            {children}
            <label htmlFor={id}>{label}</label>
        </div>
    );
}

function Pick({ icon, id, label, value, options, onChange }: { icon: LucideIcon; id: string; label: string; value: string; options: string[]; onChange: (v: string) => void }) {
    return (
        <Line icon={icon} id={id} label={label}>
            <select id={id} value={value} data-empty={!value} onChange={(e) => onChange(e.target.value)}>
                <option value="" />
                {options.map((o) => (
                    <option key={o} value={o}>
                        {o}
                    </option>
                ))}
            </select>
        </Line>
    );
}

/** The glass slab itself: its thick edge bends the stones behind it. Painted again only when its size changes. */
function Glass({ busy }: { busy: RefObject<boolean> }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [ready, setReady] = useState(false);
    useLayoutEffect(() => {
        const el = canvas.current!.closest<HTMLDivElement>('.lg-card')!;
        const picture = el.closest('.lg')!.querySelector<HTMLImageElement>('.lg-stone img')!;
        const stone = picture.parentElement!;
        let timer = 0;
        const paint = () => {
            // Wait for the sweep to end, so that it stays smooth.
            if (busy.current) return void (timer = window.setTimeout(paint, 80));
            const big = wide();
            setReady(
                paintSlab(canvas.current!, picture, {
                    x: el.offsetLeft - stone.offsetLeft,
                    y: el.offsetTop - stone.offsetTop,
                    w: el.offsetWidth,
                    h: el.offsetHeight,
                    screenW: stone.offsetWidth,
                    screenH: stone.offsetHeight,
                    radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
                    rim: big ? 74 : 44,
                    pull: big ? 115 : 65,
                }),
            );
        };
        const later = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(paint, 60);
        };
        if (picture.complete) paint();
        picture.addEventListener('load', paint);
        const ro = new ResizeObserver(later);
        ro.observe(el);
        ro.observe(stone);
        return () => {
            picture.removeEventListener('load', paint);
            ro.disconnect();
            window.clearTimeout(timer);
        };
    }, [busy]);
    return (
        <>
            <canvas ref={canvas} className="lg-slab" data-ready={ready} aria-hidden="true" />
        </>
    );
}

export default function Login({ onDone, needDetails, create, look }: { onDone: (a: Account | null) => void; needDetails?: boolean; create?: boolean; /** Only looking at the page: nothing is sent, the button opens Home. */ look?: boolean }) {
    const pend = pendingCode();
    const [mode, setMode] = useState<Mode>(needDetails ? 'create' : pend ? (pend.create ? 'create' : 'signin') : create ? 'create' : 'signin');
    const [step, setStep] = useState<'start' | 'code' | 'details'>(needDetails ? 'details' : pend ? 'code' : 'start');
    const [part, setPart] = useState(0);
    const [email, setEmail] = useState(pend ? pend.email : needDetails ? signedInEmail() : '');
    const [profile, setProfile] = useState<Profile>(pend && pend.profile ? pend.profile : EMPTY);
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [wait, setWait] = useState(0);
    // Whether the admin lets people without a DepEd email in.
    const [anyone, setAnyone] = useState(false);
    const [otherPos, setOtherPos] = useState(!!profile.position && !POSITIONS.includes(profile.position));
    useEffect(() => {
        void signupOpen().then(setAnyone);
    }, []);
    useEffect(() => {
        if (!wait) return;
        const t = window.setTimeout(() => setWait((w) => Math.max(0, w - 1)), 1000);
        return () => window.clearTimeout(t);
    }, [wait]);

    const page = useRef<HTMLDivElement>(null);
    const card = useRef<HTMLDivElement>(null);
    const hello = useRef<HTMLDivElement>(null);
    const moving = useRef(false);
    const glass = useRef<ThickGlass | null>(null);
    const [big] = useState(wide);
    // The moving stones and the solid glass, once they are loaded. Until then, and on a slow or old device: the still picture.
    const [live, setLive] = useState(() => (glassNow() as ThickGlass | undefined)?.state === 'drop');
    // The background moves already, even while the glass is still being prepared.
    const [going, setMoving] = useState(live);
    // ?check in the address: one line that says what this device does.
    const [check, setCheck] = useState('');
    useEffect(() => {
        if (!look || !/[?&]check/.test(window.location.search)) return;
        const t = window.setInterval(() => {
            const g = glass.current;
            setCheck([mayMove() ? '' : 'STILL PICTURE (motion off, little memory, or too slow)', g ? g.report : 'no glass', skyNow()?.report || 'no background'].filter(Boolean).join(' | '));
        }, 500);
        return () => window.clearInterval(t);
    }, [look]);
    const parts = () => [...page.current!.querySelectorAll<HTMLElement>('.lg-face, .lg-top, .lg-app')];
    // Before anything is painted: the words wait until the drop has become their box.
    useLayoutEffect(() => {
        if (live) parts().forEach((w) => (w.style.opacity = '0'));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        if (!mayMove()) return;
        let gone = false;
        const box = card.current!;
        const o = { idle: 1.1, lean: 3.4, onReady: () => setLive(true), onFail: () => (setLive(false), setMoving(false)) };
        // From another page: its boxes are a drop now, and the drop flows into this box while the pages lie down in the books.
        const drop = glassNow() as ThickGlass | undefined;
        const words = parts();
        if (drop?.state === 'drop') drop.owner = box;
        Promise.all([import('./lib/glass'), openSky(THEME, true)])
            .then(([m, sky]) => {
                if (gone) return;
                const g = (glass.current = m.Glass.of(sky));
                setMoving(true);
                if (g.state !== 'drop') return g.show(box, o);
                return sleep(420).then(async () => {
                    if (gone) return;
                    g.show(box, o);
                    await g.split(() => words.forEach((w) => show(w)));
                });
            })
            .catch(() => setLive(false))
            .finally(() => words.forEach((w) => w.style.opacity === '0' && show(w)));
        // Home is the next screen: its lettering and pictures come now, so that nothing is missing when the drop opens.
        void document.fonts?.load("400 40px 'Newsreader'");
        void document.fonts?.load("500 16px 'Figtree'");
        return () => {
            gone = true;
            glass.current?.hide(box);
            if (drop?.owner === box) drop.drain(box);
        };
    }, []);

    /** Where the light glass starts (a) and ends (b): left to right on a wide screen, top to bottom on a phone. */
    const place = (m: Mode) => {
        const c = card.current!;
        const w = wide();
        const size = w ? c.clientWidth : c.clientHeight;
        const lean = size * (w ? LEAN.wide : LEAN.tall);
        const out = lean + 6;
        const cut = w ? size / 2 : m === 'signin' ? hello.current!.offsetTop : hello.current!.offsetTop + hello.current!.offsetHeight;
        return { lean, out, size, a: m === 'signin' ? cut : -out, b: m === 'signin' ? size + out : cut };
    };
    const paint = (v: { a: number; b: number; lean: number }) => {
        const s = card.current?.style;
        s?.setProperty('--a', v.a + 'px');
        s?.setProperty('--b', v.b + 'px');
        s?.setProperty('--lean', v.lean + 'px');
    };
    useLayoutEffect(() => {
        const keep = () => {
            if (!moving.current && card.current) paint(place(mode));
        };
        keep();
        const ro = new ResizeObserver(keep);
        ro.observe(card.current!);
        ro.observe(hello.current!);
        return () => ro.disconnect();
    }, [mode]);

    useLayoutEffect(() => {
        document.body.style.backgroundColor = '#050506';
        const mm = gsap.matchMedia(page);
        mm.add('(prefers-reduced-motion: no-preference)', () => {
            gsap.from('.lg-stone', { scale: 1.09, opacity: 0, duration: 1.6, ease: 'power2.out' });
            gsap.from('.lg-card', { y: 46, opacity: 0, duration: 1, ease: 'power3.out', delay: 0.15 });
            gsap.from('.lg-body > *', { y: 14, opacity: 0, duration: 0.7, stagger: 0.09, ease: 'power2.out', delay: 0.5 });
        });
        // With a mouse, the stones move a little behind the glass.
        mm.add('(hover: hover) and (prefers-reduced-motion: no-preference)', () => {
            const x = gsap.quickTo('.lg-stone', 'x', { duration: 1.2, ease: 'power3.out' });
            const y = gsap.quickTo('.lg-stone', 'y', { duration: 1.2, ease: 'power3.out' });
            const turn = gsap.quickTo('.lg-card', '--sun', { duration: 1.4, ease: 'power3.out' });
            const move = (e: PointerEvent) => {
                turn((e.clientX / window.innerWidth - 0.5) * 70);
                x((e.clientX / window.innerWidth - 0.5) * -26);
                y((e.clientY / window.innerHeight - 0.5) * -26);
            };
            window.addEventListener('pointermove', move);
            return () => window.removeEventListener('pointermove', move);
        });
        return () => {
            mm.revert();
            document.body.style.backgroundColor = '';
        };
    }, []);

    /** Sweeps the light glass over the card, changes what is written, then opens the glass on the other side. */
    const swap = (to: Mode) => {
        if (moving.current || busy || to === mode) return;
        const change = () => {
            setMode(to);
            setPart(0);
            setError('');
        };
        if (calm()) return change();
        moving.current = true;
        const c = card.current!;
        const at = { ...place(mode) };
        const draw = () => paint(at);
        const tall = c.offsetHeight;
        gsap.to('.lg-body', { opacity: 0, filter: 'blur(9px)', duration: 0.22, ease: 'power1.in' });
        gsap.to(at, {
            ...(to === 'create' ? { a: -at.out } : { b: at.size + at.out }),
            duration: 0.34,
            ease: 'power2.in',
            onUpdate: draw,
            onComplete: () => {
                flushSync(change);
                c.style.height = '';
                const end = place(to);
                const h = c.offsetHeight;
                Object.assign(at, { lean: end.lean, a: -end.out, b: end.size + end.out });
                draw();
                if (Math.abs(h - tall) > 2) gsap.fromTo(c, { height: tall }, { height: h, duration: 0.5, ease: 'power2.out', clearProps: 'height' });
                gsap.fromTo('.lg-body', { opacity: 0, filter: 'blur(9px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.5, delay: 0.1, ease: 'power2.out', clearProps: 'filter,opacity' });
                gsap.to(at, {
                    a: end.a,
                    b: end.b,
                    duration: 0.62,
                    ease: 'power3.out',
                    onUpdate: draw,
                    onComplete: () => {
                        moving.current = false;
                        paint(place(to));
                    },
                });
            },
        });
    };
    /** The next or the previous part of the same form. */
    const turn = (n: number, then?: () => void) => {
        setError('');
        const dir = n > part ? 1 : -1;
        flushSync(() => {
            setPart(n);
            then?.();
        });
        if (!calm()) gsap.from('.lg-form .lg-body > *', { x: 26 * dir, opacity: 0, duration: 0.4, stagger: 0.04, ease: 'power2.out' });
    };

    const set = (k: keyof Profile, v: string) => setProfile((p) => ({ ...p, [k]: v }));
    const student = profile.role === 'student' || profile.role === 'student_teacher';
    const grades = profile.grades ? profile.grades.split(/\s*,\s*/).filter(Boolean) : [];
    const mail = email.trim().toLowerCase();
    const badMail = () => (anyone ? (isEmail(mail) ? '' : 'Please check your email address.') : isDepEd(mail) ? '' : 'Use your DepEd email (ending in ' + DEPED + ').');
    const consentMissing = () =>
        anyone && !profile.adult ? 'ILAW is only for people who are 18 years old or older.' : !profile.consent ? 'Please read the privacy notice and tick “I agree”.' : '';

    const run = async (work: () => Promise<void>) => {
        setError('');
        setBusy(true);
        try {
            await work();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    const send = () =>
        run(async () => {
            await sendCode(mail, mode === 'create', mode === 'create' ? profile : undefined);
            setEmail(mail);
            setCode('');
            setWait(60);
            setStep('code');
        });
    /** Signed in: the box draws together into a drop of water, the wind takes the pages out of the books, and the drop waits
     *  for Home (glass.ts). */
    const depart = (a: Account | null) => {
        const g = glass.current;
        if (!g || !live || calm()) return onDone(a);
        moving.current = true;
        // The drop is not prepared on this device yet: the box fades, and Home comes in without it.
        if (!g.wet) {
            void openSky(THEME).then((sky) => sky.blow());
            gsap.to('.lg-top, .lg-app, .lg-card', { opacity: 0, duration: 0.45, onComplete: () => onDone(a) });
            return;
        }
        (document.activeElement as HTMLElement | null)?.blur();
        void openSky(THEME).then((sky) => sky.blow());
        gsap.to('.lg-top, .lg-app', { opacity: 0, duration: 0.3 });
        gsap.to('.lg-face', { opacity: 0, duration: 0.26, ease: 'power1.out' });
        void g.gather(card.current).then(() => onDone(a));
    };
    const verify = (typed = code) =>
        run(async () => {
            await verifyCode(email, typed);
            const pending = pendingCode();
            const a = pending && pending.create && pending.profile ? await saveProfile(pending.profile) : await myAccount();
            clearPending();
            if (a.exists) return depart(a);
            setMode('create');
            setPart(0);
            setStep('details');
        });

    const next = (e: FormEvent) => {
        e.preventDefault();
        if (busy || moving.current) return;
        if (look) return depart(null);
        if (step === 'code') return code.length < 6 ? setError('Please type the 6-digit code.') : void verify();
        if (mode === 'signin') {
            const bad = badMail();
            return bad ? setError(bad) : void send();
        }
        if (part === 0) {
            if (!profile.full_name.trim()) return setError('Please fill in your full name.');
            const bad = step === 'details' ? '' : badMail();
            return bad ? setError(bad) : turn(1);
        }
        const miss = missingDetails(profile);
        if (miss) return setError(miss);
        if (part === 1) return turn(2);
        const no = consentMissing();
        if (no) return setError(no);
        if (step === 'details') return void run(async () => depart(await saveProfile(profile)));
        void send();
    };

    const mailLine = (
        <Line icon={Mail} id="ac-email" label={anyone ? 'Email' : 'DepEd email'}>
            <input
                id="ac-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder=" "
                value={email}
                readOnly={step === 'details'}
                onChange={(e) => setEmail(e.target.value)}
            />
        </Line>
    );
    const text = (icon: LucideIcon, id: string, label: string, k: 'full_name' | 'school' | 'division' | 'position' | 'subjects', auto?: string) => (
        <Line icon={icon} id={id} label={label}>
            <input id={id} placeholder=" " autoComplete={auto} value={profile[k]} onChange={(e) => set(k, e.target.value)} />
        </Line>
    );

    const go = step === 'code' ? (mode === 'create' ? 'Create my account' : 'Sign in') : mode === 'signin' ? 'Send my code' : part < 2 ? 'Continue' : step === 'details' ? 'Save and continue' : 'Send my code';

    return (
        <div className="lg" ref={page} data-live={live} data-going={going} data-scene={THEME}>
            {check && <p className="lg-check">{check}</p>}
            <picture className="lg-stone" aria-hidden="true">
                <source media="(max-width: 859px)" srcSet={PICTURES[THEME][1]} />
                <img src={PICTURES[THEME][0]} alt="" />
            </picture>
            <header className="lg-top">
                <a href="#/" className="lg-brand">
                    <Flame /> ILAW Planner
                </a>
            </header>
            <main>
                <div className="lg-card gl" ref={card} data-mode={mode}>
                    <Glass busy={moving} />
                    <i
                        className="lg-solid"
                        data-glass="thick"
                        data-ripple="0.12"
                        data-refract={big ? 100 : 60}
                        data-bezel={big ? 44 : 26}
                        data-mag="1.12"
                        data-tint={GLASS[THEME].tint}
                        data-frost={GLASS[THEME].frost}
                        aria-hidden="true"
                    />
                    <div className="lg-face gl-face">
                        <i className="lg-rim" aria-hidden="true" />
                        <i className="lg-pane" aria-hidden="true" />
                        <i className="lg-edge lg-edge-a" aria-hidden="true" />
                        <i className="lg-edge lg-edge-b" aria-hidden="true" />

                        <form className="lg-form" onSubmit={next} noValidate aria-label="ILAW account">
                            <div className="lg-body" key={mode + step + part}>
                                <h1>
                                    {step === 'code' ? 'Enter your code' : mode === 'signin' ? 'Sign in' : step === 'details' ? 'Your details' : 'Create account'}
                                    {mode === 'create' && step !== 'code' && <span>{part + 1} of 3</span>}
                                </h1>

                                {step === 'code' && (
                                    <OTPInput
                                        id="ac-code"
                                        aria-label="6-digit code"
                                        autoFocus
                                        maxLength={6}
                                        pattern={REGEXP_ONLY_DIGITS}
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        value={code}
                                        onChange={setCode}
                                        onComplete={(v: string) => void verify(v)}
                                        disabled={busy}
                                        containerClassName="lg-otp"
                                        render={({ slots }) =>
                                            slots.map((s, i) => (
                                                <span key={i} data-on={s.isActive}>
                                                    {s.char}
                                                    {s.hasFakeCaret && <i />}
                                                </span>
                                            ))
                                        }
                                    />
                                )}

                                {step !== 'code' && mode === 'signin' && mailLine}

                                {step !== 'code' && mode === 'create' && part === 0 && (
                                    <>
                                        {anyone && (
                                            <div role="radiogroup" aria-label="I am a" className="lg-chips">
                                                {ROLES.map((r) => (
                                                    <button
                                                        key={r.id}
                                                        type="button"
                                                        role="radio"
                                                        title={r.note}
                                                        aria-checked={(profile.role || 'teacher') === r.id}
                                                        onClick={() => setProfile({ ...profile, role: r.id, position: '', grades: '', subjects: '' })}
                                                    >
                                                        {r.name}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        {text(User, 'ac-name', 'Full name', 'full_name', 'name')}
                                        {mailLine}
                                    </>
                                )}
                                {step !== 'code' && mode === 'create' && part === 1 && (
                                    <>
                                        {text(Building2, 'ac-school', student ? 'College or university' : 'School', 'school')}
                                        {student ? (
                                            <>
                                                {text(BookOpen, 'ac-course', 'Course', 'subjects')}
                                                <Pick icon={GraduationCap} id="ac-year" label="Year level" value={profile.position} options={YEARS} onChange={(v) => set('position', v)} />
                                            </>
                                        ) : (
                                            <>
                                                {text(MapPin, 'ac-div', 'Division', 'division')}
                                                <Pick icon={Map} id="ac-region" label="Region" value={profile.region} options={REGIONS} onChange={(v) => set('region', v)} />
                                                <Pick
                                                    icon={Briefcase}
                                                    id="ac-pos"
                                                    label="Position"
                                                    value={otherPos ? 'Other (type it)' : profile.position}
                                                    options={[...POSITIONS, 'Other (type it)']}
                                                    onChange={(v) => {
                                                        const o = v === 'Other (type it)';
                                                        setOtherPos(o);
                                                        set('position', o ? '' : v);
                                                    }}
                                                />
                                                {otherPos && text(Briefcase, 'ac-pos-other', 'Your position', 'position')}
                                            </>
                                        )}
                                    </>
                                )}
                                {step !== 'code' && mode === 'create' && part === 2 && (
                                    <>
                                        {!student && (
                                            <>
                                                <div role="group" aria-label="Grade levels you teach" className="lg-grades">
                                                    <p>Grade levels you teach</p>
                                                    <div className="lg-chips">
                                                        {GRADE_LEVELS.map((g) => (
                                                            <button
                                                                key={g}
                                                                type="button"
                                                                aria-pressed={grades.includes(g)}
                                                                aria-label={g}
                                                                onClick={() => set('grades', GRADE_LEVELS.filter((x) => (x === g ? !grades.includes(g) : grades.includes(x))).join(', '))}
                                                            >
                                                                {g.replace(/^Grade /, '')}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                {text(BookOpen, 'ac-subj', 'Subjects, separated by commas', 'subjects')}
                                            </>
                                        )}
                                        <div className="lg-privacy" tabIndex={0} role="region" aria-label="Privacy notice">
                                            <PrivacyNotice />
                                        </div>
                                        <label className="lg-tick">
                                            <input type="checkbox" checked={!!profile.consent} onChange={(e) => setProfile({ ...profile, consent: e.target.checked })} />
                                            I have read the privacy notice and I agree.
                                        </label>
                                        {anyone && (
                                            <label className="lg-tick">
                                                <input type="checkbox" checked={!!profile.adult} onChange={(e) => setProfile({ ...profile, adult: e.target.checked })} />I am 18 years old or older.
                                            </label>
                                        )}
                                    </>
                                )}

                                {error && (
                                    <p role="alert" className="lg-error">
                                        {error}
                                    </p>
                                )}
                                <div className="lg-row">
                                    {mode === 'create' && step !== 'code' && part > 0 && (
                                        <button type="button" className="lg-btn lg-back" aria-label="Back" onClick={() => turn(part - 1)}>
                                            <ChevronLeft aria-hidden="true" />
                                        </button>
                                    )}
                                    <button type="submit" className="lg-btn lg-main" disabled={busy} aria-busy={busy}>
                                        {busy ? 'Please wait…' : go}
                                    </button>
                                </div>
                                {step === 'start' && part === 0 && (
                                    <p className="lg-small">
                                        {mode === 'signin' ? 'No password needed. We email you a 6-digit code.' : anyone ? 'DepEd teachers: use your DepEd email to get free credits.' : 'Only DepEd emails (' + DEPED + ') can have an account.'}
                                    </p>
                                )}
                                {step === 'code' && (
                                    <button type="button" className="lg-link" disabled={busy || wait > 0} onClick={() => void send()}>
                                        {wait > 0 ? 'Send a new code (' + wait + ' s)' : 'Send a new code'}
                                    </button>
                                )}
                            </div>
                        </form>

                        <div className="lg-hello" ref={hello}>
                            <div className="lg-body" key={mode + step + part}>
                                <h2>{step === 'code' ? 'Check your email' : step === 'details' ? 'Almost there!' : mode === 'signin' ? 'Hello, teacher!' : part === 1 ? 'Your school' : part === 2 ? 'Last step!' : 'Welcome back!'}</h2>
                                <p>
                                    {step === 'code' ? (
                                        <>
                                            We sent a code to <b>{email}</b>. It can take a minute. Look in Inbox, Spam and Promotions.
                                        </>
                                    ) : step === 'details' ? (
                                        'Add your details to finish your ILAW account.'
                                    ) : mode === 'signin' ? (
                                        'New to ILAW? Create your account and start your first lesson plan.'
                                    ) : part === 1 ? (
                                        'ILAW puts these details in your lesson plans for you.'
                                    ) : part === 2 ? (
                                        'Choose your grade levels, then read the privacy notice.'
                                    ) : (
                                        'Already have an account? Sign in with your email.'
                                    )}
                                </p>
                                {step !== 'details' && (step === 'code' || part === 0) && (
                                    <button
                                        type="button"
                                        className="lg-btn"
                                        disabled={busy}
                                        onClick={() => {
                                            if (step !== 'code') return swap(mode === 'signin' ? 'create' : 'signin');
                                            clearPending();
                                            setStep('start');
                                            setPart(0);
                                            setError('');
                                        }}
                                    >
                                        {step === 'code' ? 'Use a different email' : mode === 'signin' ? 'Create account' : 'Sign in'}
                                        {step !== 'code' && <ArrowRight aria-hidden="true" />}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
                {onWeb() && (
                    <a href="#/app" className="lg-app">
                        <Download aria-hidden="true" /> Get the Android app
                    </a>
                )}
            </main>
        </div>
    );
}
