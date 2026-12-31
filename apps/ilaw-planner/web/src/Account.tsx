// ILAW accounts on the teacher's side: the details of an account, and the
// Account screen (details, today's use, sign out). Signing in and creating an account are in Login.tsx.
import { useEffect, useState } from 'react';
import { ChevronLeft, LogOut, ShieldCheck } from 'lucide-react';
import { GRADE_LEVELS } from './options';
import { Chips, Field, Notice, Spinner, inputCls } from './components/ui';
import {
    type Account,
    type Profile,
    cachedAccount,
    ROLES,
    myAccount,
    saveProfile,
    signOut,
    signedInEmail,
} from './lib/account';
import { credits as creditText, useCredits } from './lib/credits';

export const REGIONS = [
    'NCR (National Capital Region)',
    'CAR (Cordillera Administrative Region)',
    'Region I (Ilocos Region)',
    'Region II (Cagayan Valley)',
    'Region III (Central Luzon)',
    'Region IV-A (CALABARZON)',
    'MIMAROPA Region',
    'Region V (Bicol Region)',
    'Region VI (Western Visayas)',
    'NIR (Negros Island Region)',
    'Region VII (Central Visayas)',
    'Region VIII (Eastern Visayas)',
    'Region IX (Zamboanga Peninsula)',
    'Region X (Northern Mindanao)',
    'Region XI (Davao Region)',
    'Region XII (SOCCSKSARGEN)',
    'Caraga Region',
    'BARMM',
];

export const POSITIONS = [
    'Teacher I',
    'Teacher II',
    'Teacher III',
    'Teacher IV',
    'Teacher V',
    'Teacher VI',
    'Teacher VII',
    'Master Teacher I',
    'Master Teacher II',
    'Master Teacher III',
    'Master Teacher IV',
    'Master Teacher V',
    'Head Teacher I',
    'Head Teacher II',
    'Head Teacher III',
    'Head Teacher IV',
    'Head Teacher V',
    'Head Teacher VI',
    'Assistant School Principal',
    'School Principal',
];

export const EMPTY: Profile = { full_name: '', school: '', division: '', region: '', position: '', grades: '', subjects: '', consent: false, role: 'teacher', adult: false };

/** What the teacher agrees to when creating an account (Data Privacy Act of 2012, RA 10173). */
export function PrivacyNotice() {
    return (
        <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-[13px] leading-relaxed text-stone-700">
            <p className="mb-1 flex items-center gap-1.5 font-semibold text-navy">
                <ShieldCheck className="h-4 w-4" /> Privacy notice
            </p>
            ILAW Planner keeps your name, email, type of account, school or college, course, division, region, position, grade levels and subjects to make your account, and it counts how many
            lesson plans, sessions, group activities and AI requests you make. Only you and the ILAW admin can see them. They are used only to run ILAW and to manage its
            AI and daily limits; they are not shared or sold. Your lesson plans stay on the device where you made them. To write a part, what you typed and uploaded for it
            is sent to the AI (Google Gemini). When you use ILAW credits, it passes through ILAW&apos;s server, which does not keep it; ILAW then keeps your balance, the titles
            of the lessons you paid for, and the GCash reference numbers you send. When you report a payment, your name, school and reference number are sent to the ILAW admin through Telegram. Please do not put learners&apos; names or grades in your lessons. You can ask the ILAW admin to correct or delete your account at any
            time (Data Privacy Act of 2012, RA 10173).
        </div>
    );
}

