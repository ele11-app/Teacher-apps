// The Creator screen: who made the app, and why.
import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Page } from './components/Page';
import { PageIcon } from './components/PageIcon';

export default function Creator({ onBack, backLabel }: { onBack: () => void; backLabel: string }) {
    // Kim's photo is inside the app; the initials show if it ever fails to load.
    const [photo, setPhoto] = useState(true);
    return (
        <Page>
            <header className="pane pg-top" data-top="">
                <div className="mx-auto flex max-w-5xl items-center gap-1 py-2.5 pl-2 pr-3 sm:gap-2 sm:px-4">
                    <button
                        type="button"
                        onClick={onBack}
                        aria-label={'Back to ' + backLabel}
                        title={'Back to ' + backLabel}
                        className="flex h-10 shrink-0 items-center gap-0.5 rounded-lg pl-1 pr-1.5 text-sm font-medium text-stone-800 hover:text-navy sm:pr-2.5"
                    >
                        <ChevronLeft className="h-5 w-5" />
                        <span className="hidden sm:inline">{backLabel}</span>
                    </button>
                    <PageIcon id="creator" />
                    <div className="ml-1.5 min-w-0">
                        <h1 className="truncate text-base font-bold leading-tight tracking-wide">Creator</h1>
                        <p className="truncate text-[13px] text-stone-600">The teacher who made this app</p>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
                <section className="pane rounded-3xl" aria-label="Creator">
                    <div className="px-6 pb-7 pt-7 text-center">
                        {photo ? (
                            <img
                                src="./creator/kim-amor.jpg"
                                alt="Kim A. Amor"
                                width={128}
                                height={128}
                                onError={() => setPhoto(false)}
                                className="mx-auto h-32 w-32 rounded-full bg-stone-200 object-cover shadow-md ring-4 ring-white"
                            />
                        ) : (
                            <div
                                className="mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-navy text-4xl font-bold tracking-wide text-amber-100 shadow-md ring-4 ring-white"
                                aria-hidden="true"
                            >
                                KA
                            </div>
                        )}
                        <h2 className="mt-4 text-2xl font-bold leading-tight text-navy">Kim A. Amor</h2>
                        <p className="mt-1 text-sm text-stone-600">Teacher, Bal-os National High School</p>
                    </div>
                </section>

                <section className="pane mt-5 rounded-3xl p-6">
                    <h3 className="text-xl text-navy">Why I made this app</h3>
                    <p className="mt-3 text-[15px] leading-relaxed text-stone-700">
                        I made ILAW Planner to help my fellow teachers do their work more efficiently and effectively.
                    </p>
                    <p className="mt-3 text-[15px] leading-relaxed text-stone-700">
                        Lesson plans, learning materials and slides take up so much of our time. When we use modern technology and software the right way, we can
                        finish this work faster and do it better, and keep more of our time and energy for our learners.
                    </p>
                    <blockquote className="mt-5 pg-say">
                        Work smart, not just hard.
                    </blockquote>
                    <p className="mt-5 text-right text-sm font-semibold text-navy">Kim A. Amor</p>
                </section>

                <p className="mt-8 text-center text-xs text-stone-500">ILAW Planner · Made by a teacher, for teachers</p>
            </main>
        </Page>
    );
}
