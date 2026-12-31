import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import {
  createServices,
  DomainError,
  type ErrorCode,
  MAX_AMOUNT_CENTS,
  MAX_COMMENT_LENGTH,
  type Store,
  type User,
} from '@pa-cuando/domain';
import bcrypt from 'bcryptjs';
import Fastify, { type FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

const SESSION_COOKIE = 'pc_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const WEB_DIST = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const STATUS: Record<ErrorCode, number> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
};

const instant = z.iso.datetime({ offset: true });
const idParams = z.object({ id: z.uuid() });
const loginBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(72),
});
const proposalBody = z.object({
  title: z.string().trim().min(1).max(120),
  options: z.array(instant).min(2).max(20),
  votingDeadline: instant,
});
const voteBody = z.object({ optionIds: z.array(z.uuid()).max(20) });
const expenseParams = z.object({ id: z.uuid(), expenseId: z.uuid() });
const expenseBody = z.object({
  detail: z.string().trim().min(1).max(120),
  amountCents: z.int().positive().max(MAX_AMOUNT_CENTS),
});
const commentBody = z.object({ body: z.string().trim().min(1).max(MAX_COMMENT_LENGTH) });
const meetingBody = z
  .object({
    startsAt: instant.optional(),
    place: z.string().max(200).nullable().optional(),
    attendees: z
      .array(z.object({ userId: z.uuid(), status: z.enum(['confirmed', 'declined']) }))
      .max(200)
      .optional(),
  })
  .strict();

export interface AppOptions {
  store: Store;
  now?: () => Date;
  secureCookies?: boolean;
  loginLimit?: number;
  logger?: boolean;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, email, displayName }: User): User => ({ id, email, displayName });

export async function buildApp({
  store,
  now = () => new Date(),
  secureCookies = false,
  loginLimit = 10,
  logger = false,
}: AppOptions) {
  const app = Fastify({ logger });
  const services = createServices({ store, now });
  // Iguala el tiempo de respuesta cuando el email no existe.
  const dummyHash = bcrypt.hashSync(randomBytes(16).toString('hex'), 10);

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof DomainError) {
      return reply.code(STATUS[error.code]).send({ error: error.code, message: error.message });
    }
    if (error instanceof ZodError) {
      const fields = error.issues.map((issue) => issue.path.join('.') || 'cuerpo');
      return reply.code(400).send({
        error: 'invalid',
        message: `Datos no válidos: ${[...new Set(fields)].join(', ')}`,
      });
    }
    if (error.statusCode === 429) {
      return reply
        .code(429)
        .send({ error: 'rate_limited', message: 'Demasiados intentos. Espera un minuto.' });
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: 'invalid', message: error.message });
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'internal', message: 'Error interno' });
  });

  function currentUser(request: FastifyRequest): User {
    const token = request.cookies[SESSION_COOKIE];
    const userId = token && store.sessions.findUserId(hashToken(token), now().toISOString());
    const user = userId ? store.users.findById(userId) : null;
    if (!user) throw new DomainError('unauthorized', 'Inicia sesión para continuar');
    return publicUser(user);
  }

  const userId = (request: FastifyRequest) => currentUser(request).id;
  const paramId = (request: FastifyRequest) => idParams.parse(request.params).id;

  app.post(
    '/api/auth/login',
    { config: { rateLimit: { max: loginLimit, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { email, password } = loginBody.parse(request.body);
      const user = store.users.findByEmail(email);
      const valid = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
      if (!user || !valid) throw new DomainError('unauthorized', 'Email o contraseña incorrectos');

      const token = randomBytes(32).toString('base64url');
      const created = now();
      store.sessions.create(
        hashToken(token),
        user.id,
        new Date(created.getTime() + SESSION_SECONDS * 1000).toISOString(),
        created.toISOString(),
      );
      reply.setCookie(SESSION_COOKIE, token, {
        path: '/',
        httpOnly: true,
        sameSite: 'strict',
        secure: secureCookies,
        maxAge: SESSION_SECONDS,
      });
      return publicUser(user);
    },
  );

  app.get('/api/auth/me', async (request) => currentUser(request));

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) store.sessions.delete(hashToken(token));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  app.get('/api/groups', async (request) => services.listGroups(userId(request)));

  app.get('/api/groups/:id/members', async (request) => {
    const user = userId(request);
    return services.listMembers(paramId(request), user);
  });

  app.get('/api/groups/:id/proposals', async (request) => {
    const user = userId(request);
    return services.listProposals(paramId(request), user);
  });

  app.post('/api/groups/:id/proposals', async (request, reply) => {
    const user = userId(request);
    const body = proposalBody.parse(request.body);
    return reply.code(201).send(services.createProposal(paramId(request), user, body));
  });

  app.get('/api/proposals/:id', async (request) => {
    const user = userId(request);
    return services.getProposal(paramId(request), user);
  });

  app.put('/api/proposals/:id/vote', async (request) => {
    const user = userId(request);
    const { optionIds } = voteBody.parse(request.body);
    return services.vote(paramId(request), user, optionIds);
  });

  app.post('/api/proposals/:id/close', async (request) => {
    const user = userId(request);
    return services.closeProposal(paramId(request), user);
  });

  app.get('/api/groups/:id/meetings', async (request) => {
    const user = userId(request);
    return services.listMeetings(paramId(request), user);
  });

  app.get('/api/meetings/:id', async (request) => {
    const user = userId(request);
    services.closeExpired();
    return services.getMeeting(paramId(request), user);
  });

  app.patch('/api/meetings/:id', async (request) => {
    const user = userId(request);
    const patch = meetingBody.parse(request.body);
    return services.updateMeeting(paramId(request), user, patch);
  });

  app.delete('/api/meetings/:id', async (request, reply) => {
    const user = userId(request);
    services.deleteMeeting(paramId(request), user);
    return reply.code(204).send();
  });

  app.get('/api/meetings/:id/comments', async (request) => {
    const user = userId(request);
    return services.listComments(paramId(request), user);
  });

  app.post('/api/meetings/:id/comments', async (request, reply) => {
    const user = userId(request);
    const { body } = commentBody.parse(request.body);
    return reply.code(201).send(services.addComment(paramId(request), user, body));
  });

  app.post('/api/meetings/:id/expenses', async (request, reply) => {
    const user = userId(request);
    const body = expenseBody.parse(request.body);
    return reply.code(201).send(services.addExpense(paramId(request), user, body));
  });

  app.delete('/api/meetings/:id/expenses/:expenseId', async (request) => {
    const user = userId(request);
    const { id, expenseId } = expenseParams.parse(request.params);
    return services.deleteExpense(id, user, expenseId);
  });

  app.post('/api/meetings/:id/finalize', async (request) => {
    const user = userId(request);
    return services.closeAccounts(paramId(request), user);
  });

  app.post('/api/meetings/:id/reopen', async (request) => {
    const user = userId(request);
    return services.reopenAccounts(paramId(request), user);
  });

  if (existsSync(WEB_DIST)) await app.register(fastifyStatic, { root: WEB_DIST });

  return { app, services };
}
