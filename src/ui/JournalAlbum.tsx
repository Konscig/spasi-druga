import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import { motion } from 'motion/react';
import { Art, Icon } from './illustrations';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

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
    : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(date);
}

function entryCountLabel(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} запись`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} записи`;
  return `${count} записей`;
}

function entryBadge(type: string): { label: string; icon: 'check' | 'alert' | 'paw' | 'lock' } {
  if (type === 'q0') return { label: 'Знакомство', icon: 'paw' };
  if (type === 'stage_passed') return { label: 'Этап пройден', icon: 'check' };
  if (type === 'stage_stopped') return { label: 'Этап остановлен', icon: 'alert' };
  if (type === 'stage_limit_reached') return { label: 'Попытки закончились', icon: 'alert' };
  if (type === 'route_outcome') return { label: 'Итог маршрута', icon: 'check' };
  return { label: 'Запись', icon: 'paw' };
}

export function JournalAlbum({
  entries,
  questTitle,
  onGoMap,
}: {
  entries: JournalAlbumEntry[];
  questTitle?: string;
  onGoMap?: () => void;
}) {
  const [pageIndex, setPageIndex] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const hasNavigatedRef = useRef(false);
  const reducedMotion = usePrefersReducedMotion();
  const pageCount = Math.max(1, entries.length);
  const visibleEntry = entries[pageIndex];

  useEffect(() => {
    setPageIndex((index) => Math.min(index, pageCount - 1));
  }, [pageCount]);

  useEffect(() => {
    if (!hasNavigatedRef.current) return;
    const card = rootRef.current;
    const scroller = card?.closest('.screen-scroll');
    if (card && scroller instanceof HTMLElement) {
      const cardRect = card.getBoundingClientRect();
      const scrollerRect = scroller.getBoundingClientRect();
      scroller.scrollTop += cardRect.top - scrollerRect.top - 8;
    }
  }, [pageIndex]);

  function moveTo(index: number) {
    const next = Math.max(0, Math.min(pageCount - 1, index));
    if (next !== pageIndex) hasNavigatedRef.current = true;
    setPageIndex(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveTo(pageIndex + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveTo(pageIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveTo(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveTo(pageCount - 1);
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
      moveTo(pageIndex + (dx < 0 ? 1 : -1));
    }
  }

  const badge = visibleEntry ? entryBadge(visibleEntry.type) : null;

  return (
    <section ref={rootRef} className="journal-screen stack" aria-labelledby="journal-title" data-testid="journal">
      <div className="stack journal-heading">
        <p className="kicker">Альбом заботы</p>
        <h1 id="journal-title">Дневник</h1>
        <p className="quiet">Только на этом устройстве{questTitle ? ` · ${questTitle}` : ''}</p>
        {entries.length > 0 && <span className="journal-count quiet small">{entryCountLabel(entries.length)}</span>}
      </div>

      {entries.length === 0 ? (
        <div className="panel stack album-empty" aria-live="polite">
          <div className="display-stamp album-empty-art">
            <Art name="cover" className="large-art" />
          </div>
          <h2>Пока без записей</h2>
          <p>Здесь появятся важные моменты вашего пути.</p>
          {onGoMap && (
            <button className="btn primary" type="button" onClick={onGoMap}>К карте</button>
          )}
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
          <motion.div
            key={pageIndex}
            className="album-page"
            data-testid="journal-page-current"
            initial={reducedMotion ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
          >
            {visibleEntry && badge && (
              <article className="stack album-entry" data-testid={`journal-entry-${visibleEntry.type}`}>
                <div className="row between">
                  <span className="serial">Запись {pageIndex + 1}</span>
                  <time className="quiet small" dateTime={visibleEntry.at}>{displayDate(visibleEntry.at)}</time>
                </div>
                <span className="pill"><Icon name={badge.icon} />{badge.label}</span>
                <h2>{visibleEntry.title}</h2>
                <p>{visibleEntry.detail}</p>
                {visibleEntry.photoUrl && (
                  <motion.figure
                    className="photo fit journal-photo-sticker"
                    initial={reducedMotion ? false : { opacity: 0, scale: 0.9, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 230, damping: 18 }}
                    data-testid="journal-photo-sticker"
                  >
                    <img src={visibleEntry.photoUrl} alt={visibleEntry.photoName ?? 'Фотография к записи дневника'} />
                    <figcaption className="hand">{visibleEntry.photoName ?? 'Фото на устройстве'}</figcaption>
                  </motion.figure>
                )}
              </article>
            )}
          </motion.div>

          <div className="row between album-controls">
            <button
              className="btn album-arrow album-arrow-prev"
              type="button"
              aria-label="Предыдущая страница дневника"
              data-testid="journal-page-prev"
              disabled={pageIndex === 0}
              onClick={() => moveTo(pageIndex - 1)}
            ><Icon name="back" /></button>
            <p className="album-page-counter quiet" aria-live="polite">Страница {pageIndex + 1} из {pageCount}</p>
            <button
              className="btn album-arrow album-arrow-next"
              type="button"
              aria-label="Следующая страница дневника"
              data-testid="journal-page-next"
              disabled={pageIndex >= pageCount - 1}
              onClick={() => moveTo(pageIndex + 1)}
            ><Icon name="arrow" /></button>
          </div>
        </div>
      )}

      {entries.length > 1 && <p className="quiet small album-hint">Листайте стрелками или свайпом.</p>}
    </section>
  );
}
