import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore, seedDemo, type SqliteStore } from '@pa-cuando/db';
import type { MeetingDetail, ProposalDetail } from '@pa-cuando/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';

const HOUR = 3_600_000;
const START = Date.parse('2030-05-01T12:00:00.000Z');

let directory: string;
let path: string;
let store: SqliteStore;
let app: Awaited<ReturnType<typeof buildApp>>['app'];
let clock: number;

const iso = (hours: number) => new Date(START + hours * HOUR).toISOString();

async function start() {
  store = openStore(path);
  seedDemo(store);
  ({ app } = await buildApp({ store, now: () => new Date(clock), loginLimit: 100 }));
}

async function stop() {
  await app.close();
  store.close();
}

beforeEach(async () => {
  clock = START;
  directory = mkdtempSync(join(tmpdir(), 'pa-cuando-'));
  path = join(directory, 'test.sqlite');
  await start();
});

afterEach(async () => {
  await stop();
  rmSync(directory, { recursive: true, force: true });
});

async function login(name: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: `${name}@demo.local`, password: '123' },
  });
  expect(response.statusCode).toBe(200);
  const headers = { cookie: `pc_session=${response.cookies[0]!.value}` };
  return {
    userId: response.json().id as string,
    get: (url: string) => app.inject({ url, headers }),
    post: (url: string, payload?: object) =>
      app.inject({ method: 'POST', url, headers, payload }),
    put: (url: string, payload: object) => app.inject({ method: 'PUT', url, headers, payload }),
    delete: (url: string) => app.inject({ method: 'DELETE', url, headers }),
    patch: (url: string, payload: object) =>
      app.inject({ method: 'PATCH', url, headers, payload }),
  };
}

type Client = Awaited<ReturnType<typeof login>>;

/** Usuario ajeno al grupo, para probar permisos y cambios de membresía. */
function createOutsider() {
  const { passwordHash } = store.users.findByEmail('jose@demo.local')!;
  store.users.create(
    { id: crypto.randomUUID(), email: 'otro@demo.local', displayName: 'Otro', passwordHash },
    iso(0),
  );
}

async function setup() {
  createOutsider();
  const [jose, kiri, tincho, outsider] = await Promise.all(
    ['jose', 'kiri', 'tincho', 'otro'].map(login),
  );
  const groups = (await jose!.get('/api/groups')).json() as { id: string; name: string }[];
  const groupId = groups.find((group) => group.name === 'Los de siempre')!.id;
  return { jose: jose!, kiri: kiri!, tincho: tincho!, outsider: outsider!, groupId };
}

async function propose(client: Client, groupId: string, overrides: object = {}) {
  return client.post(`/api/groups/${groupId}/proposals`, {
    title: 'Asado',
    options: [iso(96), iso(120)],
    votingDeadline: iso(24),
    ...overrides,
  });
}

const vote = (client: Client, proposal: ProposalDetail, indexes: number[]) =>
  client.put(`/api/proposals/${proposal.id}/vote`, {
    optionIds: indexes.map((index) => proposal.options[index]!.id),
  });

const read = async (client: Client, id: string) =>
  (await client.get(`/api/proposals/${id}`)).json() as ProposalDetail;

describe('autenticación', () => {
  it('rechaza contraseñas incorrectas, peticiones sin sesión y sesiones cerradas', async () => {
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'jose@demo.local', password: 'x' },
    });
    expect(wrong.statusCode).toBe(401);
    expect((await app.inject('/api/groups')).statusCode).toBe(401);

    const jose = await login(' JOSE');
    await jose.post('/api/auth/logout');
    expect((await jose.get('/api/auth/me')).statusCode).toBe(401);
  });

  it('expira la sesión y limita los intentos de login', async () => {
    const jose = await login('jose');
    clock = START + 8 * 24 * HOUR;
    expect((await jose.get('/api/auth/me')).statusCode).toBe(401);

    const limited = await buildApp({ store, loginLimit: 2 });
    const attempt = () =>
      limited.app.inject({ method: 'POST', url: '/api/auth/login', payload: {} });
    await attempt();
    await attempt();
    expect((await attempt()).statusCode).toBe(429);
    await limited.app.close();
  });
});

