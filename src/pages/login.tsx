import { Layout } from './layout.tsx';
import { t } from '../strings.ts';

/** Shared look for the group login, the admin login and the invite error page. */
const css = `
.wrap{position:relative;overflow:hidden;min-height:100vh;background:var(--hero);display:flex;align-items:center;justify-content:center;padding:24px}
.blob{position:absolute}
.b1{width:420px;height:380px;border-radius:42% 58% 63% 37%/41% 44% 56% 59%;right:-80px;top:-90px;opacity:.5;background:var(--blob1)}
.b2{width:300px;height:280px;left:8%;bottom:-60px;opacity:.4;border-radius:63% 37% 38% 62%/55% 61% 39% 45%;background:var(--blob2)}
.b3{width:220px;height:200px;left:-60px;top:40px;opacity:.35;border-radius:55% 45% 40% 60%/48% 58% 42% 52%;background:var(--blob3)}
.card{position:relative;width:100%;max-width:440px;background:var(--card);border-radius:28px 28px 28px 8px;padding:32px 28px;display:flex;flex-direction:column;gap:16px;box-shadow:0 18px 40px -26px rgba(20,48,74,.6)}
.logo{font-variation-settings:'wght' 750;font-size:21px;letter-spacing:-0.02em}
h1{margin:0;font-variation-settings:'wght' 750;font-size:clamp(28px,6vw,34px);line-height:1.05;letter-spacing:-0.025em}
p{margin:0;font-size:16px;line-height:1.5;color:var(--muted)}
form{display:flex;flex-direction:column;gap:8px}
label{font-size:13px;font-weight:600}
.row{display:flex;gap:6px;border-radius:20px;padding:6px;background:var(--soft)}
input{flex:1 1 0;min-width:0;border:0;padding:0 12px;height:46px;font-size:15px;background:transparent;color:inherit;border-radius:14px}
.btn{border:0;border-radius:15px;padding:0 20px;min-height:46px;font-size:14px;font-weight:600;color:var(--onAccent);background:var(--accent)}
.linkbtn{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
.error{font-size:14px;font-weight:600;color:var(--ink);background:var(--soft);border-left:4px solid var(--accent);border-radius:8px;padding:10px 12px}
`;

export function LoginPage(props: {
  kind: 'group' | 'admin';
  action: string;
  next?: string;
  error?: string;
}) {
  const s = props.kind === 'group' ? t.login : t.admin;
  const title = props.kind === 'group' ? t.login.title : t.admin.loginTitle;
  const heading = props.kind === 'group' ? t.login.heading : t.admin.loginHeading;
  const intro = props.kind === 'group' ? t.login.intro : t.admin.loginIntro;
  return (
    <Layout title={`${title} · ${t.siteName}`} css={css}>
      <main class="wrap">
        <div aria-hidden="true" class="blob b1"></div>
        <div aria-hidden="true" class="blob b2"></div>
        <div aria-hidden="true" class="blob b3"></div>
        <div class="card">
          <span class="display logo">{t.siteName}</span>
          <h1 class="display">{heading}</h1>
          <p>{intro}</p>
          {props.error ? <div class="error" role="alert">{props.error}</div> : null}
          <form method="post" action={props.action}>
            <label for="password">{s.passwordLabel}</label>
            <div class="row">
              <input id="password" name="password" type="password" autocomplete="current-password" required autofocus />
              <button type="submit" class="btn press">{s.submit}</button>
            </div>
            {props.next ? <input type="hidden" name="next" value={props.next} /> : null}
          </form>
        </div>
      </main>
    </Layout>
  );
}

export function MessagePage(props: { title: string; message: string; linkHref: string; linkText: string }) {
  return (
    <Layout title={`${props.title} · ${t.siteName}`} css={css}>
      <main class="wrap">
        <div aria-hidden="true" class="blob b1"></div>
        <div class="card">
          <span class="display logo">{t.siteName}</span>
          <p role="alert">{props.message}</p>
          <a class="btn press linkbtn" href={props.linkHref}>{props.linkText}</a>
        </div>
      </main>
    </Layout>
  );
}
