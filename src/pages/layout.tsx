import type { Child } from 'hono/jsx';
import { raw } from 'hono/html';
import { tokenCss } from '../design/tokens.ts';

export const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,200..800&family=Instrument+Sans:wght@400;500;600&display=swap';

export function Layout(props: { title: string; css?: string; children: Child }) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, nofollow, noarchive" />
        <title>{props.title}</title>
        {/* Applies the saved light/dark choice before the page is drawn, so it does not flash. */}
        <script src="/theme.js"></script>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link rel="stylesheet" href={FONTS_HREF} />
        <style>{raw(tokenCss + baseCss + (props.css ?? ''))}</style>
      </head>
      <body>{props.children}</body>
    </html>
  );
}

const baseCss = `
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;min-height:100vh;font-family:'Instrument Sans',system-ui,sans-serif;background:var(--bg);color:var(--ink)}
a{color:inherit}
button,input{font:inherit}
button{cursor:pointer}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.press{transition:transform .15s ease}.press:active{transform:scale(.95)}
@media (prefers-reduced-motion:reduce){.press{transition:none}.press:active{transform:none}}
.display{font-family:'Bricolage Grotesque',sans-serif}
`;
