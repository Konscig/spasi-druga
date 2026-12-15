export const QUEST_STORY_CUE = 'tray_quest_intro' as const;
export const QUEST_STORY_CLIENT_TIMEOUT_MS = 45_000;
const QUEST_STORY_CACHE_KEY = 'spasi-quest-story-cache-v1';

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

export const fallbackQuestStory: QuestStory = {
  title: 'Начало маленького приключения',
  text: 'В уютном доме живёт любопытный котик. Ему предстоит познакомиться с лотком и освоиться в своём уголке — без спешки и принуждения. Впереди четыре маленьких шага, и каждый можно пройти в удобном темпе.',
};

export class QuestStoryClientError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'QuestStoryClientError';
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStory(value: unknown): QuestStory | null {
  if (!isRecord(value) || value.status !== 'ok') return null;
  if (typeof value.title !== 'string' || typeof value.text !== 'string') return null;
  const title = value.title.trim();
  const text = value.text.trim();
  if (!title || !text) return null;
  return { title, text };
}

export function loadCachedQuestStory(): QuestStory | null {
  try {
    const raw = window.sessionStorage.getItem(QUEST_STORY_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (typeof parsed.title !== 'string' || typeof parsed.text !== 'string') return null;
    const title = parsed.title.trim();
    const text = parsed.text.trim();
    return title && text ? { title, text } : null;
  } catch {
    return null;
  }
}

export function cacheQuestStory(story: QuestStory): void {
  try {
    window.sessionStorage.setItem(QUEST_STORY_CACHE_KEY, JSON.stringify(story));
  } catch {
    // Session storage can be unavailable; the in-memory story still works.
  }
}

export function clearCachedQuestStory(): void {
  try {
    window.sessionStorage.removeItem(QUEST_STORY_CACHE_KEY);
  } catch {
    // Ignore storage restrictions.
  }
}

let storyInFlight: Promise<QuestStory> | null = null;

/**
 * Loads the short quest intro once per cue. Only the cue is sent; profile,
 * pet name, photos and notes are never part of this request.
 */
export function requestQuestStoryOnce(): Promise<QuestStory> {
  const cached = loadCachedQuestStory();
  if (cached) return Promise.resolve(cached);
  if (storyInFlight) return storyInFlight;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), QUEST_STORY_CLIENT_TIMEOUT_MS);
  const promise = (async (): Promise<QuestStory> => {
    let response: Response;
    try {
      response = await fetch('/api/story', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ cue: QUEST_STORY_CUE }),
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new QuestStoryClientError('story_timeout');
      }
      throw new QuestStoryClientError('story_network_error');
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new QuestStoryClientError('story_invalid_response');
    }

    if (response.ok) {
      const story = parseStory(body);
      if (story) {
        cacheQuestStory(story);
        return story;
      }
    }
    const code = isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string'
      ? body.error.code
      : 'story_failed';
    throw new QuestStoryClientError(code);
  })().finally(() => {
    window.clearTimeout(timeoutId);
    storyInFlight = null;
  });

  storyInFlight = promise;
  return promise;
}
