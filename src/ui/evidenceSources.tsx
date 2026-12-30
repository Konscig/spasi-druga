import { quest, type StageId } from '../domain/quest';

export type SourceId = string;

export type EvidenceSource = {
  label: string;
  title: string;
  url: string;
};

export const EVIDENCE_SOURCES: Record<string, EvidenceSource> = {
  // «Дружба с лотком»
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
  // «Шерсть вокруг!»
  'aspca-grooming': {
    label: 'ASPCA',
    title: 'Cat Grooming Tips',
    url: 'https://www.aspca.org/pet-care/cat-care/cat-grooming-tips',
  },
  'rspca-grooming': {
    label: 'RSPCA',
    title: 'Grooming your cat',
    url: 'https://www.rspca.org.uk/adviceandwelfare/pets/cats/health/grooming',
  },
  'pdsa-cat-health': {
    label: 'PDSA',
    title: "Your cat's health — grooming your cat",
    url: 'https://www.pdsa.org.uk/pet-help-and-advice/looking-after-your-pet/kittens-cats/cat-health',
  },
  'cornell-hairy-dilemma': {
    label: 'Cornell Feline Health Center',
    title: 'A Hairy Dilemma',
    url: 'https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/hairy-dilemma',
  },
  'cornell-older-cats': {
    label: 'Cornell Feline Health Center',
    title: 'Loving Care for Older Cats',
    url: 'https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/loving-care-older-cats',
  },
  // «На улице»
  'aafp-2024-outdoor': {
    label: 'AAFP 2024',
    title: '2024 AAFP indoor/outdoor lifestyle position statement',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10911301/',
  },
  'spca-nz-harness': {
    label: 'SPCA New Zealand',
    title: 'Cats in Harnesses and on Leashes',
    url: 'https://www.spca.nz/advice-and-welfare/article/cats-in-harness-on-leashes',
  },
  'pdsa-lead-walk': {
    label: 'PDSA',
    title: 'Walking a cat on a lead – is it a good idea?',
    url: 'https://pdsa.org.uk/what-we-do/blog/walking-a-cat-on-a-lead-is-it-a-good-idea',
  },
  'cats-protection-leash': {
    label: 'Cats Protection',
    title: 'Should I walk my cat on a harness and lead?',
    url: 'https://cats.org.uk/cats-blog/should-i-walk-my-cat-on-a-harness-and-lead',
  },
  'sf-spca-leash': {
    label: 'SF SPCA',
    title: 'Leash Training (Cats)',
    url: 'https://sfspca.org/resource/leash-training',
  },
  'ontario-spca-leash': {
    label: 'Ontario SPCA',
    title: 'How to teach your cat to walk on a leash',
    url: 'https://ontariospca.ca/blog/how-to-teach-your-cat-to-walk-on-a-leash',
  },
  'aafp-isfm-2011-handling': {
    label: 'AAFP/ISFM 2011',
    title: 'Feline-Friendly Handling Guidelines',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11107994/',
  },
};

export const STAGE_SOURCE_IDS: Record<StageId, readonly SourceId[]> = {
  L1: quest.stages[0].sources,
  L2: quest.stages[1].sources,
  L3: quest.stages[2].sources,
  L4: quest.stages[3].sources,
};

export const ALL_REVIEW_SOURCE_IDS: readonly SourceId[] = quest.reviewSources;

export const EDUCATIONAL_SOURCES_NOTE = 'Рекомендации из открытых источников; это не диагноз и не лечение.';

type SourceLinksProps = {
  sourceIds: readonly string[];
  prefix?: string;
};

export function SourceLinks({ sourceIds, prefix = 'Источники:' }: SourceLinksProps) {
  const knownIds = Array.from(new Set(sourceIds)).filter((id) => id in EVIDENCE_SOURCES);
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

export function StageSources({
  stageId,
  sourceIds,
  prefix = 'Источники:',
}: {
  stageId?: StageId;
  sourceIds?: readonly string[];
  prefix?: string;
}) {
  const resolved = sourceIds ?? (stageId ? STAGE_SOURCE_IDS[stageId] : []);
  return <SourceLinks sourceIds={resolved} prefix={prefix} />;
}

export function SourcesNote() {
  return <p className="field-hint sources-note">{EDUCATIONAL_SOURCES_NOTE}</p>;
}

export function ReviewSources({ sourceIds = ALL_REVIEW_SOURCE_IDS }: { sourceIds?: readonly string[] }) {
  return (
    <details className="sources-details" data-testid="review-sources">
      <summary>Источники</summary>
      <div className="sources-body">
        <SourceLinks sourceIds={sourceIds} prefix="" />
        <p className="quiet small">{EDUCATIONAL_SOURCES_NOTE}</p>
      </div>
    </details>
  );
}
