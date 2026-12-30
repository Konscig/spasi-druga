import type { StageId } from '../domain/quest';
import { EDUCATIONAL_SOURCES_NOTE, SourceLinks } from './evidenceSources';

type BriefStage = {
  id: StageId;
  title: string;
  sources: readonly string[];
  brief: {
    now: string;
    todo: string;
    result: string;
  };
};

function StageBriefBlocks({ stage }: { stage: BriefStage }) {
  return (
    <>
      <dl className="panel flush stage-brief-blocks">
        <div className="stage-brief-row">
          <dt>Сейчас</dt>
          <dd>{stage.brief.now}</dd>
        </div>
        <div className="stage-brief-row">
          <dt>Что сделать</dt>
          <dd>{stage.brief.todo}</dd>
        </div>
        <div className="stage-brief-row">
          <dt>Результат</dt>
          <dd>{stage.brief.result}</dd>
        </div>
      </dl>
      <details className="sources-details">
        <summary>Источники</summary>
        <div className="sources-body">
          <SourceLinks sourceIds={stage.sources} prefix="" />
          <p className="quiet small">{EDUCATIONAL_SOURCES_NOTE}</p>
        </div>
      </details>
    </>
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
    <div className="step-content stack stage-brief-full" data-testid="stage-brief" data-stage-number={stageNumber}>
      <p className="kicker">Справка</p>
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
    <details className="brief-collapsed" data-testid="stage-brief-collapsed" data-stage-number={stageNumber}>
      <summary>Справка этапа</summary>
      <div className="stack stage-brief-collapsed-body">
        <StageBriefBlocks stage={stage} />
      </div>
    </details>
  );
}
