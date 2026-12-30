/**
 * Public paid-quest catalog. Shared by the local commerce service and the UI
 * for display only; the server always resolves the authoritative price from
 * this map and never trusts an amount sent by the client.
 */
export const COMMERCE_CURRENCY = 'RUB' as const;

export const QUEST_PRICES_RUB: Readonly<Record<string, number>> = {
  'litter-friendship': 199,
  'coat-care': 199,
  'outdoor-safety': 199,
};

export const PAID_QUEST_IDS = Object.keys(QUEST_PRICES_RUB);

export function priceForQuest(questId: string): number | null {
  return Object.prototype.hasOwnProperty.call(QUEST_PRICES_RUB, questId)
    ? QUEST_PRICES_RUB[questId]
    : null;
}

export function formatRub(amountRub: number): string {
  return `${new Intl.NumberFormat('ru-RU').format(amountRub)} ₽`;
}
