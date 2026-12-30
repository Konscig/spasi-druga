import { defaultQuestId } from '../domain/quest';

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
 * Prepared quest intros: shown immediately without any AI request.
 * These are warm illustrative texts, not a veterinary protocol.
 */
export const questStories: Record<string, QuestStory> = {
  'litter-friendship': {
    title: 'Тёплый путь к уютному уголку',
    text: 'В доме зажигается мягкий свет, и кошка с любимым человеком делают первый бережный шаг. Впереди — тихий путь к уютному уголку, знакомство с лотком и маленькие открытия 🏡. Всё идёт спокойно, без спешки.',
  },
  'coat-care': {
    title: 'Тёплый луч на пушистом боку',
    text: 'Солнце ложится на любимый плед, а рядом лежит мягкая расчёска. Совсем скоро котик сам подставит щёку под ласковые движения — если не торопить его и слушать, что он говорит хвостом и ушами 🪮✨.',
  },
  'outdoor-safety': {
    title: 'Маленький шаг за порог',
    text: 'За дверью шумит большой мир, но сначала — тихий дом, любимая полка и мягкая шлейка. Котик сам выберет, готов ли он к первому шагу. А если нет — это тоже хороший ответ 🐾🌿.',
  },
};

export const staticQuestStory: QuestStory = questStories[defaultQuestId];

export function questStoryFor(questId: string): QuestStory {
  return questStories[questId] ?? staticQuestStory;
}
