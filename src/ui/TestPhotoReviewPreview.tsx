import manifest from '../../fixtures/test-photos/manifest.json';
import nextToFoodPhoto from '../../fixtures/test-photos/litter-next-to-food.jpg';
import usedUrinePhoto from '../../fixtures/test-photos/litter-used-urine.jpg';
import crampedBathroomPhoto from '../../fixtures/test-photos/litter-cramped-bathroom.jpg';
import { CleaningFrequencyQuiz } from './CleaningFrequencyQuiz';
import { SourceLinks } from './evidenceSources';

type ManifestPhoto = {
  id: string;
  file: string;
  width: number;
  height: number;
  verdict: 'bad' | 'attention' | 'positive' | string;
  verdictLabel: string;
  title: string;
  finding: string;
  highlight: {
    left: number;
    top: number;
    width: number;
    height: number;
    label: string;
  };
  sourceIds: string[];
};

const photoSources: Record<string, string> = {
  'litter-next-to-food': nextToFoodPhoto,
  'litter-used-urine': usedUrinePhoto,
  'litter-cramped-bathroom': crampedBathroomPhoto,
};

const photos = manifest.photos as ManifestPhoto[];

export function TestPhotoReviewPreview() {
  return (
    <section
      className="test-photo-preview"
      data-testid="test-photo-review-preview"
      aria-labelledby="test-photo-preview-title"
    >
      <div className="test-photo-preview-heading">
        <div>
          <h2 id="test-photo-preview-title">Пример разбора тестовых фото</h2>
          <p className="field-hint">Так ревью подсвечивает важное: что стоит поправить и что уже хорошо. Это демонстрация на тестовых фото, а не разбор вашего маршрута.</p>
        </div>
        <span className="status-pill test-photo-demo-badge">Демо · ИИ не вызывался</span>
      </div>
      <div className="test-photo-grid">
        {photos.map((photo) => {
          const imageSource = photoSources[photo.id];
          const isUsedUrine = photo.id === 'litter-used-urine';
          return (
            <article
              className="test-photo-card"
              key={photo.id}
              data-testid={`test-photo-${photo.id}`}
              data-severity={photo.verdict}
            >
              <div className="test-photo-frame">
                {imageSource && (
                  <img
                    src={imageSource}
                    alt={photo.title}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                  />
                )}
                <div
                  className={`test-photo-highlight test-photo-highlight-${photo.verdict}`}
                  data-testid={`photo-highlight-${photo.id}`}
                  data-severity={photo.verdict}
                  title={photo.highlight.label}
                  style={{
                    left: `${photo.highlight.left}%`,
                    top: `${photo.highlight.top}%`,
                    width: `${photo.highlight.width}%`,
                    height: `${photo.highlight.height}%`,
                  }}
                  aria-hidden="true"
                >
                  <span className="test-photo-highlight-tag">{photo.verdictLabel}</span>
                </div>
              </div>
              <div className="test-photo-card-body">
                <div className="test-photo-card-head">
                  <h3>{photo.title}</h3>
                  <span className={`test-photo-verdict test-photo-verdict-${photo.verdict}`}>
                    {photo.verdictLabel}
                  </span>
                </div>
                {isUsedUrine ? (
                  <>
                    <div className="gigachat-bubble" data-testid="gigachat-example-reply">
                      <span className="gigachat-bubble-label">Пример ответа GigaChat</span>
                      <p>{photo.finding}</p>
                    </div>
                    <CleaningFrequencyQuiz />
                  </>
                ) : (
                  <p className="test-photo-finding">{photo.finding}</p>
                )}
                <SourceLinks sourceIds={photo.sourceIds} prefix="Источники:" />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
