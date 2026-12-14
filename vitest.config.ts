import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { hashPassword } from './src/auth/password.ts';

// Test-only secrets. Fewer PBKDF2 iterations keep the tests fast; the stored format carries the count.
// Must match the passwords in test/helpers.ts.

export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url)));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            GROUP_PASSWORD_HASH: await hashPassword('test-group-password', 1000),
            ADMIN_PASSWORD_HASH: await hashPassword('test-admin-password', 1000),
            SESSION_SECRET: 'test-session-secret-0123456789abcdefghijklmnop',
            INVITE_TOKEN: 'test-invite-token-0123456789abcdefghijklmnopqr',
            FEED_TOKEN: 'test-feed-token-0123456789abcdefghijklmnopqrstu',
            CONTACT_EMAIL: 'test@example.org',
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/apply-migrations.ts'],
    },
  };
});
