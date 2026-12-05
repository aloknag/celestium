// The Manifesto (/help?gl=1) in the new type and spacing. The words are pages/Help.tsx's, unchanged.
import type { ReactElement, ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { Chrome } from './Chrome';
import { LINK, RULE } from './style';

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <section className={`${RULE} pt-5`}>
        <h2 className="m-0 text-[21px] font-normal italic text-night-sun">{title}</h2>
        <div className="mt-3 space-y-3">{children}</div>
    </section>
);

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="space-y-1.5">
        <div className="text-night-text">{title}</div>
        {children}
    </div>
);

const Term = ({ name, children }: { name: string; children: ReactNode }) => (
    <li>
        <span className="text-night-text">{name}</span>: {children}
    </li>
);

export function ManifestoPage(): ReactElement {
    const { search } = useLocation();
    return (
        <div className="gl-root">
            <div data-manifesto className="fixed inset-0 overflow-y-auto overflow-x-hidden bg-night-bg font-sky-serif text-night-text">
                <div className="mx-auto flex max-w-[1500px] flex-col px-4 md:px-7">
                    <Chrome wordmark={false} />
                    <article className="mx-auto w-full max-w-[66ch] py-10 text-[16px] leading-[1.7] text-night-dim [&_p]:m-0">
                        <header>
                            <div className="font-sky-mono text-xs uppercase tracking-[0.45em]">Celestium</div>
                            <h1 className="m-0 mt-3 text-[clamp(34px,8vw,48px)] font-normal leading-tight text-night-text">Manifesto</h1>
                            <p className="!mt-3">Protocol v1.0 — The Planetary Operating System.</p>
                            <p className="!mt-1 italic text-night-text">“We do not watch the clock. We watch the sky.”</p>
                            <p className="!mt-5">
                                <Link to={`/cosmos${search}`} className={`inline-flex min-h-[44px] items-center ${LINK}`}>Back to the instrument</Link>
                            </p>
                        </header>

                        <main className="mt-8 space-y-9">
                            <Section title="The Why: Time is Geometry">
                                <p>
                                    The civil calendar is a political abstraction. It forces the non-integer reality
                                    of an orbital ellipse into arbitrary boxes and relies on mean time.
                                </p>
                                <p>
                                    Celestium abandons arbitrary labels for raw astronomical telemetry. We do not ask
                                    “What time is it?” We ask “Where are we?”
                                </p>
                            </Section>

                            <Section title="The Universal Syntax">
                                <p>Celestium replaces the standard date/time string with a coordinate vector:</p>
                                <div className="font-sky-mono text-[17px] text-night-text">Σ :: Ω . α . λ | ρ</div>
                                <div className="break-words font-sky-mono text-[13px] text-night-text">[THE AEON]::[THE EPOCH].[SOLAR ARC].[LUNAR PHASE]|[ROTATION]°</div>
                            </Section>

                            <Section title="Terms">
                                <ul className="m-0 list-disc space-y-2 pl-5">
                                    <Term name="Σ — The Aeon">deep time (cycle count since the Theia impact / Moon formation).</Term>
                                    <Term name="Ω — The Epoch">axial precession (the Great Year; 0° is alignment with Polaris).</Term>
                                    <Term name="α — Solar Arc">orbital progress since the Vernal Equinox (0–360).</Term>
                                    <Term name="λ — Lunar Phase">illumination index (00–29); 00 is New Moon; 15 is Full Moon.</Term>
                                    <Term name="ρ — Rotation">the daily spin (0–360°).</Term>
                                </ul>
                            </Section>

                            <Section title="Seasonal Markers">
                                <p>
                                    The ring labels track the kinetic year:
                                    <span className="text-night-text"> VE</span> (Vernal Equinox),
                                    <span className="text-night-text"> SS</span> (Summer Solstice),
                                    <span className="text-night-text"> AE</span> (Autumnal Equinox),
                                    <span className="text-night-text"> WS</span> (Winter Solstice).
                                </p>
                            </Section>

                            <Section title="Mechanics & Protocols">
                                <div className="space-y-4">
                                    <Part title="Protocol: True Solar">
                                        <p>
                                            Standard clocks follow political time zones. True Solar Mode acquires your
                                            latitude/longitude, computes the exact moment the Sun crosses your meridian,
                                            and realigns that moment to 180.000°.
                                        </p>
                                    </Part>
                                    <Part title="Anomaly Handling: The Null Interval">
                                        <p>
                                            A perfect circle is 360°, but Earth’s orbit is ~365.24219 days. Celestium runs a
                                            perfect 360-degree kinetic year.
                                        </p>
                                        <p>
                                            When the Solar Arc exceeds 360°, the system enters the Null Interval:
                                            status becomes NULL, the coordinate pauses, and a countdown runs until the
                                            physical Vernal Equinox resets the cycle.
                                        </p>
                                    </Part>
                                    <Part title="The Star Map">
                                        <p>
                                            Celestium uses IAU constellation boundaries and includes the 13th sector,
                                            Ophiuchus.
                                        </p>
                                    </Part>
                                </div>
                            </Section>
                        </main>

                        <footer className={`${RULE} mt-12 pt-5 font-sky-mono text-[11px] tracking-[0.2em]`}>CELESTIUM.SYS // MANIFESTO</footer>
                    </article>
                </div>
            </div>
        </div>
    );
}
