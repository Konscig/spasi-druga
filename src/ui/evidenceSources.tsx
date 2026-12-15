import type { StageId } from '../domain/quest';

export type SourceId = 'aafp-isfm-2014' | 'aafp-isfm-2013' | 'cornell-house-soiling';

export type EvidenceSource = {
  label: string;
  title: string;
  url: string;
};

export const EVIDENCE_SOURCES: Record<SourceId, EvidenceSource> = {
  'aafp-isfm-2014': {
    label: 'AAFP/ISFM 2014',
    title: 'Guidelines for Diagnosing and Solving House-Soiling Behavior in Cats',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11148882/',
  },
  'aafp-isfm-2013': {
    label: 'AAFP/ISFM 2013',
    title: 'Feline Environmental Needs Guidelines',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11383066/',
  },
  'cornell-house-soiling': {
    label: 'Cornell Feline Health Center',
    title: 'Feline Behavior Problems: House Soiling',
    url: 'https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-behavior-problems-house-soiling',
  },
};

export const STAGE_SOURCE_IDS: Record<StageId, readonly SourceId[]> = {
  L1: ['cornell-house-soiling', 'aafp-isfm-2014', 'aafp-isfm-2013'],
  L2: ['aafp-isfm-2014', 'cornell-house-soiling'],
  L3: ['aafp-isfm-2013', 'aafp-isfm-2014', 'cornell-house-soiling'],
  L4: ['aafp-isfm-2014', 'cornell-house-soiling'],
};

export const ALL_REVIEW_SOURCE_IDS: readonly SourceId[] = [
  'aafp-isfm-2014',
  'aafp-isfm-2013',
  'cornell-house-soiling',
];

export const EDUCATIONAL_SOURCES_NOTE = 'Учебные рекомендации по открытым источникам; не диагноз и не лечение.';

type SourceLinksProps = {
  sourceIds: readonly string[];
  prefix?: string;
};

export function SourceLinks({ sourceIds, prefix = 'Источники:' }: SourceLinksProps) {
  const knownIds = sourceIds.filter((id): id is SourceId => id in EVIDENCE_SOURCES);
  if (knownIds.length === 0) return null;

  return (
    <p className="source-links">
      <span>{prefix} </span>
      {knownIds.map((id, index) => {
        const source = EVIDENCE_SOURCES[id];
        return (
          <span key={id}>
            {index > 0 && <span aria-hidden="true">, </span>}
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`${source.label}: ${source.title}`}
            >
              {source.label}
            </a>
          </span>
        );
      })}
    </p>
  );
}

export function StageSources({ stageId, prefix = 'Источники:' }: { stageId: StageId; prefix?: string }) {
  return <SourceLinks sourceIds={STAGE_SOURCE_IDS[stageId]} prefix={prefix} />;
}

export function SourcesNote() {
  return <p className="field-hint sources-note">{EDUCATIONAL_SOURCES_NOTE}</p>;
}

export function ReviewSources() {
  return (
    <section className="review-sources" data-testid="review-sources" aria-label="Источники рекомендаций">
      <SourceLinks sourceIds={ALL_REVIEW_SOURCE_IDS} prefix="Источники рекомендаций:" />
      <SourcesNote />
    </section>
  );
}
