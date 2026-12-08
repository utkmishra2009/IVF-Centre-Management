import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Bookmark, CircleCheck, Clock, GitBranch, GraduationCap, MousePointerClick, Play, RotateCcw, Search, UserRound } from 'lucide-react';
import { useSession } from '../../store/session';
import { useUi } from '../../store/ui';
import { LESSONS, LESSON_BY_ID } from './lessons';
import { GLOSSARY } from './glossary';
import { resetProgress, useProgress } from './progress';
import { LIBRARY, listFlows } from './engine/flows';
import { useGuide } from './engine/guide';
import { STAGE_TEMPLATES } from '../../config/workflow';
import { NAV_ITEMS } from '../../config/navigation';
import { ROLE_BY_ID } from '../../data/reference';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog } from '../../components/ui/Overlay';
import { SpectrumBars } from '../../components/brand/BrandLogo';
import { fromNow } from '../../utils/format';

const PHASES: [string, number[]][] = [
  ['Foundations', [1, 2, 3]],
  ['Assessment', [4, 5, 6]],
  ['Treatment', [7, 8, 9, 10, 11, 12]],
  ['Laboratory', [13, 14, 15, 16, 17, 18, 19]],
  ['Transfer & storage', [20, 21, 22, 23]],
  ['Governance & operations', [24, 25]],
];

