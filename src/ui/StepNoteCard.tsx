import { staticHintForComment, type StepCopyId } from './stepCopy';

type StepNoteCardProps = {
  stepId?: StepCopyId;
  evidenceKind?: string;
  revisitingUnknown?: boolean;
  note?: string;
  text?: string;
  label?: string;
};

function revisitHint(evidenceKind?: string): string {
  if (evidenceKind && ['location_photo', 'tray_photo', 'care_photo', 'coat_photo', 'tool_photo', 'safe_place_photo', 'harness_photo'].includes(evidenceKind)) {
    return 'Загрузите фото ещё раз: выберите файл ниже. Если точных данных нет — можно остановить маршрут.';
  }
  if (evidenceKind && ['environment_checklist', 'coat_checklist', 'home_checklist'].includes(evidenceKind)) {
    return 'Отметьте выполненные условия заново. Если точных данных нет — можно остановить маршрут.';
  }
  if (evidenceKind === 'knowledge_check') {
    return 'Выберите верный вариант ответа. Если точных данных нет — можно остановить маршрут.';
  }
  return 'Добавьте короткую запись. Если точных данных нет — можно остановить маршрут.';
}

export function StepNoteCard({ stepId, evidenceKind, revisitingUnknown = false, note, text, label = 'Подсказка' }: StepNoteCardProps) {
  let resolvedText: string;
  if (text) {
    resolvedText = text;
  } else if (note) {
    resolvedText = note;
  } else if (revisitingUnknown) {
    resolvedText = revisitHint(evidenceKind);
  } else if (stepId) {
    resolvedText = staticHintForComment(stepId, evidenceKind);
  } else {
    resolvedText = '';
  }

  return (
    <aside
      className="step-note"
      aria-label={label}
      data-testid="step-comment"
      data-comment-source="static"
    >
      <p className="kicker">{label}</p>
      <p>{resolvedText}</p>
    </aside>
  );
}
