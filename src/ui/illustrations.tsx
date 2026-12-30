type IconName =
  | 'paw'
  | 'map'
  | 'review'
  | 'book'
  | 'arrow'
  | 'back'
  | 'check'
  | 'lock'
  | 'alert'
  | 'camera'
  | 'clock';

type ArtName = 'cover' | 'home' | 'fur' | 'outside' | 'camera';

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ? `ico ${className}` : 'ico'} aria-hidden="true" focusable="false">
      <use href={`#i-${name}`} />
    </svg>
  );
}

export function Art({ name, className }: { name: ArtName; className?: string }) {
  return (
    <svg className={className ? `art ${className}` : 'art'} aria-hidden="true" focusable="false">
      <use href={`#art-${name}`} />
    </svg>
  );
}

export function IllustrationSprite() {
  return (
    <svg className="sprite" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      <defs>
        <symbol id="i-paw" viewBox="0 0 24 24">
          <path fill="currentColor" stroke="none" d="M12 11c-2.8 0-5.8 3.2-5.8 5.3 0 1.7 1.2 2.8 2.7 2.8 1.2 0 2-.8 3.1-.8s1.9.8 3.1.8c1.5 0 2.7-1.1 2.7-2.8 0-2.1-3-5.3-5.8-5.3Z" />
          <ellipse cx="5.4" cy="10" rx="2" ry="2.5" transform="rotate(-24 5.4 10)" fill="currentColor" stroke="none" />
          <ellipse cx="18.6" cy="10" rx="2" ry="2.5" transform="rotate(24 18.6 10)" fill="currentColor" stroke="none" />
          <ellipse cx="9.4" cy="6.8" rx="2" ry="2.6" fill="currentColor" stroke="none" />
          <ellipse cx="14.6" cy="6.8" rx="2" ry="2.6" fill="currentColor" stroke="none" />
        </symbol>
        <symbol id="i-map" viewBox="0 0 24 24">
          <path d="M7 17c0-5 10-3 10-10M12 4h.01" />
          <circle cx="6" cy="18" r="2" />
          <circle cx="17" cy="6" r="2" />
        </symbol>
        <symbol id="i-review" viewBox="0 0 24 24">
          <rect x="5" y="3" width="14" height="18" rx="3" />
          <path d="M9 8h6m-6 4h6m-6 4h3" />
        </symbol>
        <symbol id="i-book" viewBox="0 0 24 24">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M9 4v16m4-11h3m-3 4h3" />
        </symbol>
        <symbol id="i-arrow" viewBox="0 0 24 24">
          <path d="M4 12h15m-6-6 6 6-6 6" />
        </symbol>
        <symbol id="i-back" viewBox="0 0 24 24">
          <path d="m14 6-6 6 6 6" />
        </symbol>
        <symbol id="i-check" viewBox="0 0 24 24">
          <path d="m5 12 4 4 10-10" />
        </symbol>
        <symbol id="i-lock" viewBox="0 0 24 24">
          <rect x="6" y="10" width="12" height="10" rx="2" />
          <path d="M9 10V7a3 3 0 0 1 6 0v3" />
        </symbol>
        <symbol id="i-alert" viewBox="0 0 24 24">
          <path d="M12 7v5m0 4h.01" />
          <circle cx="12" cy="12" r="9" />
        </symbol>
        <symbol id="i-camera" viewBox="0 0 24 24">
          <path d="M3 8h4l2-3h6l2 3h4v12H3Z" />
          <circle cx="12" cy="13" r="3" />
        </symbol>
        <symbol id="i-clock" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v6l4 2" />
        </symbol>
        <symbol id="cat" viewBox="0 0 135 118">
          <path d="M86 89c13 4 28 3 31-6 4-11-8-16-13-10" fill="none" strokeWidth="8" />
          <path d="M47 64c-14 3-25 16-23 33h73c4-17-7-32-24-36" className="cat-body" />
          <path d="M25 42 21 15q1-5 6-4l22 16q11-4 23-1L92 10q5-2 6 4l-1 27c5 7 6 18 2 25-6 12-20 14-37 14s-32-4-38-16q-5-10 1-22Z" className="cat-body" />
          <path d="M29 22l13 10-11 5Zm59-1-12 11 12 4Z" className="cat-mark" stroke="none" />
          <path d="M53 29q3 10 5 7l4-9m6 1-2 8m-31 16q5-6 10 0m29 0q5-6 10 0M59 62l-3 4q-3 1-6-2m9-2 3 4q3 1 6-2M38 85v10m9-7v8m26-9v9m9-11v11M20 55l-11-3m11 10-11 2m91-10 11-3m-10 10 11 2" fill="none" />
          <path d="M55 58h8l-4 4Z" className="cat-mark" />
        </symbol>
        <symbol id="art-cover" viewBox="0 0 180 170">
          <path className="moon" d="M21 136V86a68 68 0 0 1 136 0v50Z" stroke="none" />
          <path d="M18 139V88a71 71 0 0 1 142 0v51Z" fill="none" strokeDasharray="2 5" />
          <path d="M18 115q27-17 57-3t80-5m-135 22q25-13 48-5t90-1" fill="none" opacity=".45" />
          <path d="M36 116V65m0 26q-15-2-16-15 13 1 16 15Zm0-7q13-3 15-14-12 1-15 14Zm0 17q-13-1-17-11 11 0 17 11Zm104 16V77m0 22q14-2 16-13-12 0-16 13Z" fill="none" />
          <path d="M123 39v12m-6-6h12m-77 8v8m-4-4h8m104 6h.1M55 143q33 12 63 0" fill="none" />
          <use href="#cat" x="37" y="58" width="115" height="101" />
        </symbol>
        <symbol id="art-home" viewBox="0 0 96 96">
          <circle cx="48" cy="47" r="39" className="stamp-disc" stroke="none" />
          <path d="M17 51 48 24l31 27M24 48v26h48V48m-31 26V56h14v18M61 35V27h8v15m-33 3h.1m23 0h.1M15 81h66M19 72V60m58 12V60m-61 5-4-4m68 4 4-4" fill="none" />
          <path d="M42 49q6-7 12 0" fill="none" />
        </symbol>
        <symbol id="art-fur" viewBox="0 0 96 96">
          <circle cx="48" cy="47" r="39" className="stamp-disc" stroke="none" />
          <g transform="rotate(-28 49 48)">
            <rect x="24" y="30" width="47" height="13" rx="6" className="cat-mark" />
            <path d="M29 43v18m7-18v21m7-21v23m7-23v23m7-23v21m7-21v18" fill="none" />
          </g>
          <path d="M29 23h10m-5-5v10m27 48h10m-5-5v10" fill="none" />
        </symbol>
        <symbol id="art-outside" viewBox="0 0 96 96">
          <circle cx="48" cy="47" r="39" className="stamp-disc" stroke="none" />
          <path d="M27 29q14-7 22 8l13 24q3 9-5 11-8 3-13-5L23 43q-7-8 4-14Zm11 24q9-9 19-9 10 0 11 7t-13 14M43 32q17-15 29-8 7 3 5 10m-9 34q12 4 17-3M22 68l2 8m0-4 5-6m48-16h.1" fill="none" />
          <rect x="43" y="44" width="9" height="8" rx="2" transform="rotate(-34 47 48)" className="cat-mark" />
        </symbol>
        <symbol id="art-camera" viewBox="0 0 96 96">
          <circle cx="48" cy="48" r="38" className="stamp-disc" stroke="none" />
          <path d="M20 35h15l6-9h16l6 9h12v35H20Z" fill="none" />
          <circle cx="48" cy="51" r="11" fill="none" />
          <path d="M64 42h5M19 22h8m-4-4v8m48 52h8m-4-4v8" fill="none" />
        </symbol>
      </defs>
    </svg>
  );
}
