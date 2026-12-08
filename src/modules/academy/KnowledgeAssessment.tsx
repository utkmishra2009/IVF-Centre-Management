import { useState } from 'react';
import { CircleCheck, CircleX, RotateCcw } from 'lucide-react';
import type { Question } from './lessons';

/** Multiple-choice assessment: answer all, submit, see score, explanations and retry. */
export function KnowledgeAssessment({ id, title, questions, onSubmit }: { id: string; title: string; questions: Question[]; onSubmit: (score: number, total: number) => void }) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const score = questions.reduce((a, q, i) => a + (answers[i] === q.answer ? 1 : 0), 0);
  const complete = Object.keys(answers).length === questions.length;
  return (
    <section className="quiz" aria-labelledby={`${id}-title`}>
      <header className="quiz__head">
        <h2 id={`${id}-title`}>{title}</h2>
        <span className="subtle">{questions.length} questions · pass mark 60%</span>
      </header>
      <ol className="quiz__list">
        {questions.map((q, i) => {
          const chosen = answers[i];
          return (
            <li key={i} className="quiz__q">
              <p className="quiz__prompt">{q.q}</p>
              <div className="quiz__options" role="radiogroup" aria-label={q.q}>
                {q.options.map((o, oi) => {
                  const state = submitted ? (oi === q.answer ? 'correct' : oi === chosen ? 'wrong' : '') : oi === chosen ? 'chosen' : '';
                  return (
                    <button key={oi} type="button" role="radio" aria-checked={chosen === oi} disabled={submitted} className={`quiz__opt ${state}`} onClick={() => setAnswers((a) => ({ ...a, [i]: oi }))}>
                      <span className="quiz__letter">{String.fromCharCode(65 + oi)}</span>
                      <span>{o}</span>
                      {submitted && oi === q.answer && <CircleCheck aria-label="Correct answer" />}
                      {submitted && oi === chosen && oi !== q.answer && <CircleX aria-label="Your answer" />}
                    </button>
                  );
                })}
              </div>
              {submitted && <p className={`quiz__why ${chosen === q.answer ? 'is-ok' : 'is-no'}`}>{chosen === q.answer ? 'Correct. ' : 'Not quite. '}{q.why}</p>}
            </li>
          );
        })}
      </ol>
      <footer className="quiz__foot">
        {submitted ? (
          <>
            <div className={`quiz__score ${score / questions.length >= 0.6 ? 'is-pass' : ''}`}>
              <strong>
                {score}/{questions.length}
              </strong>
              <span>{score / questions.length >= 0.6 ? 'Passed — saved to your progress' : 'Below the pass mark — review the lesson and retry'}</span>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setAnswers({});
                setSubmitted(false);
              }}
            >
              <RotateCcw aria-hidden /> Retry
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn--primary"
            disabled={!complete}
            onClick={() => {
              setSubmitted(true);
              onSubmit(score, questions.length);
            }}
          >
            Submit answers
          </button>
        )}
      </footer>
    </section>
  );
}
