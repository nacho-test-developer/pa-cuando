# API

Base `/api`, JSON, fechas ISO 8601 con zona (se guardan en UTC). Salvo el login, todo requiere la cookie de sesión. Los tipos de respuesta están en `packages/domain/src/types.ts`.

| Método y ruta | Cuerpo | Respuesta |
| --- | --- | --- |
| `POST /auth/login` | `{ email, password }` | `User` + cookie |
| `GET /auth/me` | — | `User` |
| `POST /auth/logout` | — | 204 |
| `GET /groups` | — | `Group[]` |
| `GET /groups/:id/members` | — | `Member[]` |
| `GET /groups/:id/proposals` | — | `ProposalSummary[]` |
| `POST /groups/:id/proposals` | `{ title, options: string[], votingDeadline }` | 201 `ProposalDetail` |
| `GET /proposals/:id` | — | `ProposalDetail` |
| `PUT /proposals/:id/vote` | `{ optionIds: string[] }` (vacío = no puedo) | `ProposalDetail` |
| `POST /proposals/:id/close` | — | `ProposalDetail` (creador o admin; 409 si aún no corresponde) |
| `GET /groups/:id/meetings` | — | `MeetingDetail[]` |
| `GET /meetings/:id` | — | `MeetingDetail` |
| `PATCH /meetings/:id` | `{ startsAt?, place?, attendees? }` (creador o admin) | `MeetingDetail` |
| `DELETE /meetings/:id` | — (creador o admin; 409 si no está finalizado) | 204 |
| `GET /meetings/:id/comments` | — (miembro del grupo) | `Comment[]` |
| `POST /meetings/:id/comments` | `{ body }` (1 a 1000 caracteres) | 201 `Comment[]` |
| `POST /meetings/:id/expenses` | `{ detail, amountCents }` (asistente confirmado) | 201 `MeetingDetail` |
| `DELETE /meetings/:id/expenses/:expenseId` | — (solo el autor) | `MeetingDetail` |
| `POST /meetings/:id/finalize` | — (creador o admin) | `MeetingDetail` |
| `POST /meetings/:id/reopen` | — (creador o admin) | `MeetingDetail` |

Los importes son enteros en centavos. Con la juntada finalizada, agregar o borrar gastos y cambiar asistentes devuelve 409.

Los errores tienen la forma `{ error, message }` con estado 400, 401, 403, 404, 409, 429 o 500. `attendees` reemplaza la lista completa.
