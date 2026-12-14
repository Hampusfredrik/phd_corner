type PhdCornerEnv = import('../src/env.ts').Env;

declare namespace Cloudflare {
  interface Env extends PhdCornerEnv {
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
  interface GlobalProps {
    mainModule: typeof import('../src/index.tsx');
  }
}
