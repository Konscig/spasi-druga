import quest from '../../data/quest.json';

export type QuestContent = typeof quest;

export function isEducationalDraft(content: QuestContent): boolean {
  return content.contentStatus === 'educational_draft' && content.expertApproved === false;
}

export { quest };
