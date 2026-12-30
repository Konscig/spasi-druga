/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createReviewServer, type ReviewServerDeps } from '../../server/index';
import {
  createDemoCheckout,
  resolveCommerceSecret,
  verifyDemoEntitlement,
} from '../../server/commerce-service';
import { QUEST_PRICES_RUB } from '../commerce/catalog';

const SECRET = 'commerce-test-secret-that-is-long-enough-123456';
const ACCOUNT_A = 'account_aaaaaaaaaaaaaaaa';
const ACCOUNT_B = 'account_bbbbbbbbbbbbbbbb';

type HttpResult = { status: number; body: Record<string, unknown>; raw: string };

async function withServer(
  run: (baseUrl: string, logs: Record<string, unknown>[]) => Promise<void>,
  deps: ReviewServerDeps = {},
) {
  const logs: Record<string, unknown>[] = [];
  const server = createReviewServer({
    env: {},
    commerceSecret: SECRET,
    logger: {
      info: (metadata) => logs.push(metadata),
      error: (metadata) => logs.push(metadata),
    },
    ...deps,
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`, logs);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function postJson(
  baseUrl: string,
  path: string,
  body: unknown,
  options: { contentType?: string; rawBody?: string } = {},
): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const payload = options.rawBody ?? JSON.stringify(body);
    const request = httpRequest(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': options.contentType ?? 'application/json',
        'content-length': Buffer.byteLength(payload),
      },
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          parsed = {};
        }
        resolve({ status: response.statusCode ?? 0, body: parsed, raw });
      });
    });
    request.on('error', reject);
    request.end(payload);
  });
}

function getJson(baseUrl: string, path: string): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(`${baseUrl}${path}`, { method: 'GET' }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve({ status: response.statusCode ?? 0, body: JSON.parse(raw) as Record<string, unknown>, raw });
      });
    });
    request.on('error', reject);
    request.end();
  });
}

function checkout(baseUrl: string, questId = 'coat-care', accountId = ACCOUNT_A) {
  return postJson(baseUrl, '/api/commerce/checkout', { questId, accountId, confirm: true });
}

describe('paid quests commerce service', () => {
  it('returns the fixed catalog prices from the server', async () => {
    await withServer(async (baseUrl) => {
      const result = await getJson(baseUrl, '/api/commerce/catalog');
      expect(result.status).toBe(200);
      expect(result.body).toMatchObject({ status: 'ok', mode: 'demo', currency: 'RUB', provider: 'demo' });
      const quests = result.body.quests as Array<{ questId: string; priceRub: number }>;
      expect(quests.map((item) => item.questId).sort()).toEqual(Object.keys(QUEST_PRICES_RUB).sort());
      expect(quests.every((item) => item.priceRub === 199)).toBe(true);
    });
  });

  it('issues a signed receipt for the catalog price and verifies it for the same account and quest', async () => {
    await withServer(async (baseUrl) => {
      const response = await checkout(baseUrl);
      expect(response.status).toBe(200);
      const receipt = response.body.receipt as Record<string, unknown>;
      expect(receipt).toMatchObject({
        questId: 'coat-care',
        accountId: ACCOUNT_A,
        amountRub: 199,
        currency: 'RUB',
        provider: 'demo',
      });
      expect(typeof receipt.token).toBe('string');
      expect(String(receipt.token)).not.toContain(ACCOUNT_A);

      const verified = await postJson(baseUrl, '/api/commerce/verify', {
        token: receipt.token,
        questId: 'coat-care',
        accountId: ACCOUNT_A,
      });
      expect(verified.status).toBe(200);
      expect(verified.body).toMatchObject({ status: 'ok', valid: true });
      expect(verified.body.entitlement).toMatchObject({
        questId: 'coat-care',
        accountId: ACCOUNT_A,
        amountRub: 199,
      });
    });
  });

  it('rejects forged amounts, card data and unexpected checkout fields', async () => {
    await withServer(async (baseUrl) => {
      const withAmount = await postJson(baseUrl, '/api/commerce/checkout', {
        questId: 'coat-care', accountId: ACCOUNT_A, confirm: true, amountRub: 0,
      });
      expect(withAmount.status).toBe(400);
      expect(withAmount.body.error).toMatchObject({ code: 'invalid_checkout' });

      const withCard = await postJson(baseUrl, '/api/commerce/checkout', {
        questId: 'coat-care', accountId: ACCOUNT_A, confirm: true,
        cardNumber: '4111111111111111', cvv: '123',
      });
      expect(withCard.status).toBe(400);
      expect(withCard.raw).not.toContain('4111111111111111');

      const withoutConfirm = await postJson(baseUrl, '/api/commerce/checkout', {
        questId: 'coat-care', accountId: ACCOUNT_A,
      });
      expect(withoutConfirm.status).toBe(400);

      const badAccount = await postJson(baseUrl, '/api/commerce/checkout', {
        questId: 'coat-care', accountId: 'short', confirm: true,
      });
      expect(badAccount.status).toBe(400);

      const unknownQuest = await checkout(baseUrl, 'unknown-quest');
      expect(unknownQuest.status).toBe(404);
      expect(unknownQuest.body.error).toMatchObject({ code: 'quest_not_for_sale' });
    });
  });

  it('rejects tampered tokens, another quest or another account', async () => {
    await withServer(async (baseUrl) => {
      const response = await checkout(baseUrl);
      const receipt = response.body.receipt as { token: string };

      const otherAccount = await postJson(baseUrl, '/api/commerce/verify', {
        token: receipt.token, questId: 'coat-care', accountId: ACCOUNT_B,
      });
      expect(otherAccount.status).toBe(403);
      expect(otherAccount.body.error).toMatchObject({ code: 'entitlement_mismatch' });

      const otherQuest = await postJson(baseUrl, '/api/commerce/verify', {
        token: receipt.token, questId: 'outdoor-safety', accountId: ACCOUNT_A,
      });
      expect(otherQuest.status).toBe(403);
      expect(otherQuest.body.error).toMatchObject({ code: 'entitlement_mismatch' });

      const [encoded, signature] = receipt.token.split('.');
      const payload = JSON.parse(Buffer.from(encoded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as Record<string, unknown>;
      const tamperedPayload = Buffer.from(JSON.stringify({ ...payload, amountRub: 0 })).toString('base64url');
      const tampered = await postJson(baseUrl, '/api/commerce/verify', {
        token: `${tamperedPayload}.${signature}`, questId: 'coat-care', accountId: ACCOUNT_A,
      });
      expect(tampered.status).toBe(403);
      expect(tampered.body.error).toMatchObject({ code: 'invalid_entitlement' });

      const garbage = await postJson(baseUrl, '/api/commerce/verify', {
        token: 'not-a-token', questId: 'coat-care', accountId: ACCOUNT_A,
      });
      expect(garbage.status).toBe(403);

      const extraVerifyField = await postJson(baseUrl, '/api/commerce/verify', {
        token: receipt.token, questId: 'coat-care', accountId: ACCOUNT_A, admin: true,
      });
      expect(extraVerifyField.status).toBe(400);
    });
  });

  it('rejects wrong methods, content types, malformed JSON and oversized bodies', async () => {
    await withServer(async (baseUrl) => {
      expect((await getJson(baseUrl, '/api/commerce/checkout')).status).toBe(405);
      expect((await postJson(baseUrl, '/api/commerce/catalog', {})).status).toBe(405);
      const wrongType = await postJson(baseUrl, '/api/commerce/checkout', null, {
        contentType: 'text/plain',
        rawBody: JSON.stringify({ questId: 'coat-care', accountId: ACCOUNT_A, confirm: true }),
      });
      expect(wrongType.status).toBe(415);
      const malformed = await postJson(baseUrl, '/api/commerce/checkout', null, { rawBody: '{' });
      expect(malformed.status).toBe(400);
      const oversized = await postJson(baseUrl, '/api/commerce/checkout', null, {
        rawBody: JSON.stringify({ questId: 'coat-care', accountId: ACCOUNT_A, confirm: true, padding: 'x'.repeat(9000) }),
      });
      expect(oversized.status).toBe(413);
    });
  });

  it('never logs tokens, secrets, account ids or card data', async () => {
    await withServer(async (baseUrl, logs) => {
      const response = await checkout(baseUrl);
      const receipt = response.body.receipt as { token: string };
      await postJson(baseUrl, '/api/commerce/verify', {
        token: receipt.token, questId: 'coat-care', accountId: ACCOUNT_A,
      });
      const serialized = JSON.stringify(logs);
      expect(serialized).not.toContain(receipt.token);
      expect(serialized).not.toContain(SECRET);
      expect(serialized).not.toContain(ACCOUNT_A);
      expect(serialized).not.toContain('4111111111111111');
    });
  });

  it('uses an explicit/persistent secret when provided and an ephemeral one otherwise', () => {
    expect(resolveCommerceSecret({}, SECRET)).toEqual({ secret: SECRET, ephemeral: false });
    expect(resolveCommerceSecret({ COMMERCE_SIGNING_SECRET: SECRET })).toEqual({ secret: SECRET, ephemeral: false });
    const first = resolveCommerceSecret({});
    const second = resolveCommerceSecret({});
    expect(first.ephemeral).toBe(true);
    expect(first.secret).toHaveLength(64);
    expect(first.secret).not.toBe(second.secret);

    const now = () => new Date('2026-12-31T10:00:00.000Z');
    const one = createDemoCheckout({ questId: 'coat-care', accountId: ACCOUNT_A, confirm: true }, { secret: SECRET, now });
    expect(one.ok).toBe(true);
    if (!one.ok) return;
    expect(verifyDemoEntitlement({
      token: one.data.receipt.token, questId: 'coat-care', accountId: ACCOUNT_A,
    }, { secret: SECRET }).ok).toBe(true);
    expect(verifyDemoEntitlement({
      token: one.data.receipt.token, questId: 'coat-care', accountId: ACCOUNT_A,
    }, { secret: 'different-secret-that-is-also-long-enough-123' }).ok).toBe(false);
  });
});
