import { useState } from 'react';
import { SourceLinks } from './evidenceSources';

const cleaningOptions = [
  {
    id: 'daily',
    text: 'Минимум раз в день — убирать комки и отходы',
    correct: true,
  },
  {
    id: 'weekly',
    text: 'Раз в неделю, если появится запах',
    correct: false,
  },
  {
    id: 'only-when-avoiding',
    text: 'Только когда котик перестанет ходить в лоток',
    correct: false,
  },
] as const;

export function CleaningFrequencyQuiz() {
  const [selectedId, setSelectedId] = useState('');
  const [feedback, setFeedback] = useState<'wrong' | 'correct' | null>(null);
  const selectedOption = cleaningOptions.find((option) => option.id === selectedId);

  return (
    <section
      className="cleaning-quiz"
      data-testid="cleaning-frequency-quiz"
      aria-labelledby="cleaning-quiz-title"
    >
      <p className="eyebrow quiz-eyebrow">Мини-вопрос про уборку</p>
      <h3 id="cleaning-quiz-title" className="cleaning-quiz-title">Как часто будешь убирать наполнитель?</h3>
      <fieldset className="choice-group quiz-options" aria-labelledby="cleaning-quiz-title">
        {cleaningOptions.map((option) => (
          <label className="choice-card" key={option.id}>
            <input
              type="radio"
              name="cleaning-frequency-quiz"
              value={option.id}
              checked={selectedId === option.id}
              onChange={() => {
                setSelectedId(option.id);
                setFeedback(null);
              }}
            />
            <span><strong>{option.text}</strong></span>
          </label>
        ))}
      </fieldset>
      {feedback && (
        <div
          className={`theory-feedback ${feedback === 'correct' ? 'theory-feedback-correct' : 'theory-feedback-wrong'}`}
          role={feedback === 'correct' ? 'status' : 'alert'}
          data-testid="cleaning-quiz-feedback"
        >
          {feedback === 'correct' ? (
            <>
              <strong>Отлично! Так лоток останется чистым и приятным для котика.</strong>
              <p>Отходы и загрязнённые комки убирают минимум раз в день, а лоток моют каждые 1–4 недели горячей водой с мылом — без аммиака и сильных ароматов.</p>
              <SourceLinks sourceIds={['aafp-isfm-2014', 'cornell-house-soiling']} prefix="Источники:" />
            </>
          ) : (
            <strong>Не совсем — попробуй ещё.</strong>
          )}
        </div>
      )}
      <button
        className="primary-button full-button cleaning-quiz-submit"
        type="button"
        data-testid="cleaning-quiz-check"
        disabled={!selectedOption}
        onClick={() => {
          if (!selectedOption) return;
          setFeedback(selectedOption.correct ? 'correct' : 'wrong');
        }}
      >Проверить</button>
    </section>
  );
}
