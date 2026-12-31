import { resolve } from 'node:path';
import { DEFAULT_DATABASE_PATH, openStore, seedDemo } from '@pa-cuando/db';
import { buildApp } from './app.ts';

const env = process.env;
const production = env.NODE_ENV === 'production';
const store = openStore(
  env.DATABASE_PATH ? resolve(env.INIT_CWD ?? '.', env.DATABASE_PATH) : DEFAULT_DATABASE_PATH,
);
if ((env.SEED_DEMO ?? String(!production)) === 'true') seedDemo(store);

const { app, services } = await buildApp({
  store,
  secureCookies: env.COOKIE_SECURE === 'true',
  logger: true,
});

function maintain(): void {
  try {
    services.closeExpired();
    store.sessions.deleteExpired(new Date().toISOString());
  } catch (error) {
    app.log.error(error);
  }
}
maintain();
const timer = setInterval(maintain, 30_000);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    clearInterval(timer);
    await app.close();
    store.close();
    process.exit(0);
  });
}

await app.listen({ port: Number(env.PORT ?? 3000), host: env.HOST ?? '127.0.0.1' });
