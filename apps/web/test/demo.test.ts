import type { MeetingDetail, ProposalDetail } from '@pa-cuando/domain';
import { expect, it } from 'vitest';
import { createDemoApi } from '../src/demo/api.ts';

it('la demo estática recorre el flujo completo y conserva los datos', () => {
  const items = new Map<string, string>();
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  let clock = Date.parse('2030-05-01T12:00:00.000Z');
  const iso = (hours: number) => new Date(clock + hours * 3_600_000).toISOString();
  const request = (path: string, method = 'GET', body?: unknown) =>
    createDemoApi(storage, () => new Date(clock))(path, method, body);
  const login = (name: string) =>
    request('/auth/login', 'POST', { email: `${name}@demo.local`, password: '123' });

  expect(request('/groups').status).toBe(401);
  login('jose');
  const [group] = request('/groups').data as { id: string }[];
  const proposals = `/groups/${group!.id}/proposals`;
  const create = () =>
    request(proposals, 'POST', {
      title: 'Asado',
      options: [iso(96), iso(120)],
      votingDeadline: iso(24),
    }).data as ProposalDetail;

  let proposal = create();
  for (const name of ['jose', 'kiri', 'tincho']) {
    login(name);
    proposal = request(`/proposals/${proposal.id}/vote`, 'PUT', {
      optionIds: [proposal.options[0]!.id],
    }).data as ProposalDetail;
  }
  expect(proposal.status).toBe('closed');

  login('jose');
  const url = `/meetings/${proposal.meetingId}`;
  request(`${url}/expenses`, 'POST', { detail: 'Carne', amountCents: 9000 });
  request(`${url}/comments`, 'POST', { body: 'Hola' });
  const closed = request(`${url}/finalize`, 'POST').data as MeetingDetail;
  expect(closed.accounts.transfers).toHaveLength(2);
  expect(request(`${url}/comments`).data).toMatchObject([{ displayName: 'Jose', body: 'Hola' }]);
  expect(request(url, 'DELETE').status).toBe(204);
  expect(request(url).status).toBe(404);

  // El cierre por vencimiento se conserva aunque el voto tardío falle.
  const late = create();
  clock += 25 * 3_600_000;
  const vote = request(`/proposals/${late.id}/vote`, 'PUT', { optionIds: [] });
  expect(vote.status).toBe(409);
  expect(request(`/proposals/${late.id}`).data).toMatchObject({ status: 'sin_disponibilidad' });
});
