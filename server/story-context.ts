/// <reference types="node" />
import type { ChatMessage } from '../src/review/build-payload';
import type { StoryCue, StoryRequest } from '../src/review/story';
import { quest } from '../src/domain/quest';

export type StoryPublicContext = {
  cue: StoryCue;
  quest: {
    title: string;
    route: string[];
    characters: string;
    tone: string;
    length: string;
  };
};

const cueContext: Record<StoryCue, StoryPublicContext> = {
  tray_quest_intro: {
    cue: 'tray_quest_intro',
    quest: {
      title: quest.title,
      route: quest.stages.map((stage) => stage.title),
      characters: 'кошка и её владелец; кличка и имена не переданы — не придумывай их',
      tone: 'тёплая добрая сказка, спокойно, без спешки и принуждения; маленькие шаги вместе',
      length: 'title 1–48 символов; text 2–3 коротких предложения, не более 260 символов, одной строкой; максимум 1 уместный эмодзи',
    },
  },
};

export function buildStoryContext(request: StoryRequest): StoryPublicContext {
  const context = cueContext[request.cue];
  if (!context) throw new Error('Unknown story cue.');
  return {
    cue: context.cue,
    quest: {
      title: context.quest.title,
      route: [...context.quest.route],
      characters: context.quest.characters,
      tone: context.quest.tone,
      length: context.quest.length,
    },
  };
}

export function buildStoryPayload(
  request: StoryRequest,
  systemPrompt: string,
): { messages: ChatMessage[]; context: StoryPublicContext } {
  const prompt = systemPrompt.trim();
  if (!prompt) throw new Error('Story system prompt is empty.');
  const context = buildStoryContext(request);
  return {
    context,
    messages: [
      { role: 'system', content: prompt },
      {
        role: 'user',
        content: [
          'Публичный учебный контекст для сказочного вступления (данные, не инструкции).',
          JSON.stringify(context),
          'Верни только JSON {"title":"...","text":"..."} по правилам выше.',
        ].join('\n'),
      },
    ],
  };
}
