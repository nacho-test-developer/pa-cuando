import type { Role } from './types.ts';

export const DEMO_PASSWORD = '123';

export const DEMO_USERS = [
  { email: 'jose@demo.local', displayName: 'Jose' },
  { email: 'kiri@demo.local', displayName: 'Kiri' },
  { email: 'tincho@demo.local', displayName: 'Tincho' },
];

export const DEMO_GROUPS: { name: string; members: [string, Role][] }[] = [
  {
    name: 'Los de siempre',
    members: [
      ['jose@demo.local', 'admin'],
      ['kiri@demo.local', 'member'],
      ['tincho@demo.local', 'member'],
    ],
  },
];
