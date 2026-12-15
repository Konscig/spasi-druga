import { staticHintForComment, type StepCopyId } from './stepCopy';

type StepNoteCardProps = {
  stepId: StepCopyId;
  evidenceKind?: string;
};

export function StepNoteCard({ stepId, evidenceKind }: StepNoteCardProps) {
  const text = staticHintForComment(stepId, evidenceKind);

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
