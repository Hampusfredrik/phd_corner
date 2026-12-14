/** Bindings and secrets available to the Worker. Secrets are set with `wrangler secret put` (production) or in `.dev.vars` (local). */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  GROUP_PASSWORD_HASH: string;
  ADMIN_PASSWORD_HASH: string;
  SESSION_SECRET: string;
  INVITE_TOKEN: string;
  FEED_TOKEN: string;
  CONTACT_EMAIL: string;
}

export type AppEnv = { Bindings: Env };