function Learn() {
  const { user } = useSession();
  const { openLearn } = useUi();
  const p = useProgress(user?.id);
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState(false);
  const completed = LESSONS.filter((l) => p.lessons[l.id]?.status === 'completed').length;
  const inProgress = LESSONS.filter((l) => p.lessons[l.id]?.status === 'in-progress').length;
  const quizzes = Object.entries(p.quizzes).filter(([k]) => k !== 'final');
  const avg = quizzes.length ? Math.round((quizzes.reduce((a, [, x]) => a + x.best / x.total, 0) / quizzes.length) * 100) : null;
  const resume = LESSONS.find((l) => p.lessons[l.id]?.status === 'in-progress') ?? LESSONS.find((l) => !p.lessons[l.id]) ?? LESSONS[0];
  const terms = useMemo(() => GLOSSARY.filter((g) => `${g.term} ${g.full ?? ''} ${g.definition}`.toLowerCase().includes(q.toLowerCase())), [q]);
  const pct = Math.round((completed / LESSONS.length) * 100);

  return (
    <div className="academy-learn">
      <section className="ac-hero">
        <div className="ac-hero__text">
          <p className="ac-hero__eyebrow">Welcome{user ? `, ${user.name.replace(/^(Dr\.|Sr\.|Ms\.|Mr\.|Mrs\.)\s*/, '').split(' ')[0]}` : ''}</p>
          <h2>{completed === 0 ? 'Start with the basics — no medical background needed.' : completed === LESSONS.length ? 'All lessons complete. Try the final assessment.' : `You’ve completed ${completed} of ${LESSONS.length} lessons.`}</h2>
          <div className="ac-hero__actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={() => navigate(`/academy/lesson/${resume.id}`)}>
              <Play aria-hidden /> {p.lessons[resume.id] ? 'Resume' : 'Start'}: {resume.title}
            </button>
            <Link to="/academy/final" className="btn btn--lg">
              Final assessment {p.quizzes.final && `· ${p.quizzes.final.best}/${p.quizzes.final.total}`}
            </Link>
          </div>
        </div>
        <div className="ac-hero__stats" aria-label="Learning progress">
          <div className="ac-ring" style={{ ['--p' as string]: pct }}>
            <strong>{pct}%</strong>
            <span>complete</span>
          </div>
          <dl>
            <div><dt>Completed</dt><dd>{completed}</dd></div>
            <div><dt>In progress</dt><dd>{inProgress}</dd></div>
            <div><dt>Not started</dt><dd>{LESSONS.length - completed - inProgress}</dd></div>
            <div><dt>Avg. quiz score</dt><dd>{avg === null ? '—' : `${avg}%`}</dd></div>
          </dl>
        </div>
      </section>

      {(p.recent.length > 0 || p.bookmarks.length > 0) && (
        <div className="ac-strip">
          {p.recent.length > 0 && (
            <div>
              <h3><Clock aria-hidden /> Recently accessed</h3>
              <div className="ac-chips">
                {p.recent.slice(0, 4).map((id) => LESSON_BY_ID[id] && <Link key={id} to={`/academy/lesson/${id}`} className="ac-chip">{LESSON_BY_ID[id].title}</Link>)}
              </div>
            </div>
          )}
          {p.bookmarks.length > 0 && (
            <div>
              <h3><Bookmark aria-hidden /> Bookmarked</h3>
              <div className="ac-chips">
                {p.bookmarks.map((id) => LESSON_BY_ID[id] && <Link key={id} to={`/academy/lesson/${id}`} className="ac-chip">{LESSON_BY_ID[id].title}</Link>)}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="ac-cols">
        <section aria-labelledby="lessons-h">
          <div className="section-title" style={{ marginTop: 8 }}>
            <h2 id="lessons-h">25 lessons</h2>
            <span>Each answers the same 12 questions, then a short knowledge check</span>
          </div>
          {PHASES.map(([phase, nos]) => (
            <div key={phase} className="ac-phase">
              <h3>{phase}</h3>
              <ol className="ac-lessons">
                {nos.map((n) => {
                  const l = LESSONS[n - 1];
                  const st = p.lessons[l.id]?.status;
                  const qz = p.quizzes[l.id];
                  return (
                    <li key={l.id}>
                      <Link to={`/academy/lesson/${l.id}`} className={`ac-lesson ${st ? `is-${st}` : ''}`}>
                        <span className="ac-lesson__no">{st === 'completed' ? <CircleCheck aria-label="Completed" /> : String(l.no).padStart(2, '0')}</span>
                        <span className="ac-lesson__title">{l.title}</span>
                        <span className="ac-lesson__meta">
                          {qz && <span className={`badge ${qz.passed ? 'badge--success' : 'badge--warning'}`}>{qz.best}/{qz.total}</span>}
                          {st === 'in-progress' && <span className="badge badge--info">In progress</span>}
                          <span className="subtle">{l.minutes} min</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
          <button type="button" className="btn btn--ghost" style={{ marginTop: 12 }} onClick={() => setConfirm(true)}>
            <RotateCcw aria-hidden /> Reset my learning progress
          </button>
        </section>

        <aside className="ac-side">
          <section>
            <h3><BookOpen aria-hidden /> IVF glossary</h3>
            <div className="search-input" style={{ maxWidth: 'none', marginBottom: 10 }}>
              <Search aria-hidden />
              <input className="input" type="search" placeholder="Search a term — e.g. blastocyst" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search glossary" />
            </div>
            <dl className="ac-glossary">
              {terms.slice(0, q ? 30 : 8).map((g) => (
                <div key={g.key}>
                  <dt>{g.term}{g.full && <span className="subtle"> · {g.full}</span>}</dt>
                  <dd>{g.definition}{g.where && <span className="ac-glossary__where">In the app: {g.where}</span>}</dd>
                </div>
              ))}
            </dl>
            {!q && <p className="subtle" style={{ fontSize: 12 }}>{GLOSSARY.length} terms — search to see more. Underlined terms anywhere in the app show the same definitions.</p>}
          </section>
          <section>
            <h3><GraduationCap aria-hidden /> Learn about a module</h3>
            <div className="ac-chips">
              {NAV_ITEMS.filter((n) => n.key !== 'academy').map((n) => (
                <button key={n.key} type="button" className="ac-chip" onClick={() => openLearn(n.key)}>{n.short}</button>
              ))}
            </div>
          </section>
        </aside>
      </div>
      {confirm && user && (
        <ConfirmDialog title="Reset learning progress?" danger confirmLabel="Reset progress" message="Lesson status, quiz scores, bookmarks and completed demonstrations for this demo user will be cleared. Demo patient data is not affected." onClose={() => setConfirm(false)} onConfirm={() => { resetProgress(user.id); setConfirm(false); }} />
      )}
    </div>
  );
}

function Experience() {
  const { user, access } = useSession();
  const p = useProgress(user?.id);
  const g = useGuide();
  const { journey, tutorials, roles } = listFlows();
  const doneMark = (id: string) => (p.flows[id] ? <CircleCheck className="ac-done" aria-label="Completed" /> : null);
  const stages = STAGE_TEMPLATES.IVF;
  return (
    <div className="academy-exp">
      <section className="journey-hero" data-tour="journey-hero">
        <div className="journey-hero__text">
          <span className="journey-hero__eyebrow">Flagship demonstration</span>
          <h2>{journey.title}</h2>
          <p>{journey.summary}</p>
          <div className="journey-hero__actions">
            <button type="button" className="btn btn--brand btn--lg" onClick={() => g.start('journey', 'auto')}>
              <Play aria-hidden /> Self-running demonstration
            </button>
            <button type="button" className="btn btn--lg" onClick={() => g.start('journey', 'interactive')}>
              <MousePointerClick aria-hidden /> Interactive — I’ll do it
            </button>
          </div>
          <p className="subtle" style={{ fontSize: 12.5 }}>
            About {journey.minutes} minutes · 23 stages · pause, skip or jump at any time {doneMark('journey')}
          </p>
        </div>
        <div className="journey-hero__map" aria-hidden>
          {stages.map((s, i) => (
            <div key={s.key} className="jm-row">
              <i style={{ background: `var(--sp-${Math.min(8, 1 + Math.round((i * 7) / (stages.length - 1)))})`, width: `${30 + Math.sin((i / (stages.length - 1)) * Math.PI) * 60}%` }} />
              <span>{s.label}</span>
            </div>
          ))}
        </div>
        <div className="journey-hero__branches">
          <GitBranch aria-hidden />
          <span>Alternative paths along the way: cycle cancellation · failed fertilisation · no suitable embryo · freeze-all · frozen embryo transfer · pregnancy milestones</span>
        </div>
      </section>

      <div className="section-title">
        <h2>Hands-on tutorials</h2>
        <span>You perform real transactions on demo data — each is validated</span>
      </div>
      <ol className="flow-list">
        {tutorials.map((t) => (
          <li key={t.id} className="flow-row">
            <span className="flow-row__main">
              <strong>{t.title} {doneMark(t.id)}</strong>
              <span>{t.summary}</span>
              <span className="subtle">{t.minutes} min{t.asRole ? ` · as ${ROLE_BY_ID[t.asRole].name}` : ''}{t.resetCouple ? ' · scenario restored first' : ''}</span>
            </span>
            <button type="button" className="btn" onClick={() => g.start(t.id, 'interactive')}>
              Start <ArrowRight aria-hidden />
            </button>
          </li>
        ))}
      </ol>

      <div className="section-title">
        <h2>See it through each role</h2>
        <span>Each tour switches to that role, so menus and permissions are real</span>
      </div>
      <div className="role-grid">
        {roles.map((r) => (
          <button key={r.id} type="button" className="role-card" onClick={() => g.start(r.id, 'auto')}>
            <UserRound aria-hidden />
            <strong>{r.title} {doneMark(r.id)}</strong>
            <span>{r.summary}</span>
          </button>
        ))}
      </div>

      <div className="section-title">
        <h2>Scenario library</h2>
        <span>18 short demonstrations on interconnected demo records</span>
      </div>
      <ol className="lib-list">
        {LIBRARY.map((l, i) => (
          <li key={l.flowId}>
            <span className="mono subtle">{String(i + 1).padStart(2, '0')}</span>
            <span className="lib-list__title">{l.title} {doneMark(l.flowId)}</span>
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => g.start(l.flowId, 'auto')} aria-label={`Play ${l.title}`}>
              <Play aria-hidden /> Play
            </button>
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => g.start(l.flowId, 'interactive')} aria-label={`Walk through ${l.title}`}>
              <MousePointerClick aria-hidden /> Try
            </button>
          </li>
        ))}
      </ol>
      {access('demo') && (
        <p className="subtle" style={{ marginTop: 16 }}>
          Need the underlying records? <Link to="/demo">Open the Demo Centre</Link> to browse all 30 scenarios, check data health or reset.
        </p>
      )}
      {g.flow && <Badge tone="info">A demonstration is running — see the guide panel.</Badge>}
    </div>
  );
}

export function AcademyPage() {
  const [params, setParams] = useSearchParams();
  const section = params.get('section') === 'experience' ? 'experience' : 'learn';
  const { user } = useSession();
  const p = useProgress(user?.id);
  const flowsDone = Object.keys(p.flows).length;
  return (
    <div className="academy">
      <header className="academy__head">
        <div className="academy__brand">
          <SpectrumBars className="academy__bars" />
          <div>
            <h1>Sofscript IVF Academy</h1>
            <p>Understand IVF. Learn the workflow. Experience the product.</p>
          </div>
        </div>
        <div className="academy__switch" role="tablist" aria-label="Academy sections">
          <button type="button" role="tab" aria-selected={section === 'learn'} onClick={() => setParams({}, { replace: true })} data-tour="academy-learn">
            <BookOpen aria-hidden /> Learn IVF
          </button>
          <button type="button" role="tab" aria-selected={section === 'experience'} onClick={() => setParams({ section: 'experience' }, { replace: true })} data-tour="academy-experience">
            <Play aria-hidden /> Experience IVF {flowsDone > 0 && <span className="badge">{flowsDone} done</span>}
          </button>
        </div>
      </header>
      {section === 'learn' ? <Learn /> : <Experience />}
      <p className="academy__legal">All patients and records are fictional. Educational content — not medical advice; to be clinically reviewed before real-world use.{user && p.recent[0] && ` Last lesson opened ${fromNow(p.lessons[p.recent[0]]?.at ?? new Date().toISOString())}.`}</p>
    </div>
  );
}
