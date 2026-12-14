import { Layout } from './layout.tsx';
import { t } from '../strings.ts';

const css = `
main{max-width:720px;margin:0 auto;padding:48px 24px;display:flex;flex-direction:column;gap:16px}
h1{margin:0;font-variation-settings:'wght' 750;font-size:34px;letter-spacing:-0.025em}
p{margin:0;color:var(--muted);font-size:16px;line-height:1.5}
.btn{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:0 18px;min-height:44px;font-weight:600}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.row a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
`;

export function HomePlaceholder() {
  return (
    <Layout title={t.home.title} css={css}>
      <main>
        <h1 class="display">{t.siteName}</h1>
        <p>{t.home.placeholder}</p>
        <div class="row">
          <form method="post" action="/logout"><button class="btn press" type="submit">{t.logout}</button></form>
          <a href="/admin">{t.admin.loginTitle}</a>
        </div>
      </main>
    </Layout>
  );
}

export function AdminPlaceholder() {
  return (
    <Layout title={`${t.admin.loginTitle} · ${t.siteName}`} css={css}>
      <main>
        <h1 class="display">{t.admin.loginHeading}</h1>
        <p>{t.admin.placeholder}</p>
        <div class="row"><a href="/">{t.siteName}</a></div>
      </main>
    </Layout>
  );
}
