/** Contrato para una fase futura. No hay implementación: ver docs/sync-postgres.md. */
export interface ChangeRecord {
  operationId: string;
  entity: string;
  entityId: string;
  operation: 'upsert' | 'delete';
  version: number;
  payload: unknown;
  createdAt: string;
}

export interface SyncAdapter {
  push(changes: ChangeRecord[]): Promise<{ applied: string[]; conflicts: ChangeRecord[] }>;
  pull(cursor: string | null): Promise<{ changes: ChangeRecord[]; cursor: string }>;
}
