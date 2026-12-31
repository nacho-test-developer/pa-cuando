# Pa' cuándo

Demo mobile-first para que grupos de amigos propongan fechas, voten disponibilidad y conviertan la fecha ganadora en un encuentro editable.

## Requisitos

- Node.js 24 o superior (probado con 26.15.1) y npm 11. No hace falta instalar SQLite: se usa `node:sqlite`.

## Instalación y ejecución

```bash
npm install
npm run dev        # web en http://localhost:5173, API en http://127.0.0.1:3000
```

Modo producción local (la API sirve también la web compilada, en http://127.0.0.1:3000):

```bash
npm run build
npm start
```

## Comandos

| Comando              | Acción                                       |
| -------------------- | -------------------------------------------- |
| `npm run dev`        | API y web con recarga automática             |
| `npm run build`      | Compila la web en `apps/web/dist`            |
| `npm start`          | Arranca la API (y sirve la web compilada)    |
| `npm run lint`       | ESLint                                       |
| `npm run typecheck`  | `tsc` y `svelte-check`                       |
| `npm test`           | Vitest (integración sobre SQLite temporal)   |
| `npm run check`      | Lint, typecheck, pruebas y build             |
| `npm run seed`       | Crea los datos demo si faltan                |
| `npm run seed:reset` | **Borra todos los datos** y regenera la demo |

## Usuarios demo

Contraseña de todos: `123`. Solo para demostración local; **no es segura para producción**.

| Email             | Rol en "Los de siempre" |
| ----------------- | ----------------------- |
| jose@demo.local   | admin                   |
| kiri@demo.local   | miembro                 |
| tincho@demo.local | miembro                 |

La demo tiene un único grupo y la interfaz no permite cambiarlo. El modelo y la API admiten varios; si una cuenta perteneciera a más de uno, se muestra el primero por nombre.

Para probar el flujo con varios usuarios a la vez, usa ventanas privadas o perfiles distintos: las pestañas normales comparten la cookie de sesión.

## Webapp en el móvil

La compilación de producción (`npm run build`) incluye manifiesto, iconos, pantallas de arranque para iPhone y un service worker. Para abrirla desde otro dispositivo de la misma red:

```bash
HOST=0.0.0.0 npm start    # luego abre http://IP-DE-TU-MAC:3000
```

- **iPhone:** en Safari, Compartir → «Agregar a inicio». Funciona también por HTTP. Se abre a pantalla completa; iOS guarda esa configuración al instalar, así que si cambian las etiquetas `apple-*` hay que borrar el icono y volver a agregarlo.
- **Android:** por HTTP solo se puede crear un acceso directo. Para instalarla como app hace falta HTTPS.
- **Service worker:** requiere HTTPS o `localhost`. Guarda la interfaz, nunca las respuestas de `/api`: sin conexión se muestra un aviso con «Reintentar», no datos antiguos. En `npm run dev` no se registra.

Para publicarla con HTTPS, pon la API detrás de un proxy con certificado y define `COOKIE_SECURE=true`. Antes, cambia las contraseñas demo, quita los accesos rápidos del login y usa `SEED_DEMO=false` en una base nueva.

El diseño base de los iconos es `apps/web/public/icons/icon.svg`. Los PNG de `icons/`, `splash/` y `screenshots/` son archivos generados a partir de él y de la app: si cambia el diseño, hay que volver a exportarlos.

## Demo en GitHub Pages

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) publica una demo en `https://nacho-test-developer.github.io/pa-cuando/` con cada push a `main` (o a mano desde la pestaña Actions). En el repositorio hay que elegir una vez **Settings → Pages → Source: GitHub Actions**.

Pages solo sirve archivos estáticos, así que la demo **no usa la API ni SQLite**: las mismas reglas de `packages/domain` corren en el navegador y los datos se guardan en `localStorage`. Cada dispositivo tiene sus propios datos y no se comparten votos, gastos ni chat. Para probar varios usuarios, cierra sesión y entra con otro. Para usarla en grupo hace falta alojar la API.

Para compilarla en local:

```bash
VITE_DEMO=true BASE_PATH=/pa-cuando npm run build
```

Esto reemplaza `apps/web/dist`; vuelve a ejecutar `npm run build` antes de `npm start`.

## Interfaz

El inicio separa **Agenda** (próxima juntada, votos pendientes y cuentas por cerrar) de **Historial** (juntadas y votaciones terminadas). El botón flotante crea una propuesta.

## Pantallas del encuentro

Al abrir un encuentro, la barra inferior cambia entre:

- **Detalle:** fecha, lugar, asistentes y acceso a la votación. Se edita con el lápiz de la barra superior.
- **Gastos:** lista de compras y cuentas.
- **Chat:** comentarios del grupo. Puede escribir cualquier miembro, asista o no, incluso con las cuentas finalizadas. Enter envía y Mayús+Enter agrega una línea. Se actualiza cada 4 segundos (no usa tiempo real) y los mensajes no se pueden editar ni borrar.

