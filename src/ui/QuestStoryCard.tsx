import { staticQuestStory } from './story-client';

export function QuestStoryCard() {
  return (
    <div className="story-book" data-testid="story-card" data-story-source="static">
      <span className="story-tape" aria-hidden="true" />
      <span className="story-paw" aria-hidden="true">🐾</span>
      <p className="eyebrow">История квеста</p>
      <h1 id="story-title" className="story-title">{staticQuestStory.title}</h1>
      <p className="story-text">{staticQuestStory.text}</p>
      <p className="story-sign" aria-hidden="true">✨ 🏡 ✨</p>
    </div>
  );
}