describe('propuestas y votación', () => {
  it('valida el plazo de 72 horas y las fechas candidatas', async () => {
    const { jose, groupId } = await setup();
    const status = async (overrides: object) =>
      (await propose(jose, groupId, overrides)).statusCode;

    expect(await status({ votingDeadline: iso(72) })).toBe(201);
    // El límite de 72 h es del cierre, no de las fechas del encuentro.
    expect(await status({ options: [iso(96), iso(24 * 365)] })).toBe(201);
    expect(await status({ votingDeadline: iso(72.001) })).toBe(400);
    expect(await status({ votingDeadline: iso(0) })).toBe(400);
    expect(await status({ options: [iso(96)] })).toBe(400);
    expect(await status({ options: [iso(96), iso(96)] })).toBe(400);
    expect(await status({ options: [iso(24), iso(96)] })).toBe(400);
  });

  it('permite voto múltiple y edición, sin revelar votos ajenos', async () => {
    const { jose, kiri, groupId } = await setup();
    const proposal = (await propose(jose, groupId)).json() as ProposalDetail;

    await vote(jose, proposal, [0, 1, 1]);
    expect((await read(jose, proposal.id)).myOptionIds).toHaveLength(2);
    await vote(jose, proposal, [1]);
    expect((await read(jose, proposal.id)).myOptionIds).toEqual([proposal.options[1]!.id]);

    const seenByKiri = await read(kiri, proposal.id);
    expect(seenByKiri).toMatchObject({ responded: 1, total: 3, myOptionIds: [] });
    expect(seenByKiri.options.every((option) => option.votes === null)).toBe(true);
  });

  it('cierra al responder todos, desempata por fecha y crea un único encuentro', async () => {
    const { jose, kiri, tincho, groupId } = await setup();
    const proposal = (await propose(jose, groupId)).json() as ProposalDetail;

    await vote(jose, proposal, [0]);
    await vote(kiri, proposal, [1]);
    const closed = (await vote(tincho, proposal, [])).json() as ProposalDetail;

    expect(closed).toMatchObject({
      status: 'closed',
      tieDetected: true,
      winningOptionId: proposal.options[0]!.id,
    });
    expect((await vote(jose, proposal, [1])).statusCode).toBe(409);

    await Promise.all([1, 2, 3].map(() => jose.post(`/api/proposals/${proposal.id}/close`)));
    const meetings = (await jose.get(`/api/groups/${groupId}/meetings`)).json() as MeetingDetail[];
    expect(meetings).toHaveLength(1);
    expect(meetings[0]!.attendees.map((attendee) => attendee.userId)).toEqual([jose.userId]);
  });

  it('cierra al vencer el plazo, aunque dos conexiones compitan', async () => {
    const { jose, groupId } = await setup();
    const proposal = (await propose(jose, groupId)).json() as ProposalDetail;
    await vote(jose, proposal, [1]);

    clock = START + 24 * HOUR;
    const other = openStore(path);
    const second = await buildApp({ store: other, now: () => new Date(clock) });
    second.services.closeExpired();
    const closed = await read(jose, proposal.id);
    await second.app.close();
    other.close();

    expect(closed).toMatchObject({ status: 'closed', winningOptionId: proposal.options[1]!.id });
    expect((await jose.get(`/api/groups/${groupId}/meetings`)).json()).toHaveLength(1);
  });

  it('rechaza un voto fuera de plazo y conserva el cierre', async () => {
    const { jose, groupId } = await setup();
    const proposal = (await propose(jose, groupId)).json() as ProposalDetail;
    clock = START + 25 * HOUR;

    expect((await vote(jose, proposal, [0])).statusCode).toBe(409);
    expect(store.proposals.findById(proposal.id)!.status).toBe('sin_disponibilidad');
    expect((await jose.get(`/api/groups/${groupId}/meetings`)).json()).toEqual([]);
  });

  it('congela el padrón aunque cambie la membresía', async () => {
    const { jose, kiri, tincho, outsider, groupId } = await setup();
    const proposal = (await propose(jose, groupId)).json() as ProposalDetail;
    store.groups.addMember(groupId, outsider.userId, 'member', iso(1));
    store.groups.removeMember(groupId, tincho.userId, iso(1));

    expect((await vote(outsider, proposal, [0])).statusCode).toBe(403);
    expect((await vote(tincho, proposal, [0])).statusCode).toBe(404);
    await vote(jose, proposal, [0]);
    await vote(kiri, proposal, [0]);
    expect(await read(jose, proposal.id)).toMatchObject({ status: 'open', total: 3 });
  });
});