## Eliminar un encuentro

Con la juntada finalizada, el creador de la propuesta o un admin ve **Eliminar encuentro** al final de la pestaña Detalle. Es un borrado lógico: el encuentro, sus gastos y sus comentarios dejan de verse para todos, pero siguen en la base. La propuesta y sus votos se conservan. No hay opción para restaurarlo.

## Gastos compartidos

Cada encuentro tiene una lista de compras. Los asistentes confirmados anotan detalle y valor (en pesos, formato `es-AR`), y cada uno puede borrar solo lo suyo. El creador de la propuesta o un admin pulsa **Finalizar juntada** y se muestra cuánto aportó cada uno, cuánto le corresponde y quién le paga a quién. Puede reabrir las cuentas para corregirlas.

- El total se divide en partes iguales entre los asistentes confirmados; los centavos sobrantes se reparten de a uno.
- Quien anotó gastos pero no asiste recupera todo lo aportado.
- La aplicación calcula las cuentas, pero no procesa pagos ni registra si ya se hicieron.

## Variables de entorno

Todas son opcionales. La API no carga archivos `.env`; defínelas en la terminal.

| Variable        | Valor por defecto                         | Descripción                                         |
| --------------- | ----------------------------------------- | --------------------------------------------------- |
| `PORT`          | `3000`                                    | Puerto de la API. El proxy de desarrollo asume 3000 |
| `HOST`          | `127.0.0.1`                               | Interfaz de escucha                                 |
| `DATABASE_PATH` | `data/pa-cuando.sqlite`                   | Archivo SQLite                                      |
| `SEED_DEMO`     | `true` (`false` si `NODE_ENV=production`) | Sembrar la demo al arrancar                         |
| `COOKIE_SECURE` | `false`                                   | Ponlo en `true` cuando se sirva por HTTPS           |

## Arquitectura

```text
apps/web          Framework7 + Svelte 5 (solo habla con /api)
apps/api          Fastify: sesiones, validación Zod y endpoints
packages/domain   Tipos, reglas puras, casos de uso, contratos de repositorio y SyncAdapter
packages/db       Adaptador SQLite, migraciones y datos demo
```

Más detalle: [API](docs/api.md) y [plan de sincronización con PostgreSQL](docs/sync-postgres.md).

## Decisiones

- `node:sqlite` evita compilar módulos nativos. Al ser síncrono, las transacciones (`BEGIN IMMEDIATE`) no se intercalan dentro del proceso; las restricciones únicas protegen además frente a varios procesos.
- Contraseñas con bcrypt (`bcryptjs`). Sesiones opacas de 7 días en cookie `HttpOnly` + `SameSite=Strict`; en la base solo se guarda su hash. Login limitado a 10 intentos por minuto e IP.
- Mientras la votación está abierta se ve quién respondió, pero no qué votó.
- El cierre ocurre por respuesta completa del padrón, al consultar, o por una tarea cada 30 segundos. `POST /close` no fuerza un cierre antes de tiempo.
- Quien deja un grupo sigue contando en el padrón de sus propuestas abiertas, pero ya no puede verlas ni votar.
- Los no miembros reciben 404 para no revelar qué recursos existen.
- Editar un encuentro nunca cambia los votos. La lista de asistentes admite miembros actuales y asistentes previos.

## Limitaciones

- No hay registro de usuarios, gestión de grupos ni recuperación de contraseña: se usan los datos demo.
- No hay sincronización, datos sin conexión, notificaciones ni PostgreSQL.
- No se pueden editar ni borrar propuestas.
- El límite de intentos vive en memoria. Detrás de un proxy (incluido el de Vite) todos los clientes comparten IP.
- La interfaz no tiene pruebas automatizadas en el repositorio.
- `npm audit` informa 2 avisos moderados en `glob`, dependencia de `@fastify/static`. Afectan a opciones de exclusión que la aplicación no usa; la corrección automática degradaría la versión mayor.

## Versiones instaladas

Framework7 y framework7-svelte 9.5.0 · framework7-icons 5.0.5 · Svelte 5.64.0 · Vite 8.4.6 · @sveltejs/vite-plugin-svelte 7.4.0 · TypeScript 6.0.3 (`typescript-eslint` aún no admite 7) · Fastify 5.12.10 · @fastify/cookie 11.1.6 · @fastify/rate-limit 11.3.1 · @fastify/static 11.0.0 · Zod 4.6.7 · bcryptjs 3.0.3 · Vitest 5.1.2 · ESLint 10.17.0 · tsx 4.23.18

## Levantar el proyecto en local desde un móvil

```sh
lsof -ti tcp:3000,5173 -sTCP:LISTEN | xargs kill
npm run build
HOST=0.0.0.0 npm start
```

Nota: primero obtener la ip del ordenador con `ipconfig getifaddr en0` y luego acceder desde el móvil con la ip:3000
