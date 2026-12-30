import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import {
  COMMERCE_CURRENCY,
  PAID_QUEST_IDS,
  priceForQuest,
} from '../src/commerce/catalog';

const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const TOKEN_VERSION = 1 as const;
const TOKEN_TYPE = 'quest-entitlement' as const;
const MAX_TOKEN_LENGTH = 2048;

export const checkoutRequestSchema = z.object({
  questId: z.string().trim().min(1).max(64),
  accountId: z.string().trim().regex(ACCOUNT_ID_PATTERN),
  confirm: z.literal(true),
}).strict();

export const verifyRequestSchema = z.object({
  token: z.string().trim().min(1).max(MAX_TOKEN_LENGTH),
  questId: z.string().trim().min(1).max(64),
  accountId: z.string().trim().regex(ACCOUNT_ID_PATTERN),
}).strict();

export const entitlementPayloadSchema = z.object({
  v: z.literal(TOKEN_VERSION),
  typ: z.literal(TOKEN_TYPE),
  provider: z.literal('demo'),
  questId: z.string().trim().min(1).max(64),
  accountId: z.string().trim().regex(ACCOUNT_ID_PATTERN),
  amountRub: z.number().int().positive(),
  currency: z.literal(COMMERCE_CURRENCY),
  receiptId: z.string().trim().min(8).max(80),
  paidAt: z.string().datetime(),
}).strict();

export type EntitlementPayload = z.infer<typeof entitlementPayloadSchema>;
export type PublicEntitlement = Omit<EntitlementPayload, 'v' | 'typ'>;

export type CommerceReceipt = PublicEntitlement & {
  token: string;
};

function toPublicEntitlement(payload: EntitlementPayload): PublicEntitlement {
  return {
    provider: payload.provider,
    questId: payload.questId,
    accountId: payload.accountId,
    amountRub: payload.amountRub,
    currency: payload.currency,
    receiptId: payload.receiptId,
    paidAt: payload.paidAt,
  };
}

export type CommerceResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string; message: string };

function base64UrlEncode(value: string | Buffer): string {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    return Buffer.from(padded, 'base64');
  } catch {
    return null;
  }
}

function signPayload(encodedPayload: string, secret: string): string {
  return base64UrlEncode(createHmac('sha256', secret).update(encodedPayload).digest());
}

export function resolveCommerceSecret(
  env: NodeJS.ProcessEnv = process.env,
  explicitSecret?: string,
): { secret: string; ephemeral: boolean } {
  const configured = (explicitSecret ?? env.COMMERCE_SIGNING_SECRET ?? '').trim();
  if (configured.length >= 32) {
    return { secret: configured, ephemeral: false };
  }
  return { secret: randomBytes(32).toString('hex'), ephemeral: true };
}

export function catalogResponse() {
  return {
    status: 'ok' as const,
    mode: 'demo' as const,
    currency: COMMERCE_CURRENCY,
    provider: 'demo' as const,
    quests: PAID_QUEST_IDS.map((questId) => ({
      questId,
      priceRub: priceForQuest(questId),
    })),
  };
}

export function createDemoCheckout(
  input: unknown,
  deps: { secret: string; now?: () => Date; accountId?: string },
): CommerceResult<{ status: 'ok'; mode: 'demo'; receipt: CommerceReceipt }> {
  const parsed = checkoutRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_checkout',
      message: 'Проверьте параметры покупки: лишние или неверные поля отклонены.',
    };
  }
  const { questId, accountId } = parsed.data;
  const amountRub = priceForQuest(questId);
  if (amountRub === null) {
    return {
      ok: false,
      status: 404,
      code: 'quest_not_for_sale',
      message: 'Этот квест не продаётся.',
    };
  }
  // The client never supplies the price; extra fields (e.g. card data or a
  // forged amount) are rejected by the strict schema above.
  const paidAt = (deps.now?.() ?? new Date()).toISOString();
  const payload: EntitlementPayload = {
    v: TOKEN_VERSION,
    typ: TOKEN_TYPE,
    provider: 'demo',
    questId,
    accountId,
    amountRub,
    currency: COMMERCE_CURRENCY,
    receiptId: `demo_${randomUUID()}`,
    paidAt,
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const token = `${encoded}.${signPayload(encoded, deps.secret)}`;
  return {
    ok: true,
    status: 200,
    data: {
      status: 'ok',
      mode: 'demo',
      receipt: { ...toPublicEntitlement(payload), token },
    },
  };
}

export function verifyDemoEntitlement(
  input: unknown,
  deps: { secret: string },
): CommerceResult<{ status: 'ok'; valid: true; entitlement: PublicEntitlement }> {
  const parsed = verifyRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_verify_request',
      message: 'Некорректный запрос проверки покупки.',
    };
  }
  const { token, questId, accountId } = parsed.data;
  const delimiter = token.indexOf('.');
  if (delimiter <= 0 || delimiter !== token.lastIndexOf('.')) {
    return { ok: false, status: 403, code: 'invalid_entitlement', message: 'Покупка не подтверждена.' };
  }
  const encoded = token.slice(0, delimiter);
  const signature = token.slice(delimiter + 1);
  const expectedSignature = signPayload(encoded, deps.secret);
  const providedBuffer = Buffer.from(signature, 'utf8');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
  if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) {
    return { ok: false, status: 403, code: 'invalid_entitlement', message: 'Покупка не подтверждена.' };
  }
  const decoded = base64UrlDecode(encoded);
  if (!decoded) {
    return { ok: false, status: 403, code: 'invalid_entitlement', message: 'Покупка не подтверждена.' };
  }
  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(decoded.toString('utf8'));
  } catch {
    return { ok: false, status: 403, code: 'invalid_entitlement', message: 'Покупка не подтверждена.' };
  }
  const payloadParsed = entitlementPayloadSchema.safeParse(rawPayload);
  if (!payloadParsed.success) {
    return { ok: false, status: 403, code: 'invalid_entitlement', message: 'Покупка не подтверждена.' };
  }
  const entitlement = payloadParsed.data;
  const expectedPrice = priceForQuest(entitlement.questId);
  if (
    entitlement.questId !== questId
    || entitlement.accountId !== accountId
    || expectedPrice === null
    || entitlement.amountRub !== expectedPrice
  ) {
    return { ok: false, status: 403, code: 'entitlement_mismatch', message: 'Покупка относится к другому квесту или профилю.' };
  }
  return {
    ok: true,
    status: 200,
    data: { status: 'ok', valid: true, entitlement: toPublicEntitlement(entitlement) },
  };
}
