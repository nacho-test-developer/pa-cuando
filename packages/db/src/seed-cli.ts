import { resolve } from 'node:path';
import { seedDemo } from './seed.ts';
import { DEFAULT_DATABASE_PATH, openStore } from './store.ts';

const path = process.env.DATABASE_PATH
  ? resolve(process.env.INIT_CWD ?? '.', process.env.DATABASE_PATH)
  : DEFAULT_DATABASE_PATH;
const store = openStore(path);

if (process.argv.includes('--reset')) store.reset();
console.log(seedDemo(store) ? `Datos demo creados en ${path}` : 'Los datos demo ya existían');
store.close();
