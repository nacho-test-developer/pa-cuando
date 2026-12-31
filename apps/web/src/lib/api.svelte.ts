import type { User } from '@pa-cuando/domain';

export const session = $state<{ user: User | null; ready: boolean; expired: boolean }>({
  user: null,
  ready: false,
  expired: false,
});

export class ApiError extends Error {
  /** 0 cuando no se pudo llegar al servidor. */
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('No se pudo conectar con el servidor', 0);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && session.user) {
      session.user = null;
      session.expired = true;
    }
    throw new ApiError(data?.message ?? 'No se pudo conectar con el servidor', response.status);
  }
  return data as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Algo salió mal';
