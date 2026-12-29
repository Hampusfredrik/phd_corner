import { t } from '../strings.ts';

/** Opacity of the hero shapes, per theme. Checked by test/contrast.test.ts. */
export const BLOB_OPACITY = { light: { b1: 0.25, b2: 0.38, b3: 0.42 }, dark: 0.2 } as const;

/** The A5 hero: soft shapes on the hero colour, a wave into the page, and the top bar. Shared by the feed and the paper page. */
export const heroCss = `
.hero{position:relative;overflow:hidden;background:var(--hero)}
.blob{position:absolute}
.b1{width:420px;height:380px;border-radius:42% 58% 63% 37%/41% 44% 56% 59%;right:-80px;top:-90px;opacity:${BLOB_OPACITY.light.b1};background:var(--blob1)}
.b2{width:300px;height:280px;right:300px;top:150px;opacity:${BLOB_OPACITY.light.b2};border-radius:63% 37% 38% 62%/55% 61% 39% 45%;background:var(--blob2)}
.b3{width:220px;height:200px;left:-60px;bottom:10px;opacity:${BLOB_OPACITY.light.b3};border-radius:55% 45% 40% 60%/48% 58% 42% 52%;background:var(--blob3)}
/* Shape opacity: lower than in the A5 file, so small text on top of a shape still reaches 4.5:1
   (computed for every shape and theme; see test/contrast.test.ts). */
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .blob{opacity:${BLOB_OPACITY.dark}}}
:root[data-theme=dark] .blob{opacity:${BLOB_OPACITY.dark}}
.hero-in{position:relative;max-width:1280px;margin:0 auto;padding:22px 32px 100px;display:flex;flex-direction:column;gap:42px}
.topbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.logo{font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 750;font-size:21px;letter-spacing:-0.02em;color:inherit;text-decoration:none}
.iconbtn{width:44px;height:44px;border:1px solid var(--line);border-radius:999px;display:flex;align-items:center;justify-content:center;color:inherit;background:var(--card);flex:none}
.wave{position:absolute;left:0;bottom:-1px;width:100%;height:70px;display:block}
@media (max-width:640px){
  .hero-in{padding:18px 20px 84px;gap:30px}
  .b2{display:none}
}
`;

export function Blobs() {
  return (
    <>
      <div class="blob b1" aria-hidden="true"></div>
      <div class="blob b2" aria-hidden="true"></div>
      <div class="blob b3" aria-hidden="true"></div>
    </>
  );
}

export function Wave() {
  return (
    <svg class="wave" aria-hidden="true" viewBox="0 0 1440 90" preserveAspectRatio="none"><path d="M0 60 C 240 10, 420 95, 720 55 S 1200 5, 1440 45 L1440 90 L0 90 Z" fill="var(--bg)"></path></svg>
  );
}

export function ThemeToggle() {
  return (
    <button type="button" class="iconbtn press" id="theme-toggle" aria-label={t.feed.themeToggle} aria-pressed="false">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"></path></svg>
    </button>
  );
}
