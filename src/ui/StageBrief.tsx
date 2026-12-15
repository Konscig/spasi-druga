import type { StageId } from '../domain/quest';
import { SourcesNote, StageSources } from './evidenceSources';

type BriefStage = {
  id: StageId;
  title: string;
  brief: {
    now: string;
    todo: string;
    result: string;
  };
};

function StageBriefBlocks({ stage }: { stage: BriefStage }) {
  return (
    <div className="stage-brief-blocks">
      <div className="stage-brief-row">
        <span className="stage-brief-label">Сейчас</span>
        <p>{stage.brief.now}</p>
      </div>
      <div className="stage-brief-row">
        <span className="stage-brief-label">Что сделать</span>
        <p>{stage.brief.todo}</p>
      </div>
      <div className="stage-brief-row">
        <span className="stage-brief-label">Результат</span>
        <p>{stage.brief.result}</p>
      </div>
      <div className="stage-brief-sources">
        <StageSources stageId={stage.id} />
        <SourcesNote />
      </div>
    </div>
  );
}

export function StageBriefFull({
  stage,
  stageNumber,
}: {
  stage: BriefStage;
  stageNumber: number;
}) {
  return (
    <div className="step-content stage-brief-full" data-testid="stage-brief">
      <p className="eyebrow">Этап {stageNumber} из 4 · Справка</p>
      <h1 id="active-task-title">{stage.title}</h1>
      <StageBriefBlocks stage={stage} />
    </div>
  );
}

export function StageBriefCollapsed({
  stage,
  stageNumber,
}: {
  stage: BriefStage;
  stageNumber: number;
}) {
  return (
    <details className="stage-brief-collapsed" data-testid="stage-brief-collapsed">
      <summary>Этап {stageNumber} из 4 · {stage.title} — справка</summary>
      <div className="stage-brief-collapsed-body">
        <StageBriefBlocks stage={stage} />
      </div>
    </details>
  );
}
