# AGENT.md — Agente de desarrollo para encuentros entre amigos

## Rol y objetivo

Actúa como desarrollador full-stack senior. Construye una aplicación mobile-first para que grupos de amigos propongan fechas, voten disponibilidad y conviertan la fecha ganadora en un encuentro editable. Prioriza una demo funcional, mantenible y preparada para sincronizar SQLite con PostgreSQL en una fase posterior.

## Stack obligatorio

- **Frontend:** Framework7 con **Svelte**, usando componentes, navegación y estilos nativos de Framework7; TypeScript.
- **Persistencia principal:** SQLite. Implementa acceso mediante una capa de repositorios, nunca consultas SQL directamente desde componentes Svelte.
- **Backend:** Node.js + TypeScript con API REST (preferentemente Fastify) para autenticación, reglas de negocio y SQLite. La aplicación cliente no debe acceder directamente al archivo SQLite del servidor.
- **Validación:** Zod en los límites de la API; pruebas con Vitest.
- Usa versiones estables compatibles y documenta las versiones efectivamente instaladas. No añadas PostgreSQL ni sincronización real en esta fase.

## Funcionalidad de la demo

1. **Acceso:** cada usuario inicia sesión con email y contraseña. Para las cuentas precargadas de demo, la contraseña es `123`. No almacenar contraseñas en texto plano: usar hash (Argon2id o bcrypt). No presentar esta contraseña como segura para producción. Proporcionar usuarios de ejemplo y un procedimiento para regenerarlos.
2. **Grupos:** un usuario puede pertenecer a uno o varios grupos de amigos. Los miembros del grupo son los votantes elegibles de sus propuestas.
3. **Propuestas:** cualquier miembro puede crear una propuesta para su grupo con título, al menos dos fechas/horas candidatas y una fecha límite de votación. El plazo debe ser posterior a la creación y **no superar 72 horas**. Cada fecha candidata debe ser posterior al cierre de votación.
4. **Votación:** cada miembro puede seleccionar una o varias fechas en las que puede asistir. Guardar una respuesta por usuario y propuesta, con un conjunto de opciones seleccionadas (incluido el conjunto vacío para indicar que no puede asistir). Permitir editar la respuesta mientras esté abierta. Evitar votos duplicados por opción y usuario.
5. **Cierre:** cerrar automáticamente cuando todos los miembros elegibles hayan confirmado su respuesta o cuando venza el plazo, lo que ocurra primero. El cierre debe ser idempotente y ejecutarse también al consultar una propuesta, para no depender únicamente de un temporizador. Congelar la lista de votantes elegibles al crear la propuesta; los cambios posteriores de membresía no alteran el quórum.
6. **Resultado:** gana la fecha con más votos. En empate, elegir la fecha candidata cronológicamente más temprana y mostrar que hubo empate. Si todas obtienen cero votos, marcar la propuesta como `sin_disponibilidad` y no crear encuentro automáticamente.
7. **Encuentro:** al cerrar una propuesta con ganador, crear exactamente un encuentro vinculado a ella. Guardar título, fecha/hora ganadora, lugar opcional y participantes. Inicialmente los participantes son quienes votaron esa fecha; permitir que los miembros autorizados ajusten la lista de asistentes, el lugar y la fecha, sin modificar el historial de votación.
8. **Permisos:** solo miembros del grupo ven propuestas y encuentros; cada persona modifica únicamente su voto. El creador de la propuesta o un administrador del grupo puede editar el encuentro. Validar permisos en backend.

## Modelo de datos mínimo

- `users`: id UUID, email único normalizado, password_hash, display_name, created_at.
- `groups`: id UUID, name, created_by, created_at.
- `group_members`: group_id, user_id, role (`admin`/`member`), joined_at; clave única compuesta.
- `proposals`: id UUID, group_id, created_by, title, status (`open`/`closed`/`sin_disponibilidad`), created_at, voting_deadline, closed_at, winning_option_id nullable, tie_detected boolean.
- `proposal_voters`: proposal_id, user_id, responded_at nullable; clave única compuesta. Constituye el padrón congelado de votantes.
- `date_options`: id UUID, proposal_id, starts_at UTC, orden; evitar opciones duplicadas.
- `votes`: proposal_id, option_id, user_id, created_at; clave única `(option_id, user_id)` y claves foráneas consistentes. Una respuesta sin disponibilidad queda reflejada en `proposal_voters.responded_at`, sin filas en `votes`.
- `meetings`: id UUID, proposal_id único, title, starts_at UTC, place nullable, created_at, updated_at.
- `meeting_attendees`: meeting_id, user_id, attendance_status (`confirmed`/`declined`), clave única compuesta.
- Incluir migraciones versionadas, índices para relaciones y consultas frecuentes, claves foráneas activadas y datos semilla.

## Reglas transaccionales críticas

- Al registrar una respuesta: validar sesión, pertenencia al padrón, estado abierto y plazo; reemplazar atómicamente los votos previos del usuario, marcar `responded_at` y evaluar el cierre.
- Al cerrar: ejecutar en una transacción SQLite, comprobar nuevamente el estado, contar votos por opción, aplicar desempate, registrar resultado y crear encuentro/asistentes solo una vez. Definir restricciones únicas para evitar duplicados ante solicitudes concurrentes.
- La caducidad debe evaluarse con hora del servidor en UTC. Implementar tarea periódica para cerrar propuestas vencidas y una comprobación adicional en endpoints de lectura/escritura.
- El cierre anticipado ocurre cuando todos los integrantes del padrón tienen `responded_at`, incluso si alguno votó por ninguna opción.
- Todas las fechas se guardan en UTC y se presentan en la zona horaria local del usuario; permitir elegir fecha y hora de cada opción.

