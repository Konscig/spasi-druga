import { staticHintForComment, type StepCopyId } from './stepCopy';

type StepNoteCardProps = {
  stepId: StepCopyId;
  evidenceKind?: string;
  revisitingUnknown?: boolean;
  note?: string;
};

export function StepNoteCard({ stepId, evidenceKind, revisitingUnknown = false, note }: StepNoteCardProps) {
  let text: string;
  if (note) {
    text = note;
  } else if (revisitingUnknown) {
    if (evidenceKind && ['location_photo', 'tray_photo', 'care_photo'].includes(evidenceKind)) {
      text = 'Загрузите фото ещё раз: выберите файл ниже. Если точных данных нет — можно остановить маршрут.';
    } else if (evidenceKind === 'environment_checklist') {
      text = 'Отметьте выполненные условия заново и нажмите «Отметить». Если точных данных нет — можно остановить маршрут.';
    } else if (evidenceKind === 'knowledge_check') {
      text = 'Выберите верный вариант ответа. Если точных данных нет — можно остановить маршрут.';
    } else {
      text = 'Уточните это свидетельство текстом. Если точных данных нет — можно остановить маршрут.';
    }
  } else {
    text = staticHintForComment(stepId, evidenceKind);
  }

  return (
    <aside
      className="step-note step-note-draft"
      aria-label="Учебная подсказка"
      data-testid="step-comment"
      data-comment-source="static"
    >
      <span className="step-note-mark" aria-hidden="true">“</span>
      <div className="step-note-body">
        <span className="step-note-label">Учебная подсказка</span>
        <p className="step-note-text">{text}</p>
      </div>
    </aside>
  );
}
