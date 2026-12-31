import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Role, Store } from '@pa-cuando/domain';

export const DEMO_PASSWORD = '123';

const DEMO_USERS = [
  { email: 'jose@demo.local', displayName: 'Jose' },
  { email: 'kiri@demo.local', displayName: 'Kiri' },
  { email: 'tincho@demo.local', displayName: 'Tincho' },
];

const DEMO_GROUPS: { name: string; members: [string, Role][] }[] = [
  {
    name: 'Los de siempre',
    members: [
      ['jose@demo.local', 'admin'],
      ['kiri@demo.local', 'member'],
      ['tincho@demo.local', 'member'],
    ],
  },
];

/** Crea los datos demo si la base no los tiene. Devuelve false si ya existían. */
export function seedDemo(store: Store): boolean {
  return store.transaction(() => {
    if (store.users.findByEmail(DEMO_USERS[0]!.email)) return false;
    const now = new Date().toISOString();
    const passwordHash = bcrypt.hashSync(DEMO_PASSWORD, 10);
    const ids = new Map<string, string>();
    for (const user of DEMO_USERS) {
      const id = randomUUID();
      store.users.create({ id, passwordHash, ...user }, now);
      ids.set(user.email, id);
    }
    for (const group of DEMO_GROUPS) {
      const id = randomUUID();
      store.groups.create(id, group.name, ids.get(group.members[0]![0])!, now);
      for (const [email, role] of group.members) {
        store.groups.addMember(id, ids.get(email)!, role, now);
      }
    }
    return true;
  });
}
