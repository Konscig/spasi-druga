import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';

export type JournalAlbumEntry = {
  id: string;
  type: string;
  at: string;
  title: string;
  detail: string;
  photoUrl?: string;
  photoName?: string;
};

function displayDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Время неизвестно'
    : new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function JournalAlbum({ entries }: { entries: JournalAlbumEntry[] }) {
  const [entriesPerSpread, setEntriesPerSpread] = useState(1);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const reducedMotion = useReducedMotion();
  const spreadCount = Math.max(1, Math.ceil(entries.length / entriesPerSpread));
  const visibleEntries = entries.slice(spreadIndex * entriesPerSpread, (spreadIndex + 1) * entriesPerSpread);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px)');
    const updateLayout = () => {
      setEntriesPerSpread(media.matches ? 2 : 1);
      setSpreadIndex(0);
    };
    updateLayout();
    media.addEventListener('change', updateLayout);
    return () => media.removeEventListener('change', updateLayout);
  }, []);

  useEffect(() => {
    setSpreadIndex((index) => Math.min(index, spreadCount - 1));
  }, [spreadCount]);

  function moveTo(index: number) {
    setSpreadIndex(Math.max(0, Math.min(spreadCount - 1, index)));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveTo(spreadIndex + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveTo(spreadIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveTo(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveTo(spreadCount - 1);
    }
  }

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    const touch = event.changedTouches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: TouchEvent<HTMLElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
      moveTo(spreadIndex + (dx < 0 ? 1 : -1));
    }
  }

  return (
    <section className="journal-card scrapbook-card" aria-labelledby="journal-title" data-testid="journal">
      <header className="journal-heading">
        <div>
          <p className="eyebrow">ВАША ИСТОРИЯ · ТОЛЬКО НА ЭТОМ УСТРОЙСТВЕ</p>
          <h1 id="journal-title">Дневник пути</h1>
        </div>
        <span className="journal-count">{entries.length} {entries.length === 1 ? 'запись' : 'записей'}</span>
      </header>
      <p className="journal-intro">Моменты и фотографии собираются из событий квеста автоматически.</p>

      {entries.length === 0 ? (
        <div className="album-empty" aria-live="polite">
          <span className="empty-sticker" aria-hidden="true">✦</span>
          <h2>Пока здесь чистая страница</h2>
          <p>После первого ответа Q0 появится запись о знакомстве. Фотографии добавятся как стикеры к нужному шагу.</p>
        </div>
      ) : (
        <div
          className="album-navigation"
          aria-label="Страницы дневника"
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          data-testid="journal-album"
        >
          <button
            className="album-arrow album-arrow-prev"
            type="button"
            aria-label="Предыдущая страница дневника"
            data-testid="journal-page-prev"
            disabled={spreadIndex === 0}
            onClick={() => moveTo(spreadIndex - 1)}
          >←</button>

          <div className="album-book" data-spread={spreadIndex}>
            <motion.div
              key={spreadIndex}
              className="album-spread"
              data-testid="journal-page-current"
              initial={reducedMotion ? false : { opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
            >
              {visibleEntries.map((entry, index) => (
                <article className="album-page" key={entry.id} data-testid={`journal-entry-${entry.type}`}>
                  <div className="album-paper-texture" aria-hidden="true" />
                  <div className="album-page-topline">
                    <span>СПАСИ ДРУГА</span>
                    <time dateTime={entry.at}>{displayDate(entry.at)}</time>
                  </div>
                  <div className="album-entry-content">
                    <span className="album-entry-number">{String(spreadIndex * entriesPerSpread + index + 1).padStart(2, '0')}</span>
                    <h2>{entry.title}</h2>
                    <p>{entry.detail}</p>
                    {entry.photoUrl && (
                      <motion.figure
                        className="journal-photo-sticker"
                        initial={reducedMotion ? false : { opacity: 0, scale: 0.88, rotate: -5, y: 12 }}
                        animate={{ opacity: 1, scale: 1, rotate: 2.5, y: 0 }}
                        transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 230, damping: 17 }}
                        data-testid="journal-photo-sticker"
                      >
                        <span className="sticker-tape" aria-hidden="true" />
                        <img src={entry.photoUrl} alt={entry.photoName ?? 'Фотография к записи дневника'} />
                        <figcaption>{entry.photoName ? `${entry.photoName} · сохранено на этом устройстве` : 'Фото сохранено на устройстве'}</figcaption>
                      </motion.figure>
                    )}
                  </div>
                  <span className="album-page-corner" aria-hidden="true">{spreadIndex * entriesPerSpread + index + 1}</span>
                </article>
              ))}
            </motion.div>
            <div className="album-spine" aria-hidden="true" />
          </div>

          <button
            className="album-arrow album-arrow-next"
            type="button"
            aria-label="Следующая страница дневника"
            data-testid="journal-page-next"
            disabled={spreadIndex >= spreadCount - 1}
            onClick={() => moveTo(spreadIndex + 1)}
          >→</button>
          <p className="album-page-counter" aria-live="polite">Разворот {spreadIndex + 1} из {spreadCount}</p>
        </div>
      )}

      <p className="album-hint">Листайте кнопками, стрелками клавиатуры или горизонтальным свайпом.</p>
    </section>
  );
}
