import type { Accounts, Balance, Expense, Transfer } from './types.ts';

export const MAX_AMOUNT_CENTS = 100_000_000_000;

/** Acepta "1500", "1500,50", "1.500,50" o "1500.50". Devuelve centavos, o null si no es válido. */
export function parseAmount(text: string): number | null {
  let value = text.trim().replace(/^\$\s*/, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(value)) value = value.replaceAll('.', '');
  if (!/^\d+([.,]\d{1,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value.replace(',', '.')) * 100);
  return cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/**
 * Divide el total en partes iguales entre los asistentes. Quien aportó sin asistir
 * recupera todo lo aportado. Los centavos sobrantes se reparten de a uno.
 */
export function computeAccounts(
  attendees: { userId: string; displayName: string }[],
  expenses: Pick<Expense, 'userId' | 'displayName' | 'amountCents'>[],
): Accounts {
  const totalCents = expenses.reduce((sum, expense) => sum + expense.amountCents, 0);
  const attending = new Set(attendees.map((person) => person.userId));
  const people = [
    ...new Map([...expenses, ...attendees].map((p) => [p.userId, p.displayName])),
  ].sort(([idA, a], [idB, b]) => a.localeCompare(b) || idA.localeCompare(idB));

  const base = attending.size ? Math.floor(totalCents / attending.size) : 0;
  let remainder = attending.size ? totalCents % attending.size : 0;

  const balances: Balance[] = people.map(([userId, displayName]) => {
    const contributedCents = expenses
      .filter((expense) => expense.userId === userId)
      .reduce((sum, expense) => sum + expense.amountCents, 0);
    let shareCents = 0;
    if (attending.has(userId)) {
      shareCents = base + (remainder > 0 ? 1 : 0);
      remainder--;
    }
    return {
      userId,
      displayName,
      contributedCents,
      shareCents,
      balanceCents: contributedCents - shareCents,
    };
  });

  return { totalCents, balances, transfers: attending.size ? settle(balances) : [] };
}

function settle(balances: Balance[]): Transfer[] {
  const pending = (sign: 1 | -1) =>
    balances
      .filter((b) => b.balanceCents * sign > 0)
      .map((b) => ({ userId: b.userId, cents: b.balanceCents * sign }))
      .sort((a, b) => b.cents - a.cents);
  const debtors = pending(-1);
  const creditors = pending(1);
  const transfers: Transfer[] = [];

  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const debtor = debtors[d]!;
    const creditor = creditors[c]!;
    const amountCents = Math.min(debtor.cents, creditor.cents);
    transfers.push({ fromUserId: debtor.userId, toUserId: creditor.userId, amountCents });
    debtor.cents -= amountCents;
    creditor.cents -= amountCents;
    if (!debtor.cents) d++;
    if (!creditor.cents) c++;
  }
  return transfers;
}
