import type { DateOption, NewProposal, Vote } from './types.ts';

export const MAX_VOTING_MS = 72 * 60 * 60 * 1000;
export const MAX_COMMENT_LENGTH = 1000;

export type ErrorCode = 'invalid' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict';

export class DomainError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

function parseInstant(value: string): number {
  const time = Date.parse(value);
  if (Number.isNaN(time)) throw new DomainError('invalid', `Fecha no válida: ${value}`);
  return time;
}

export function toUtc(value: string): string {
  return new Date(parseInstant(value)).toISOString();
}

export function validateProposal(input: NewProposal, now: Date): NewProposal {
  const title = input.title.trim();
  if (!title) throw new DomainError('invalid', 'El título es obligatorio');

  const deadline = parseInstant(input.votingDeadline);
  if (deadline <= now.getTime()) {
    throw new DomainError('invalid', 'El cierre de votación debe ser futuro');
  }
  if (deadline - now.getTime() > MAX_VOTING_MS) {
    throw new DomainError('invalid', 'El cierre de votación no puede superar las 72 horas');
  }

  if (input.options.length < 2) {
    throw new DomainError('invalid', 'Se necesitan al menos dos fechas candidatas');
  }
  const times = input.options.map(parseInstant);
  if (new Set(times).size !== times.length) {
    throw new DomainError('invalid', 'Hay fechas candidatas repetidas');
  }
  if (times.some((time) => time <= deadline)) {
    throw new DomainError('invalid', 'Cada fecha candidata debe ser posterior al cierre de votación');
  }

  return {
    title,
    votingDeadline: new Date(deadline).toISOString(),
    options: times.sort((a, b) => a - b).map((time) => new Date(time).toISOString()),
  };
}

export function shouldClose(
  votingDeadline: string,
  voters: { respondedAt: string | null }[],
  now: Date,
): boolean {
  if (now.getTime() >= Date.parse(votingDeadline)) return true;
  return voters.length > 0 && voters.every((voter) => voter.respondedAt !== null);
}

export function computeResult(options: DateOption[], votes: Vote[]) {
  const ranked = options
    .map((option) => ({
      option,
      count: votes.filter((vote) => vote.optionId === option.id).length,
    }))
    .sort((a, b) => b.count - a.count || a.option.startsAt.localeCompare(b.option.startsAt));

  const best = ranked[0];
  if (!best || best.count === 0) {
    return { status: 'sin_disponibilidad' as const, winner: null, tieDetected: false };
  }
  return {
    status: 'closed' as const,
    winner: best.option,
    tieDetected: ranked[1]?.count === best.count,
  };
}