/** The teacher's details: used when creating an account and on the Account screen. */
export function ProfileFields({ value, onChange, email, choose }: { value: Profile; onChange: (p: Profile) => void; email?: string; choose?: boolean }) {
    const student = value.role === 'student' || value.role === 'student_teacher';
    const set = (k: keyof Profile, v: string) => onChange({ ...value, [k]: v });
    const grades = value.grades ? value.grades.split(/\s*,\s*/).filter(Boolean) : [];
    const otherPos = !!value.position && !POSITIONS.includes(value.position);
    const [typingPos, setTypingPos] = useState(otherPos);
    return (
        <div className="space-y-3">
            {choose && (
                <div role="radiogroup" aria-label="I am a" className="space-y-2">
                    <p className="text-sm font-semibold text-stone-800">I am a</p>
                    {ROLES.map((r) => (
                        <button
                            key={r.id}
                            type="button"
                            role="radio"
                            aria-checked={(value.role || 'teacher') === r.id}
                            onClick={() => onChange({ ...value, role: r.id, position: '', grades: '', subjects: '' })}
                            className={'block w-full rounded-xl border-2 px-3 py-2.5 text-left ' + ((value.role || 'teacher') === r.id ? 'border-navy bg-amber-50' : 'border-stone-200 bg-white')}
                        >
                            <span className="block text-sm font-semibold text-navy">{r.name}</span>
                            <span className="block text-xs text-stone-600">{r.note}</span>
                        </button>
                    ))}
                </div>
            )}
            <Field label="Full name" required htmlFor="ac-name">
                <input id="ac-name" className={inputCls} value={value.full_name} autoComplete="name" placeholder="e.g., Juan A. Dela Cruz" onChange={(e) => set('full_name', e.target.value)} />
            </Field>
            {email !== undefined && (
                <Field label="Email">
                    <input className={inputCls + ' bg-stone-100'} value={email} readOnly />
                </Field>
            )}
            {student && (
                <>
                    <Field label="College or university" required htmlFor="ac-school">
                        <input id="ac-school" className={inputCls} value={value.school} onChange={(e) => set('school', e.target.value)} />
                    </Field>
                    <Field label="Course" required htmlFor="ac-course">
                        <input id="ac-course" className={inputCls} value={value.subjects} placeholder="e.g., BSEd Science" onChange={(e) => set('subjects', e.target.value)} />
                    </Field>
                    <Field label="Year level" required htmlFor="ac-year">
                        <select id="ac-year" className={inputCls} value={value.position} onChange={(e) => set('position', e.target.value)}>
                            <option value="">Choose your year</option>
                            {['1st year', '2nd year', '3rd year', '4th year', '5th year', 'Graduate student'].map((y) => (
                                <option key={y}>{y}</option>
                            ))}
                        </select>
                    </Field>
                </>
            )}
            {!student && (
            <>
            <Field label="School" required htmlFor="ac-school">
                <input id="ac-school" className={inputCls} value={value.school} placeholder="e.g., Bal-os National High School" onChange={(e) => set('school', e.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Division" required htmlFor="ac-div">
                    <input id="ac-div" className={inputCls} value={value.division} placeholder="e.g., Negros Occidental" onChange={(e) => set('division', e.target.value)} />
                </Field>
                <Field label="Region" required htmlFor="ac-region">
                    <select id="ac-region" className={inputCls} value={value.region} onChange={(e) => set('region', e.target.value)}>
                        <option value="">Choose your region</option>
                        {REGIONS.map((r) => (
                            <option key={r} value={r}>
                                {r}
                            </option>
                        ))}
                    </select>
                </Field>
            </div>
            <Field label="Position" required htmlFor="ac-pos">
                <select
                    id="ac-pos"
                    className={inputCls}
                    value={typingPos ? '__other' : value.position}
                    onChange={(e) => {
                        if (e.target.value === '__other') {
                            setTypingPos(true);
                            set('position', '');
                        } else {
                            setTypingPos(false);
                            set('position', e.target.value);
                        }
                    }}
                >
                    <option value="">Choose your position</option>
                    {POSITIONS.map((p) => (
                        <option key={p} value={p}>
                            {p}
                        </option>
                    ))}
                    <option value="__other">Other (type it)</option>
                </select>
                {typingPos && (
                    <input className={inputCls + ' mt-2'} value={value.position} placeholder="Your position" aria-label="Your position" onChange={(e) => set('position', e.target.value)} />
                )}
            </Field>
            <Field label="Grade levels you teach">
                <Chips label="Grade levels you teach" options={GRADE_LEVELS} value={grades} onChange={(v) => set('grades', GRADE_LEVELS.filter((g) => v.includes(g)).join(', '))} />
            </Field>
            <Field label="Subjects you teach" hint="Separate them with commas." htmlFor="ac-subj">
                <input id="ac-subj" className={inputCls} value={value.subjects} placeholder="e.g., Science, Mathematics" onChange={(e) => set('subjects', e.target.value)} />
            </Field>
            </>
            )}
        </div>
    );
}

export function missingDetails(p: Profile): string {
    const need: string[] = [];
    if (!p.full_name.trim()) need.push('full name');
    if (p.role === 'student' || p.role === 'student_teacher') {
        if (!p.school.trim()) need.push('college or university');
        if (!p.subjects.trim()) need.push('course');
        if (!p.position.trim()) need.push('year level');
        return need.length ? 'Please fill in your ' + need.join(', ') + '.' : '';
    }
    if (!p.school.trim()) need.push('school');
    if (!p.division.trim()) need.push('division');
    if (!p.region.trim()) need.push('region');
    if (!p.position.trim()) need.push('position');
    return need.length ? 'Please fill in your ' + need.join(', ') + '.' : '';
}

/** Home → Account: the teacher's details (editable), what the admin allows, today's lesson plans, sign out. */
export function AccountPage({ onBack, onSignedOut, onAdmin }: { onBack: () => void; onSignedOut: () => void; onAdmin: () => void }) {
    const [account, setAccount] = useState<Account | null>(cachedAccount);
    const [profile, setProfile] = useState<Profile>(() => {
        const a = cachedAccount();
        return a ? { ...EMPTY, ...a } : EMPTY;
    });
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

    useEffect(() => {
        myAccount()
            .then((a) => {
                setAccount(a);
                setProfile({ ...EMPTY, ...a });
            })
            .catch((e) => setMsg({ tone: 'error', text: (e as Error).message }));
    }, []);

    const save = async () => {
        const miss = missingDetails(profile);
        if (miss) return setMsg({ tone: 'error', text: miss });
        setBusy(true);
        try {
            const a = await saveProfile({ ...profile, consent: true });
            setAccount(a);
            setMsg({ tone: 'info', text: 'Your details were saved.' });
        } catch (e) {
            setMsg({ tone: 'error', text: (e as Error).message });
        } finally {
            setBusy(false);
        }
    };

    const credit = useCredits();
    const keyText = !account
        ? ''
        : !account.ai_enabled
          ? 'Paused by your ILAW admin. Please contact your admin.'
          : credit
            ? 'On. You have ' + creditText(credit.credits) + '.'
          : account.assigned_key
            ? 'On, with an AI key your ILAW admin gave you.'
            : account.own_key_allowed
              ? 'On, with your own free Gemini key (step 7 in MugnAi).'
              : 'Waiting for an AI key from your ILAW admin.';

    return (
        <div className="min-h-screen bg-paper">
            <header className="border-b border-stone-200 bg-navy text-white">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button type="button" onClick={onBack} aria-label="Back to Home" className="flex h-10 shrink-0 items-center gap-0.5 rounded-lg pl-1 pr-1.5 text-sm font-medium text-white/90 hover:bg-white/10">
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <img src="./icons/account.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
                    <div className="ml-1.5 min-w-0">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Account</h1>
                        <p className="truncate text-[11px] text-amber-200/90">{signedInEmail()}</p>
                    </div>
                </div>
            </header>
            <main className="mx-auto max-w-xl space-y-4 px-4 pb-16 pt-5">
                <section className="space-y-2 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    <h2 className="text-lg font-semibold text-navy">AI and today</h2>
                    <p className="text-sm text-stone-700">
                        <b>AI:</b> {keyText || '…'}
                    </p>
                    {account && (
                        <p className="text-sm text-stone-700">
                            <b>Lesson plans today:</b> {account.plans_today}
                            {account.daily_plan_limit != null ? ' of ' + account.daily_plan_limit + ' allowed per day' : ''}
                        </p>
                    )}
                    {credit && (
                        <a href="#/store" className="mt-1 mr-2 inline-block rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white">
                            See my credits
                        </a>
                    )}
                    {account && account.is_admin && (
                        <button type="button" onClick={onAdmin} className="mt-1 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-navy">
                            Open the admin page
                        </button>
                    )}
                </section>
                <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    <h2 className="text-lg font-semibold text-navy">My details</h2>
                    <ProfileFields value={profile} onChange={setProfile} email={account ? account.email : signedInEmail()} />
                    {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
                    <button type="button" disabled={busy} onClick={() => void save()} className="flex items-center gap-2 rounded-xl bg-navy px-4 py-2.5 font-semibold text-white disabled:opacity-60">
                        {busy && <Spinner />} Save my details
                    </button>
                </section>
                <PrivacyNotice />
                <button
                    type="button"
                    onClick={async () => {
                        await signOut();
                        onSignedOut();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-3 font-semibold text-stone-700"
                >
                    <LogOut className="h-5 w-5" /> Sign out
                </button>
            </main>
        </div>
    );
}
