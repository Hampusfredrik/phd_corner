/**
 * Creates `.dev.vars` with secrets for local development, if it does not exist yet.
 * Local passwords: "group-dev-password" and "admin-dev-password". Never use these in production.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { hashPassword } from '../src/auth/password.ts';
import { randomToken } from '../src/lib/bytes.ts';

const FILE = '.dev.vars';
if (existsSync(FILE)) {
  console.log(`${FILE} already exists. Delete it first if you want new local secrets.`);
  process.exit(0);
}
const invite = randomToken(32);
const lines = [
  '# Local development secrets only. This file is ignored by git.',
  `GROUP_PASSWORD_HASH="${await hashPassword('group-dev-password')}"`,
  `ADMIN_PASSWORD_HASH="${await hashPassword('admin-dev-password')}"`,
  `SESSION_SECRET="${randomToken(32)}"`,
  `INVITE_TOKEN="${invite}"`,
  `FEED_TOKEN="${randomToken(32)}"`,
  'CONTACT_EMAIL="you@example.org"',
  '',
];
writeFileSync(FILE, lines.join('\n'));
console.log(`Created ${FILE}.`);
console.log('  Group password: group-dev-password');
console.log('  Admin password: admin-dev-password');
console.log(`  Invite link:    http://localhost:8787/join/${invite}`);
