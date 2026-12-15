import type { StepCopyId } from './stepCopy';

export class StepCommentClientError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'StepCommentClientError';
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Sends only the step id and, for evidence screens, the evidence kind.
 * No profile fields, notes or photos are ever sent to /api/comment.
 */
export async function fetchStepComment(
  request: { stepId: StepCopyId; evidenceKind?: string },
  signal?: AbortSignal,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch('/api/comment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new StepCommentClientError('comment_network_error');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new StepCommentClientError('comment_invalid_response');
  }

  if (
    response.ok
    && isRecord(body)
    && body.status === 'ok'
    && typeof body.text === 'string'
  ) {
    const text = body.text.trim();
    if (text) return text;
  }

  const code = isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string'
    ? body.error.code
    : 'comment_failed';
  throw new StepCommentClientError(code);
}
