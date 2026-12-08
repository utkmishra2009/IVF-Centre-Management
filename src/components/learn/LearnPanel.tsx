import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CircleAlert, ClipboardList, Lightbulb, TriangleAlert, UserRound } from 'lucide-react';
import { useUi } from '../../store/ui';
import { GUIDE_EXTRA, SCREEN_GUIDES } from '../../modules/academy/screenGuides';
import { GLOSSARY_BY_KEY } from '../../modules/academy/glossary';
import { Drawer } from '../ui/Overlay';

/** Contextual learning panel — answers the ten "learn about this screen" questions. */
export function LearnPanel() {
  const { learnFor, closeLearn } = useUi();
  if (!learnFor) return null;
  const g = SCREEN_GUIDES[learnFor];
  const x = learnFor !== 'login' ? GUIDE_EXTRA[learnFor] : undefined;
  return (
    <Drawer
      recordLabel={false}
      title={
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="learn-panel__eyebrow">Learn about this module</span> {g.title}
        </span>
      }
      subtitle="Learn while you work · explains the process, never gives treatment advice"
      onClose={closeLearn}
      footer={
        <>
          <Link to="/academy" className="btn" onClick={closeLearn}>
            Open IVF Academy
          </Link>
          <button type="button" className="btn btn--primary" onClick={closeLearn}>
            Got it
          </button>
        </>
      }
    >
      <div className="learn-panel">
        <section>
          <h3>1 · What is this?</h3>
          <p>{g.what}</p>
        </section>
        <section>
          <h3>2 · Why does an IVF centre need it?</h3>
          <p>{g.why}</p>
        </section>
        <div className="learn-panel__pair">
          <section>
            <h3>
              <Building2 aria-hidden /> 3 · Department
            </h3>
            <p>{g.department}</p>
          </section>
          <section>
            <h3>
              <UserRound aria-hidden /> 4 · Responsible
            </h3>
            <p>{g.responsible}</p>
          </section>
        </div>
        <section>
          <h3>
            <ClipboardList aria-hidden /> 5 · Information required
          </h3>
          <ul>
            {g.information.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
        {g.fields.length > 0 && (
          <section>
            <h3>6 · Important fields</h3>
            <dl className="learn-panel__fields">
              {g.fields.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {x && (
          <section>
            <h3>Who operates it</h3>
            <p>{x.operatedBy}</p>
          </section>
        )}
        {x && (
          <section>
            <h3>Mandatory information</h3>
            <ul>
              {x.mandatory.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h3>7 · What happens after Save?</h3>
          <p>{g.afterSave}</p>
        </section>
        {x && (
          <section>
            <h3>After Finalise</h3>
            <p>{x.afterFinalise}</p>
          </section>
        )}
        {x && (
          <section>
            <h3>Which modules receive it</h3>
            <p>{x.receives}</p>
          </section>
        )}
        <section className="learn-panel__next">
          <h3>
            <ArrowRight aria-hidden /> 8 · What comes next
          </h3>
          <p>{g.next}</p>
        </section>
        {g.mistakes.length > 0 && (
          <section>
            <h3>
              <TriangleAlert aria-hidden /> 9 · Mistakes to avoid
            </h3>
            <ul>
              {g.mistakes.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h3>
            <CircleAlert aria-hidden /> 10 · If it is not completed
          </h3>
          <p>{g.ifIncomplete}</p>
        </section>
        {g.terms.length > 0 && (
          <section>
            <h3>
              <Lightbulb aria-hidden /> Terms on this screen
            </h3>
            <dl className="learn-panel__fields">
              {g.terms.map((k) => {
                const t = GLOSSARY_BY_KEY[k];
                return t ? (
                  <div key={k}>
                    <dt>
                      {t.term}
                      {t.full && <span className="subtle"> · {t.full}</span>}
                    </dt>
                    <dd>{t.definition}</dd>
                  </div>
                ) : null;
              })}
            </dl>
          </section>
        )}
      </div>
    </Drawer>
  );
}