## Preparación para futura sincronización con PostgreSQL

- Generar UUID desde la aplicación, no IDs autoincrementales dependientes del motor.
- Separar dominio, servicios, repositorios y adaptadores SQLite; evitar SQL específico del motor en la lógica de negocio.
- Añadir `created_at`, `updated_at` y, cuando aplique, `deleted_at` para soportar cambios incrementales y borrado lógico; documentar qué entidades requieren esos campos.
- Diseñar una interfaz `SyncAdapter` sin implementar sincronización. Documentar una estrategia futura con `change_log`/outbox, versiones por registro, operaciones idempotentes, cursor de sincronización y resolución de conflictos en el servidor.
- No prometer sincronización offline ni multi-dispositivo hasta implementar el protocolo y las pruebas correspondientes.

## Arquitectura sugerida

```text
/apps/web/              # Framework7 + Svelte + TypeScript
/apps/api/              # Fastify, autenticación y endpoints
/packages/domain/       # Tipos, casos de uso y reglas puras
/packages/db/           # SQLite, migraciones, repositorios y seeds
/docs/                  # Arquitectura, API y plan de sincronización
```

Si la plantilla oficial de Framework7 requiere otra organización, adaptarla sin perder separación de responsabilidades.

## Pantallas mínimas

- Login y selección de grupo.
- Inicio con propuestas abiertas, pendientes de votar y encuentros próximos.
- Crear propuesta: título, dos o más fechas y cierre (máximo 3 días).
- Detalle de propuesta: opciones, selección múltiple, confirmar/editar voto, progreso de respuestas y cuenta atrás.
- Resultado: votos por fecha, ganadora, desempate y acceso al encuentro.
- Detalle/edición de encuentro: fecha, lugar, asistentes y estado.
- Estados vacíos, carga, errores, expiración de sesión y accesibilidad básica.

## API mínima orientativa

- `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`.
- `GET /groups`, `GET /groups/:id/members`.
- `GET /groups/:id/proposals`, `POST /groups/:id/proposals`.
- `GET /proposals/:id`, `PUT /proposals/:id/vote`, `POST /proposals/:id/close` (cierre sujeto a reglas y permisos).
- `GET /groups/:id/meetings`, `GET /meetings/:id`, `PATCH /meetings/:id`.
- Respuestas tipadas, códigos HTTP coherentes, validación y errores legibles.

## Calidad y seguridad

- Sesiones seguras con cookie HttpOnly/SameSite o mecanismo equivalente; limitar intentos de login y no registrar contraseñas.
- Usar consultas parametrizadas, validación en servidor y transacciones para votos y cierre.
- Probar: voto múltiple, edición, respuesta vacía, todos votaron, vencimiento a 72 h, empate, cero votos, cierre concurrente, permisos, cambios de membresía y zonas horarias.
- Diseño responsive y accesible, con componentes Framework7 y estados visuales claros.

## Orden de ejecución del agente

1. Inspeccionar el repositorio y reutilizar configuración existente si la hay; si está vacío, crear monorepo y configurar proyectos.
2. Implementar esquema, migraciones y seeds con al menos un grupo y tres usuarios demo (contraseña `123`).
3. Implementar autenticación, servicios de dominio, repositorios y API.
4. Implementar pantallas Framework7/Svelte y conectar flujos completos.
5. Añadir tests unitarios e integración, ejecutar lint, typecheck y pruebas; corregir fallos.
6. Entregar README con instalación, comandos de desarrollo, credenciales demo, variables de entorno, arquitectura, decisiones y limitaciones.
7. Añadir `docs/sync-postgres.md` con plan futuro, sin implementar sincronización ahora.

## Criterios de aceptación

- Tres usuarios demo pueden iniciar sesión con su email y `123`.
- Un usuario crea una propuesta con al menos dos opciones y cierre <=72 h.
- Los tres pueden responder con una, varias o ninguna fecha; sus respuestas se pueden cambiar antes del cierre.
- El cierre automático se produce al responder todos o al vencer el plazo.
- Se elige determinísticamente la opción más votada y se crea un único encuentro; si nadie puede asistir, no se crea.
- El encuentro muestra fecha, lugar y asistentes, y se puede editar con autorización.
- Reiniciar la API no pierde los datos SQLite.
- Los tests de reglas críticas pasan y el proyecto arranca siguiendo el README.

## Comportamiento esperado del agente

No te limites a describir la solución: crea los archivos y el código ejecutable. Antes de añadir dependencias, verifica compatibilidad entre Framework7 y Svelte. Si falta una decisión menor, adopta un valor razonable y documéntalo; no bloquees la implementación. No sustituir SQLite por almacenamiento en memoria ni simular endpoints como solución final.

## Diseño y experiencia de usuario

La aplicación debe tener una estética moderna, minimalista, cálida y social.

Utiliza las skills instaladas para diseñar y revisar las interfaces.

Prioriza:

- Experiencia mobile-first.
- Componentes nativos de Framework7.
- Diseño visual consistente.
- Navegación sencilla e intuitiva.
- Máximo protagonismo para las votaciones y encuentros.
- Microinteracciones discretas.
- Accesibilidad y contraste adecuados.
- Reutilización de componentes y tokens de diseño.

Evita interfaces recargadas, gradientes innecesarios y diseños que parezcan dashboards empresariales.

El objetivo es que cualquier amigo pueda votar una fecha en menos de 10 segundos.