describe('permisos y encuentros', () => {
  async function meetingFromKiri() {
    const context = await setup();
    const { jose, kiri, tincho, groupId } = context;
    const proposal = (await propose(kiri, groupId)).json() as ProposalDetail;
    for (const client of [jose, kiri, tincho]) await vote(client, proposal, [0]);
    const { meetingId } = await read(jose, proposal.id);
    return { ...context, proposal, url: `/api/meetings/${meetingId}` };
  }

  it('oculta los recursos a quienes no son miembros', async () => {
    const { outsider, groupId, proposal, url } = await meetingFromKiri();
    for (const target of [
      `/api/groups/${groupId}/proposals`,
      `/api/proposals/${proposal.id}`,
      url,
    ]) {
      expect((await outsider.get(target)).statusCode).toBe(404);
    }
  });

  it('solo permite editar al creador o a un admin y no altera los votos', async () => {
    const { jose, kiri, tincho, proposal, url } = await meetingFromKiri();

    expect((await tincho.patch(url, { place: 'Casa' })).statusCode).toBe(403);
    expect((await kiri.patch(url, { place: 'Casa' })).statusCode).toBe(200);
    const edited = await jose.patch(url, {
      startsAt: '2030-05-10T18:00:00-03:00',
      attendees: [{ userId: tincho.userId, status: 'declined' }],
    });

    expect(edited.json()).toMatchObject({
      place: 'Casa',
      startsAt: '2030-05-10T21:00:00.000Z',
      attendees: [{ userId: tincho.userId, status: 'declined' }],
    });
    expect((await read(jose, proposal.id)).options[0]!.votes).toBe(3);
  });

  it('suma los gastos, calcula los saldos y bloquea cambios al finalizar', async () => {
    const { jose, kiri, tincho, url } = await meetingFromKiri();
    const spend = (client: Client, amountCents: number) =>
      client.post(`${url}/expenses`, { detail: 'Carne', amountCents });

    expect((await spend(jose, 0)).statusCode).toBe(400);
    const first = (await spend(jose, 9000)).json() as MeetingDetail;
    await spend(kiri, 3000);
    const expenseUrl = `${url}/expenses/${first.expenses[0]!.id}`;
    expect((await kiri.delete(expenseUrl)).statusCode).toBe(403);
    expect((await tincho.post(`${url}/finalize`)).statusCode).toBe(403);

    const closed = (await kiri.post(`${url}/finalize`)).json() as MeetingDetail;
    expect(closed.accounts.totalCents).toBe(12000);
    expect(closed.accounts.balances.map((b) => b.balanceCents)).toEqual([5000, -1000, -4000]);
    expect(closed.accounts.transfers).toEqual([
      { fromUserId: tincho.userId, toUserId: jose.userId, amountCents: 4000 },
      { fromUserId: kiri.userId, toUserId: jose.userId, amountCents: 1000 },
    ]);
    expect((await spend(tincho, 100)).statusCode).toBe(409);
    expect((await jose.delete(expenseUrl)).statusCode).toBe(409);
    expect((await jose.patch(url, { attendees: [] })).statusCode).toBe(409);

    await jose.post(`${url}/reopen`);
    const removed = (await jose.delete(expenseUrl)).json() as MeetingDetail;
    expect(removed.accounts.totalCents).toBe(3000);
    await jose.patch(url, { attendees: [{ userId: jose.userId, status: 'confirmed' }] });
    expect((await spend(tincho, 100)).statusCode).toBe(403);
  });

  it('comparte el chat solo entre miembros, también tras finalizar', async () => {
    const { jose, tincho, outsider, url } = await meetingFromKiri();
    const say = (client: Client, body: string) => client.post(`${url}/comments`, { body });

    expect((await say(jose, '   ')).statusCode).toBe(400);
    await say(jose, '¿Quién lleva hielo?');
    await jose.post(`${url}/finalize`);
    expect((await say(tincho, 'Yo')).statusCode).toBe(201);
    expect((await jose.get(`${url}/comments`)).json()).toMatchObject([
      { displayName: 'Jose', body: '¿Quién lleva hielo?' },
      { displayName: 'Tincho', body: 'Yo' },
    ]);
    expect((await outsider.get(`${url}/comments`)).statusCode).toBe(404);
    expect((await say(outsider, 'Hola')).statusCode).toBe(404);
  });

  it('elimina solo juntadas finalizadas y con permiso, conservando los votos', async () => {
    const { jose, tincho, groupId, proposal, url } = await meetingFromKiri();

    expect((await jose.delete(url)).statusCode).toBe(409);
    await jose.post(`${url}/finalize`);
    expect((await tincho.delete(url)).statusCode).toBe(403);
    expect((await jose.delete(url)).statusCode).toBe(204);

    expect((await jose.get(url)).statusCode).toBe(404);
    expect((await jose.get(`${url}/comments`)).statusCode).toBe(404);
    expect((await jose.get(`/api/groups/${groupId}/meetings`)).json()).toEqual([]);
    const after = await read(jose, proposal.id);
    expect(after).toMatchObject({ status: 'closed', meetingId: null });
    expect(after.options[0]!.votes).toBe(3);
  });

  it('conserva datos y sesiones al reiniciar la API', async () => {
    const { jose, url } = await meetingFromKiri();
    await stop();
    await start();
    expect((await jose.get(url)).json()).toMatchObject({ title: 'Asado' });
  });
});
