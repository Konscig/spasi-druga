export function questStorySeenKey(questId: string): string {
  return `spasi-quest-story-seen-v1:${questId}`;
}

export function hasSeenQuestStory(questId: string): boolean {
  try {
    return window.localStorage.getItem(questStorySeenKey(questId)) === '1';
  } catch {
    return false;
  }
}

export function markQuestStorySeen(questId: string): void {
  try {
    window.localStorage.setItem(questStorySeenKey(questId), '1');
  } catch {
    // Local storage can be unavailable; the current session still continues.
  }
}

export function clearQuestStorySeen(questId: string): void {
  try {
    window.localStorage.removeItem(questStorySeenKey(questId));
  } catch {
    // Ignore storage restrictions.
  }
}

export type QuestStory = {
  title: string;
  text: string;
};

/**
 * Prepared quest intro copy: shown immediately without any AI request.
 * The story is illustrative educational text, not a veterinary protocol.
 */
export const staticQuestStory: QuestStory = {
  title: 'Тёплый путь к уютному уголку',
  text: 'В доме зажигается мягкий свет, и кошка с любимым человеком делают первый бережный шаг. Впереди — тихий путь к уютному уголку, знакомство с лотком и маленькие открытия 🏡. Всё идёт спокойно, без спешки.',
};
