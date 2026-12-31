// Sustituye a la API en la publicación estática (GitHub Pages).
import {
  createServices,
  DEMO_PASSWORD,
  DomainError,
  type ErrorCode,
  type MeetingPatch,
  type NewExpense,
  type NewProposal,
  type User,
  type UserRecord,
} from '@pa-cuando/domain';
import { createMemoryStore, seedState, type DemoState } from './store.ts';

const DATA_KEY = 'pa-cuando:demo-data';
const SESSION_KEY = 'pa-cuando:demo-session';
const STATUS: Record<ErrorCode, number> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
};

type DemoStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const publicUser = ({ id, email, displayName }: UserRecord): User => ({ id, email, displayName });

export function createDemoApi(storage: DemoStorage, now: () => Date = () => new Date()) {
  return (path: string, method: string, body?: unknown): { status: number; data: unknown } => {
    // Se lee en cada petición para compartir datos entre pestañas.
    const saved = storage.getItem(DATA_KEY);
    const memory = createMemoryStore(saved ? (JSON.parse(saved) as DemoState) : seedState());
    const { store } = memory;
    const services = createServices({ store, now });

    function currentUser(): UserRecord {
      const id = storage.getItem(SESSION_KEY);
      const user = id ? store.users.findById(id) : null;
      if (!user) throw new DomainError('unauthorized', 'Inicia sesión para continuar');
      return user;
    }

    function route(): { status?: number; data?: unknown } {
      if (path === '/auth/login') {
        const { email, password } = body as { email: string; password: string };
        const user = store.users.findByEmail(email.trim().toLowerCase());
        if (!user || password !== DEMO_PASSWORD) {
          throw new DomainError('unauthorized', 'Email o contraseña incorrectos');
        }
        storage.setItem(SESSION_KEY, user.id);
        return { data: publicUser(user) };
      }
      if (path === '/auth/logout') {
        storage.removeItem(SESSION_KEY);
        return { status: 204 };
      }

      const user = currentUser();
      if (path === '/auth/me') return { data: publicUser(user) };
      if (path === '/groups') return { data: services.listGroups(user.id) };

      const [, resource, id = '', action, child = ''] = path.split('/');
      const call = `${method} ${resource}${action ? `/${action}` : ''}`;
      switch (call) {
        case 'GET groups/members':
          return { data: services.listMembers(id, user.id) };
        case 'GET groups/proposals':
          return { data: services.listProposals(id, user.id) };
        case 'POST groups/proposals':
          return { status: 201, data: services.createProposal(id, user.id, body as NewProposal) };
        case 'GET groups/meetings':
          return { data: services.listMeetings(id, user.id) };
        case 'GET proposals':
          return { data: services.getProposal(id, user.id) };
        case 'PUT proposals/vote':
          return {
            data: services.vote(id, user.id, (body as { optionIds: string[] }).optionIds),
          };
        case 'GET meetings':
          services.closeExpired();
          return { data: services.getMeeting(id, user.id) };
        case 'PATCH meetings':
          return { data: services.updateMeeting(id, user.id, body as MeetingPatch) };
        case 'DELETE meetings':
          services.deleteMeeting(id, user.id);
          return { status: 204 };
        case 'GET meetings/comments':
          return { data: services.listComments(id, user.id) };
        case 'POST meetings/comments':
          return {
            status: 201,
            data: services.addComment(id, user.id, (body as { body: string }).body),
          };
        case 'POST meetings/expenses':
          return { status: 201, data: services.addExpense(id, user.id, body as NewExpense) };
        case 'DELETE meetings/expenses':
          return { data: services.deleteExpense(id, user.id, child) };
        case 'POST meetings/finalize':
          return { data: services.closeAccounts(id, user.id) };
        case 'POST meetings/reopen':
          return { data: services.reopenAccounts(id, user.id) };
        default:
          throw new DomainError('not_found', 'Recurso no encontrado');
      }
    }

    try {
      const { status = 200, data = null } = route();
      return { status, data };
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      return { status: STATUS[error.code], data: { message: error.message } };
    } finally {
      // También tras un error: un plazo vencido puede haber cerrado una propuesta.
      storage.setItem(DATA_KEY, JSON.stringify(memory.snapshot()));
    }
  };
}
