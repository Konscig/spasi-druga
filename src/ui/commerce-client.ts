import { storedEntitlementSchema, type StoredEntitlement } from '../domain/app-state';

export class CommerceClientError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'CommerceClientError';
    this.code = code;
  }
}

const CHECKOUT_TIMEOUT_MS = 8000;
const MESSAGES: Record<string, string> = {
  network_error: 'Не удалось связаться с сервером покупок. Проверьте, что локальный сервер запущен.',
  timeout: 'Сервер покупок не ответил вовремя. Попробуйте ещё раз.',
  invalid_checkout: 'Сервер отклонил параметры покупки.',
  quest_not_for_sale: 'Этот квест сейчас нельзя купить.',
  invalid_entitlement: 'Покупка не подтверждена.',
  entitlement_mismatch: 'Покупка относится к другому квесту или профилю.',
  server_error: 'Сервер покупок вернул ошибку. Попробуйте ещё раз.',
};

function messageFor(code: string, fallback?: string): string {
  return MESSAGES[code] ?? fallback ?? 'Не удалось выполнить покупку. Попробуйте ещё раз.';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function parseError(response: Response): Promise<CommerceClientError> {
  let code = 'server_error';
  let message: string | undefined;
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && isRecord(body.error)) {
      if (typeof body.error.code === 'string') code = body.error.code;
      if (typeof body.error.message === 'string') message = body.error.message;
    }
  } catch {
    // Keep the generic server error message.
  }
  return new CommerceClientError(code, messageFor(code, message));
}

function parseEntitlement(value: unknown): StoredEntitlement | null {
  const parsed = storedEntitlementSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function requestQuestCheckout(
  questId: string,
  accountId: string,
): Promise<StoredEntitlement> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), CHECKOUT_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch('/api/commerce/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      // Only these three fields are sent. Price and receipt are computed on the server.
      body: JSON.stringify({ questId, accountId, confirm: true }),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new CommerceClientError('timeout', messageFor('timeout'));
    }
    throw new CommerceClientError('network_error', messageFor('network_error'));
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw await parseError(response);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new CommerceClientError('server_error', messageFor('server_error'));
  }
  if (!isRecord(body) || body.status !== 'ok' || body.mode !== 'demo' || !isRecord(body.receipt)) {
    throw new CommerceClientError('server_error', messageFor('server_error'));
  }
  const entitlement = parseEntitlement(body.receipt);
  if (
    !entitlement
    || entitlement.questId !== questId
    || entitlement.accountId !== accountId
  ) {
    throw new CommerceClientError('invalid_entitlement', messageFor('invalid_entitlement'));
  }
  return entitlement;
}

export type EntitlementVerification = 'valid' | 'invalid' | 'unavailable';

export async function verifyStoredEntitlement(
  entitlement: StoredEntitlement,
  signal?: AbortSignal,
): Promise<EntitlementVerification> {
  let response: Response;
  try {
    response = await fetch('/api/commerce/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        token: entitlement.token,
        questId: entitlement.questId,
        accountId: entitlement.accountId,
      }),
      signal,
    });
  } catch {
    return 'unavailable';
  }
  if (response.status === 400 || response.status === 401 || response.status === 403) {
    return 'invalid';
  }
  if (!response.ok) {
    return 'unavailable';
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return 'unavailable';
  }
  if (
    !isRecord(body)
    || body.status !== 'ok'
    || body.valid !== true
    || !isRecord(body.entitlement)
  ) {
    return 'invalid';
  }
  const verified = parseEntitlement({ ...entitlement, ...body.entitlement });
  if (
    !verified
    || verified.questId !== entitlement.questId
    || verified.accountId !== entitlement.accountId
    || verified.amountRub !== entitlement.amountRub
  ) {
    return 'invalid';
  }
  return 'valid';
}

export function commerceErrorMessage(error: unknown): string {
  if (error instanceof CommerceClientError) return error.message;
  return 'Не удалось выполнить покупку. Попробуйте ещё раз.';
}
