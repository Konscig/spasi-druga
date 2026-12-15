import { useEffect, useState } from 'react';
import { fetchStepComment } from './comment-client';
import {
  commentCacheKey,
  commentRequestBody,
  staticHintForComment,
  type StepCopyId,
} from './stepCopy';

const COMMENT_TIMEOUT_MS = 30_000;
const commentCache = new Map<string, string>();
const commentInFlight = new Map<string, Promise<string>>();

function fetchCommentOnce(cacheKey: string, request: { stepId: StepCopyId; evidenceKind?: string }): Promise<string> {
  const existing = commentInFlight.get(cacheKey);
  if (existing) return existing;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), COMMENT_TIMEOUT_MS);
  const promise = fetchStepComment(request, controller.signal)
    .then((text) => {
      commentCache.set(cacheKey, text);
      return text;
    })
    .finally(() => {
      window.clearTimeout(timeoutId);
      commentInFlight.delete(cacheKey);
    });
  commentInFlight.set(cacheKey, promise);
  return promise;
}

type CommentState =
  | { key: string; status: 'loading' }
  | { key: string; status: 'gigachat'; text: string }
  | { key: string; status: 'draft'; text: string };

type StepNoteCardProps = {
  stepId: StepCopyId;
  evidenceKind?: string;
};

export function StepNoteCard({ stepId, evidenceKind }: StepNoteCardProps) {
  const cacheKey = commentCacheKey(stepId, evidenceKind);
  const staticText = staticHintForComment(stepId, evidenceKind);
  const [state, setState] = useState<CommentState>(() => {
    const cached = commentCache.get(cacheKey);
    return cached
      ? { key: cacheKey, status: 'gigachat', text: cached }
      : { key: cacheKey, status: 'loading' };
  });

  useEffect(() => {
    const cached = commentCache.get(cacheKey);
    if (cached) {
      setState({ key: cacheKey, status: 'gigachat', text: cached });
      return;
    }

    setState({ key: cacheKey, status: 'loading' });
    let cancelled = false;

    void fetchCommentOnce(cacheKey, commentRequestBody(stepId, evidenceKind))
      .then((text) => {
        if (cancelled) return;
        setState({ key: cacheKey, status: 'gigachat', text });
      })
      .catch(() => {
        if (cancelled) return;
        setState({ key: cacheKey, status: 'draft', text: staticText });
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, stepId, evidenceKind, staticText]);

  const current: CommentState = state.key === cacheKey
    ? state
    : { key: cacheKey, status: 'loading' };
  const isLoading = current.status === 'loading';
  const source = current.status === 'gigachat' ? 'gigachat' : current.status === 'draft' ? 'draft' : 'loading';
  const label = isLoading
    ? 'GigaChat · учебная подсказка'
    : source === 'gigachat'
      ? 'GigaChat · учебная подсказка'
      : 'Подсказка из черновика';
  const text = current.status === 'loading'
    ? 'GigaChat подбирает слова…'
    : current.text;

  return (
    <aside
      className={`step-note step-note-${source}`}
      aria-label="Учебная подсказка"
      data-testid="step-comment"
      data-comment-source={source}
    >
      <span className="step-note-mark" aria-hidden="true">“</span>
      <div className="step-note-body">
        <span className="step-note-label">{label}</span>
        <p className="step-note-text">{text}</p>
      </div>
    </aside>
  );
}
