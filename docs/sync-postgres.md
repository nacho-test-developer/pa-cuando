# Plan futuro: sincronización con PostgreSQL

**No está implementada.** Hoy la aplicación no ofrece sincronización offline ni multi-dispositivo. Solo existe el contrato `SyncAdapter` en `packages/domain/src/sync.ts`.

## Estado de los campos

| Tablas | `created_at` | `updated_at` | `deleted_at` |
| --- | --- | --- | --- |
| `users`, `groups`, `proposals`, `meetings`, `meeting_attendees`, `expenses`, `comments` | sí | sí | sí (borrado lógico) |
| `group_members` | `joined_at` | sí | sí |
| `proposal_voters` | sí | sí | no: el padrón es inmutable |
| `date_options` | sí | no: inmutables | no |
| `votes` | sí | no | no: se reemplazan como conjunto |
| `sessions` | sí | no | no: locales, no se sincronizan |

La unidad de sincronización de un voto es la respuesta completa (`proposal_voters` más sus filas en `votes`), versionada por `proposal_voters.updated_at`. Así, el borrado físico de votos anteriores no pierde información.

## Estrategia

1. **Outbox:** una tabla `change_log(operation_id, entity, entity_id, operation, version, payload, created_at, synced_at)`, escrita en la misma transacción que el cambio.
2. **Versiones:** columna `version` por registro, incrementada en el servidor. Los relojes de los clientes no deciden conflictos.
3. **Idempotencia:** el servidor registra cada `operation_id` aplicado y repite la respuesta ante reintentos.
4. **Cursor:** `pull` devuelve cambios posteriores a una secuencia monótona del servidor, incluidos los borrados lógicos.
5. **Conflictos, resueltos en el servidor:**
   - Voto: se acepta solo si la propuesta sigue abierta según la hora del servidor.
   - Cierre, ganadora y creación del encuentro: exclusivos del servidor.
   - Encuentro: se rechaza una versión base antigua y el cliente recarga.
   - Membresía y permisos: manda el servidor; el padrón congelado no cambia.

## Migración a PostgreSQL

- Implementar los contratos de `packages/domain/src/ports.ts`. Hoy son síncronos: habrá que volverlos asíncronos junto con los casos de uso.
- Usar `uuid`, `timestamptz` y `boolean`. Los UUID ya se generan en la aplicación.
- Proteger el cierre con `SELECT ... FOR UPDATE` sobre la propuesta.

## Antes de anunciar la función

Probar reintentos, operaciones duplicadas y fuera de orden, edición concurrente, voto offline enviado después del cierre y revocación de membresía.
