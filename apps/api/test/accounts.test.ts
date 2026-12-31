import { computeAccounts, parseAmount } from '@pa-cuando/domain';
import { describe, expect, it } from 'vitest';

const person = (name: string) => ({ userId: name, displayName: name });
const paid = (name: string, amountCents: number) => ({ ...person(name), amountCents });

describe('cuentas de la juntada', () => {
  it('interpreta importes en formato local', () => {
    expect(['1500', '1500,5', '1.500', '1.500,50', '1500.50'].map(parseAmount)).toEqual([
      150000, 150050, 150000, 150050, 150050,
    ]);
    expect(['', '0', '-5', '1,234', 'abc'].map(parseAmount)).toEqual([null, null, null, null, null]);
  });

  it('reparte los centavos sin perderlos y reintegra a quien no asistió', () => {
    const { balances, transfers } = computeAccounts(
      [person('a'), person('b'), person('c')],
      [paid('d', 100)],
    );
    expect(balances.map((b) => b.shareCents)).toEqual([34, 33, 33, 0]);
    expect(balances.reduce((sum, b) => sum + b.balanceCents, 0)).toBe(0);
    expect(transfers).toEqual([
      { fromUserId: 'a', toUserId: 'd', amountCents: 34 },
      { fromUserId: 'b', toUserId: 'd', amountCents: 33 },
      { fromUserId: 'c', toUserId: 'd', amountCents: 33 },
    ]);
  });
});
