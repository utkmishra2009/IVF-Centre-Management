import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, CircleCheck, ExternalLink } from 'lucide-react';
import { LESSONS, LESSON_BY_ID, type Lesson } from './lessons';
import { GLOSSARY_BY_KEY } from './glossary';
import { KnowledgeAssessment } from './KnowledgeAssessment';
import { recordQuiz, toggleBookmark, touchLesson, useProgress } from './progress';
import { useSession } from '../../store/session';
import { Term } from '../../components/ui/Term';
import { EmptyState } from '../../components/ui/Misc';
import { STAGE_TEMPLATES } from '../../config/workflow';

const SPECTRUM = ['var(--sp-1)', 'var(--sp-2)', 'var(--sp-3)', 'var(--sp-4)', 'var(--sp-5)', 'var(--sp-6)', 'var(--sp-7)', 'var(--sp-8)'];
const sp = (i: number, n: number) => SPECTRUM[Math.round((i * (SPECTRUM.length - 1)) / Math.max(1, n - 1))];

/** Small explanatory visuals — built from the same configuration the app uses. */
export function LessonVisual({ kind }: { kind: NonNullable<Lesson['visual']> }) {
  if (kind === 'journey' || kind === 'paths') {
    const types = kind === 'journey' ? (['IVF'] as const) : (['IVF', 'ICSI', 'IUI', 'FET'] as const);
    return (
      <figure className="lv">
        {types.map((t) => (
          <div key={t} className="lv-path">
            {kind === 'paths' && <span className="lv-path__type">{t}</span>}
            <ol className="lv-path__steps">
              {STAGE_TEMPLATES[t].map((s, i, a) => (
                <li key={s.key} style={{ ['--c' as string]: sp(i, a.length) }}>
                  <span className="lv-path__bar" />
                  <span className="lv-path__label">{s.label}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
        <figcaption>{kind === 'journey' ? 'The stages of an IVF cycle, in the order the application tracks them.' : 'Each treatment type follows its own pathway — IUI and FET have fewer stages.'}</figcaption>
      </figure>
    );
  }
  if (kind === 'days') {
    const days = [
      ['Day 0', 'Egg collection & insemination', 6],
      ['Day 1', '2PN check', 10],
      ['Day 2', '2–4 cells', 16],
      ['Day 3', '6–8 cells', 22],
      ['Day 4', 'Morula', 30],
      ['Day 5', 'Blastocyst', 40],
      ['Day 6', 'Late blastocyst', 44],
    ] as const;
    return (
      <figure className="lv">
        <ol className="lv-days">
          {days.map(([d, label, size], i) => (
            <li key={d}>
              <span className="lv-days__cell" style={{ width: size, height: size, background: sp(i, days.length) }} />
              <strong>{d}</strong>
              <span>{label}</span>
            </li>
          ))}
        </ol>
        <figcaption>Typical development — real embryos vary, and some stop developing.</figcaption>
      </figure>
    );
  }
  if (kind === 'storage') {
    const levels = ['Centre', 'Laboratory', 'Tank', 'Canister', 'Goblet', 'Position · device'];
    return (
      <figure className="lv">
        <ol className="lv-tree">
          {levels.map((l, i) => (
            <li key={l} style={{ marginLeft: i * 14, borderColor: sp(i, levels.length) }}>
              {l}
            </li>
          ))}
        </ol>
        <figcaption>Every frozen item has one exact address. Every move is recorded.</figcaption>
      </figure>
    );
  }
  if (kind === 'ovary') {
    const left = [18, 16, 14, 12, 9];
    const right = [17, 15, 11, 8];
    const draw = (l: number[]) => l.map((mm, i) => <span key={i} className={`follicle ${mm >= 17 ? 'is-lead' : ''}`} style={{ width: 8 + mm * 2.2, height: 8 + mm * 2.2 }}><span>{mm}</span></span>);
    return (
      <figure className="lv">
        <div className="ovaries" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="ovary"><div className="ovary__head"><strong>Left ovary</strong></div><div className="ovary__dish">{draw(left)}</div></div>
          <div className="ovary"><div className="ovary__head"><strong>Right ovary</strong></div><div className="ovary__dish">{draw(right)}</div></div>
        </div>
        <figcaption>Illustrative follicle sizes in millimetres — a visual aid, not a recommendation.</figcaption>
      </figure>
    );
  }
  const roles = [
    ['Front Office', 'Registration, appointments'],
    ['Reproductive Medicine', 'Assessment, plans, decisions'],
    ['Nursing & Ultrasound', 'Medication, scans'],
    ['Procedure Theatre', 'OPU, transfer'],
    ['Andrology & Embryology', 'Sperm, eggs, embryos'],
    ['Accounts & Admin', 'Billing, compliance'],
  ];
  return (
    <figure className="lv">
      <ol className="lv-roles">
        {roles.map(([d, w], i) => (
          <li key={d} style={{ borderTopColor: sp(i, roles.length) }}>
            <strong>{d}</strong>
            <span>{w}</span>
          </li>
        ))}
      </ol>
      <figcaption>Work moves between departments; each sees its own worklist.</figcaption>
    </figure>
  );
}

const SECTIONS: [keyof Lesson, string][] = [
  ['what', 'What is it?'],
  ['why', 'Why is it required?'],
  ['how', 'How does it work?'],
  ['when', 'When does it happen?'],
  ['who', 'Who performs it?'],
  ['department', 'Which department is responsible?'],
  ['collected', 'What information is collected?'],
  ['module', 'Which application module handles it?'],
  ['output', 'What is the expected output?'],
  ['next', 'What happens next?'],
  ['exceptions', 'What are the possible exceptions?'],
];

export function LessonPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useSession();
  const progress = useProgress(user?.id);
  const lesson = LESSON_BY_ID[id];
  useEffect(() => {
    if (user && lesson) touchLesson(user.id, lesson.id, 1);
  }, [user, lesson]);
  if (!lesson) return <EmptyState title="Lesson not found" action={<Link className="btn" to="/academy">Back to the Academy</Link>} />;
  const idx = LESSONS.findIndex((l) => l.id === id);
  const prev = LESSONS[idx - 1];
  const next = LESSONS[idx + 1];
  const done = progress.lessons[id]?.status === 'completed';
  const quiz = progress.quizzes[id];
  const bookmarked = progress.bookmarks.includes(id);

  return (
    <article className="lesson">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/academy">IVF Academy</Link> <span>›</span> <span>Lesson {lesson.no}</span>
      </nav>
      <header className="lesson__head">
        <span className="lesson__no">{String(lesson.no).padStart(2, '0')}</span>
        <div>
          <h1>{lesson.title}</h1>
          <p className="subtle">
            {lesson.minutes} min read · {lesson.quiz.length} knowledge-check questions {done && <span className="badge badge--success">Completed</span>}
          </p>
        </div>
        <div className="lesson__actions">
          <button type="button" className="btn btn--ghost" onClick={() => user && toggleBookmark(user.id, id)} aria-pressed={bookmarked}>
            {bookmarked ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />} {bookmarked ? 'Bookmarked' : 'Bookmark'}
          </button>
          <Link className="btn" to={lesson.route}>
            <ExternalLink aria-hidden /> Open this screen
          </Link>
        </div>
      </header>

      <div className="lesson__layout">
        <div className="lesson__body">
          {lesson.visual && <LessonVisual kind={lesson.visual} />}
          {SECTIONS.map(([k, label], i) => {
            const v = lesson[k];
            return (
              <section key={k} className="lesson__sec">
                <h2>
                  <span className="lesson__qno">{i + 1}</span> {label}
                </h2>
                {Array.isArray(v) ? (
                  <ul>
                    {(v as string[]).map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                ) : (
                  <p>{String(v)}</p>
                )}
              </section>
            );
          })}
          <section className="lesson__sec">
            <h2>
              <span className="lesson__qno">12</span> Terms a beginner should understand
            </h2>
            <dl className="lesson__terms">
              {lesson.terms.map((t) => {
                const g = GLOSSARY_BY_KEY[t];
                return g ? (
                  <div key={t}>
                    <dt>
                      <Term k={t}>{g.term}</Term>
                      {g.full && <span className="subtle"> · {g.full}</span>}
                    </dt>
                    <dd>{g.definition}</dd>
                  </div>
                ) : null;
              })}
            </dl>
          </section>
          <p className="lesson__legal">Educational content for a software demonstration. Simplified explanations must be reviewed by IVF clinicians before real-world use and are not individual medical advice.</p>

          <KnowledgeAssessment
            key={id}
            id={`quiz-${id}`}
            title="Knowledge check"
            questions={lesson.quiz}
            onSubmit={(score, total) => {
              if (!user) return;
              recordQuiz(user.id, id, score, total);
              if (score / total >= 0.6) touchLesson(user.id, id, 12, true);
            }}
          />
          {quiz && (
            <p className="subtle" style={{ marginTop: 8 }}>
              Best score {quiz.best}/{quiz.total} · {quiz.attempts} attempt{quiz.attempts === 1 ? '' : 's'}
            </p>
          )}
          {!done && (
            <button type="button" className="btn btn--ghost" style={{ marginTop: 12 }} onClick={() => user && touchLesson(user.id, id, 12, true)}>
              <CircleCheck aria-hidden /> Mark lesson as complete
            </button>
          )}
        </div>
      </div>

      <footer className="lesson__nav">
        {prev ? (
          <button type="button" className="btn" onClick={() => navigate(`/academy/lesson/${prev.id}`)}>
            <ArrowLeft aria-hidden /> {prev.title}
          </button>
        ) : (
          <span />
        )}
        {next ? (
          <button type="button" className="btn btn--primary" onClick={() => navigate(`/academy/lesson/${next.id}`)}>
            {next.title} <ArrowRight aria-hidden />
          </button>
        ) : (
          <Link className="btn btn--primary" to="/academy/final">
            Final assessment <ArrowRight aria-hidden />
          </Link>
        )}
      </footer>
    </article>
  );
}

export function FinalAssessmentPage() {
  const { user } = useSession();
  const progress = useProgress(user?.id);
  const best = progress.quizzes.final;
  return (
    <article className="lesson">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/academy">IVF Academy</Link> <span>›</span> <span>Final assessment</span>
      </nav>
      <header className="lesson__head">
        <span className="lesson__no">✓</span>
        <div>
          <h1>Introductory IVF knowledge assessment</h1>
          <p className="subtle">25 questions — one from every lesson.{best && ` Best score ${best.best}/${best.total}.`}</p>
        </div>
      </header>
      <KnowledgeAssessment id="final" title="Final assessment" questions={LESSONS.map((l) => l.quiz[0])} onSubmit={(s, t) => user && recordQuiz(user.id, 'final', s, t)} />
    </article>
  );
}
