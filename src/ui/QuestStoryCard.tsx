import { Art } from './illustrations';
import { questStoryFor } from './story-client';

export function QuestStoryCard({ questId }: { questId?: string }) {
  const story = questStoryFor(questId ?? '');
  return (
    <div className="stack story-book" data-testid="story-card" data-story-source="static">
      <div className="display-stamp">
        <Art name="cover" className="large-art" />
      </div>
      <p className="kicker">История квеста</p>
      <h1 id="story-title" className="story-title">{story.title}</h1>
      <p className="lead">{story.text}</p>
    </div>
  );
}
