import type { StageId } from '../domain/quest';

/**
 * Учебные подсказки — краткий пересказ черновика из data/quest.json
 * и нейтральные памятки к свидетельствам. Это не ветеринарный протокол
 * и не экспертные правила; используются как fallback, если GigaChat недоступен.
 */
export type StepCopyId = StageId | 'Q0';

export const stepHints: Record<StepCopyId, string> = {
  Q0: 'Пара коротких вопросов перед стартом. Имя и кличку можно пропустить.',
  L1: 'Начнём с места для лотка. Выберите тихий уголок, куда легко добраться, отдельно от еды и воды.',
  L2: 'Теперь сам лоток. Проверьте размер, вход и наполнитель — и не меняйте привычные условия резко.',
  L3: 'Покажите котику лоток без принуждения. Пусть знакомство идёт в его темпе.',
  L4: 'Дальше — чистота и наблюдение. Отмечайте только то, что действительно заметили.',
};

export const evidenceHints: Record<string, string> = {
  location_photo: 'Сфотографируйте место с лотком целиком при хорошем свете: должны быть видны расположение и свободный подход.',
  environment_checklist: 'Отметьте только то, что действительно проверили. Если не уверены — можно выбрать «Пока неизвестно».',
  tray_photo: 'Сфотографируйте лоток целиком при хорошем свете: должны быть видны размер, вход и наполнитель.',
  measurements: 'Запишите только то, что измерили. Если не измеряли — можно оставить «Пока неизвестно».',
  equipment_answers: 'Коротко опишите лоток и наполнитель. Указывайте только то, что знаете.',
  use_mark: 'Отметьте, если показывали котику лоток. Если не показывали — можно выбрать «Пока неизвестно».',
  observations: 'Запишите только то, что заметили. Если наблюдений пока нет — можно выбрать «Пока неизвестно».',
  care_photo: 'Сфотографируйте чистый лоток целиком при хорошем свете. Важно, чтобы было видно его состояние.',
};

export function staticHintForComment(stepId: StepCopyId, evidenceKind?: string): string {
  if (evidenceKind && evidenceHints[evidenceKind]) return evidenceHints[evidenceKind];
  return stepHints[stepId];
}

export function commentCacheKey(stepId: StepCopyId, evidenceKind?: string): string {
  return evidenceKind ? `${stepId}:${evidenceKind}` : stepId;
}

export function commentRequestBody(
  stepId: StepCopyId,
  evidenceKind?: string,
): { stepId: StepCopyId; evidenceKind?: string } {
  return evidenceKind ? { stepId, evidenceKind } : { stepId };
}
