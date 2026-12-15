import { useEffect, useState } from 'react';
import {
  fallbackQuestStory,
  loadCachedQuestStory,
  requestQuestStoryOnce,
} from './story-client';

type QuestStoryView =
  | { status: 'loading' }
  | { status: 'gigachat'; title: string; text: string }
  | { status: 'draft'; title: string; text: string };

export function QuestStoryCard() {
  const [state, setState] = useState<QuestStoryView>(() => {
    const cached = loadCachedQuestStory();
    return cached
      ? { status: 'gigachat', title: cached.title, text: cached.text }
      : { status: 'loading' };
  });

  useEffect(() => {
    const cached = loadCachedQuestStory();
    if (cached) {
      setState({ status: 'gigachat', title: cached.title, text: cached.text });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    void requestQuestStoryOnce()
      .then((story) => {
        if (cancelled) return;
        setState({ status: 'gigachat', title: story.title, text: story.text });
      })
      .catch(() => {
        if (cancelled) return;
        setState({
          status: 'draft',
          title: fallbackQuestStory.title,
          text: fallbackQuestStory.text,
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const source = state.status === 'gigachat' ? 'gigachat' : state.status === 'draft' ? 'draft' : 'loading';
  return (
    <div className="story-book" data-testid="story-card" data-story-source={source}>
      <span className="story-tape" aria-hidden="true" />
      <span className="story-paw" aria-hidden="true">🐾</span>
      {state.status === 'loading' ? (
        <>
          <p className="eyebrow">История квеста</p>
          <h1 id="story-title" className="story-title">Начало истории…</h1>
          <p className="story-text">GigaChat пишет начало истории…</p>
        </>
      ) : (
        <>
          <p className="eyebrow">{state.status === 'gigachat' ? 'GigaChat · история квеста' : 'История из черновика'}</p>
          <h1 id="story-title" className="story-title">{state.title}</h1>
          <p className="story-text">{state.text}</p>
          <p className="story-sign" aria-hidden="true">✨ 🏡 ✨</p>
        </>
      )}
    </div>
  );
}
