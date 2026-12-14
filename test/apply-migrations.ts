import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// Safe to run repeatedly: only migrations that have not been applied yet are applied.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
