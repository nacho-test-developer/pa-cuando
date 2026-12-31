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

/** true en la publicación estática, donde no hay API y los datos viven en el navegador. */
export const isDemo = import.meta.env.VITE_DEMO === 'true';

async function send(path: string, method: string, body: unknown) {
  if (isDemo) {
    const { createDemoApi } = await import('../demo/api.ts');
    return createDemoApi(localStorage)(path, method, body);
  }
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
  return {
    status: response.status,
    data: response.status === 204 ? null : await response.json().catch(() => null),
  };
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { status, data } = await send(path, method, body);
  if (status === 204) return undefined as T;
  if (status >= 400) {
    if (status === 401 && session.user) {
      session.user = null;
      session.expired = true;
    }
    const message = (data as { message?: string } | null)?.message;
    throw new ApiError(message ?? 'No se pudo conectar con el servidor', status);
  }
  return data as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Algo salió mal';
