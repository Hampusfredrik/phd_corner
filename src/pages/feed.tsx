import { raw } from 'hono/html';
import { Layout } from './layout.tsx';
import { t } from '../strings.ts';
import { TAG_KINDS, type FeedPaper, type Person, type ResearchGroup, type Tag } from '../db/queries.ts';
import { authorLine } from '../lookup/types.ts';
import { searchText } from '../lib/search.ts';
import { Blobs, ThemeToggle, Wave, heroCss } from './hero.tsx';

const BOOKMARK = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M6 3.5h12v17l-6-4.2-6 4.2z"></path></svg>';

/** ISO 8601 week number (weeks start on Monday; week 1 holds the year's first Thursday). */
export function isoWeek(ms: number): number {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3);
  const firstThursday = new Date(thursday);
  const jan4 = Date.UTC(firstThursday.getUTCFullYear(), 0, 4);
  const jan4Day = (new Date(jan4).getUTCDay() + 6) % 7;
  const week1Thursday = jan4 - jan4Day * 86400000 + 3 * 86400000;
  return 1 + Math.round((thursday - week1Thursday) / (7 * 86400000));
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function tagStyle(tag: Pick<Tag, 'colour_light' | 'colour_dark'>): string | undefined {
  return tag.colour_light ? `--cl:${tag.colour_light};--cd:${tag.colour_dark ?? tag.colour_light}` : undefined;
}

export { BLOB_OPACITY } from './hero.tsx';

const css = heroCss + `
.tc{--c:var(--cl)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .tc{--c:var(--cd)}}
:root[data-theme=dark] .tc{--c:var(--cd)}
a:hover{opacity:.85}
.grow{flex:1}
.sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.check path{stroke-dasharray:24;stroke-dashoffset:24;animation:draw .45s ease forwards}
.check.static path{animation:none;stroke-dashoffset:0}
@keyframes draw{to{stroke-dashoffset:0}}
@media (prefers-reduced-motion:reduce){.check path{animation:none;stroke-dashoffset:0}}

.me{position:relative;font-size:14px;color:var(--muted)}
.me strong{color:var(--ink);font-weight:600}
.linkbtn{background:none;border:0;padding:0 4px;min-height:44px;font-weight:600;text-decoration:underline;color:var(--ink)}
.softbtn{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:0 16px;min-height:44px;font-weight:600;font-size:14px}
.me-panel{position:absolute;right:0;top:calc(100% + 6px);z-index:5;width:min(300px,86vw);background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:20px;padding:16px;display:flex;flex-direction:column;gap:10px;box-shadow:0 18px 40px -20px rgba(20,48,74,.6)}
.me-panel label{font-weight:600;font-size:13px}
.me-error{margin:0;font-size:13px;font-weight:600;line-height:1.4}
.me-error::before{content:'\\26A0\\FE0E  '}
.me-panel select,.me-panel input{font:inherit;color:var(--ink);background:var(--card);border:1.5px solid var(--line);border-radius:12px;padding:8px 10px;min-height:44px;width:100%}
.hero-main{display:flex;flex-wrap:wrap;gap:36px;align-items:flex-end}
.hero-text{flex:3 1 520px;min-width:0;display:flex;flex-direction:column;gap:16px}
.kicker{font-size:13px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.hero h1{margin:0;font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 780;font-size:clamp(46px,9vw,84px);line-height:.98;letter-spacing:-0.035em}
.hero h1 span{font-variation-settings:'wght' 320}
.intro{margin:0;font-size:17px;line-height:1.5;max-width:520px;color:var(--muted)}
.share{flex:2 1 340px;min-width:0;display:flex;flex-direction:column;gap:8px}
.share label{font-size:13px;font-weight:600}
.share-row{display:flex;gap:6px;border-radius:20px;padding:6px;box-shadow:0 18px 40px -26px rgba(20,48,74,.6);background:var(--card)}
.share-row:focus-within{outline:3px solid var(--accent);outline-offset:2px}
.share-row input{flex:1;min-width:0;border:0;outline:none;padding:0 12px;height:46px;font:inherit;font-size:15px;background:transparent;color:inherit}
.share-row button{border:0;border-radius:15px;padding:0 20px;font-size:14px;font-weight:600;color:var(--onAccent);background:var(--accent);min-height:44px}
.share-error{margin:0;font-size:14px;font-weight:600;background:var(--card);border-radius:12px;padding:10px 12px}

.content{max-width:1280px;margin:0 auto;padding:10px 32px 64px;display:flex;flex-direction:column;gap:34px}
.flash{margin:0;border-radius:16px 16px 16px 4px;background:var(--card);padding:12px 16px;font-weight:500}
.layout{display:flex;flex-wrap:wrap;gap:32px;align-items:flex-start}
.filters{flex:1 1 220px;max-width:260px;display:flex;flex-direction:column;gap:20px}
.fgroup{display:flex;flex-direction:column;gap:2px}
.ftitle{font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;padding:0 14px 6px;color:var(--muted)}
.filter{width:100%;display:flex;align-items:center;gap:10px;text-align:left;border:0;border-radius:999px;padding:10px 14px;min-height:44px;font-size:14px;color:var(--ink);background:transparent;font-weight:500}
.filter[aria-pressed=true]{background:var(--card);font-weight:600;box-shadow:0 10px 24px -18px rgba(20,48,74,.6)}
.filter .n{margin-left:auto;font-size:13px;opacity:.75}
.mark{width:11px;height:11px;flex:none;border-radius:999px}
.mark.topic{background:var(--c)}
.mark.method{box-sizing:border-box;border:2.5px solid var(--c)}
.mark.type{border-radius:4px;background:var(--line)}
.mark.group{border-radius:3px;background:var(--muted)}
.mark.person{background:var(--c)}
.feed{flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:18px}
.feedhead{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.feedhead h2{margin:0;font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 750;font-size:34px;letter-spacing:-0.025em}
.feedhead span{font-size:14px;color:var(--muted)}
.divider{display:flex;align-items:center;gap:12px;font-size:13px;font-weight:600;color:var(--ink)}
.divider::before,.divider::after{content:'';flex:1;border-top:2px solid var(--accent)}
.live:empty{display:none}
.live{margin:0;border-radius:16px 16px 16px 4px;background:var(--card);padding:12px 16px;font-weight:500}
.card{border-radius:28px 28px 28px 8px;padding:22px 24px;display:flex;flex-direction:column;gap:11px;background:var(--card)}
.row1{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.tpill{font-size:12px;font-weight:600;border-radius:999px;padding:5px 12px;background:var(--c);color:var(--onTopic)}
.who{font-size:13px;color:var(--muted)}
.who strong{font-weight:600;color:var(--ink)}
.fbtn{display:inline-flex;align-items:center;gap:6px}
.newpill{margin-left:auto;font-size:12px;font-weight:600;border-radius:999px;padding:4px 11px;color:var(--onAccent);background:var(--accent)}
.card h3{margin:0;font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 620;font-size:22px;line-height:1.25;letter-spacing:-0.01em}
.meta{font-size:14px;color:var(--muted)}
.note{margin:2px 0 0;font-size:15px;line-height:1.5;border-radius:16px 16px 16px 4px;padding:11px 14px;background:var(--soft)}
.chips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.chip{font-size:12px;font-weight:600;border-radius:999px;padding:4px 10px;border:1.5px solid var(--c);color:var(--c)}
.ptype{font-size:12px;padding:5px 4px;color:var(--muted)}
.actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding-top:12px;border-top:1px solid var(--line)}
.lp{display:inline-flex;align-items:center;min-height:44px;font-size:13px;font-weight:600;text-decoration:none;border-radius:999px;padding:0 14px;background:var(--soft);color:var(--ink)}
.lp.pdf{background:var(--pdf);color:var(--onTopic)}
.read{display:inline-flex;align-items:center;gap:6px;min-height:44px;border-radius:999px;padding:0 14px;font-size:13px;font-weight:600;border:1.5px solid var(--line);background:transparent;color:var(--ink)}
button.later{display:inline-flex;align-items:center;gap:6px;min-height:44px;border-radius:999px;padding:0 14px;font-size:13px;font-weight:600;border:1.5px solid var(--line);background:transparent;color:var(--ink)}
button.later[aria-pressed=true]{border-color:var(--ink)}
button.later[aria-pressed=true] .bm path{fill:currentColor}
button.later .bm{display:inline-flex}
.mark.later{border-radius:2px;width:8px;height:11px;background:var(--ink);clip-path:polygon(0 0,100% 0,100% 100%,50% 72%,0 100%)}
.read[aria-pressed=true]{border-color:var(--accent);background:var(--accent);color:var(--onAccent)}
.actions form{display:flex;align-items:center}
.again{background:none;border:0;padding:0;min-height:44px;font-size:13px;font-weight:600;text-decoration:underline;color:var(--muted)}
.empty{color:var(--muted);margin:0}
.search{display:flex;flex-direction:column;gap:6px}
.search label{font-size:13px;font-weight:600}
.search input{font:inherit;font-size:15px;color:var(--ink);background:var(--card);border:1.5px solid var(--line);border-radius:999px;padding:0 18px;min-height:46px;width:100%}
.tools{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:center;font-size:14px;color:var(--muted)}
.tools a{display:inline-flex;align-items:center;min-height:44px;font-weight:600;color:var(--ink)}
.card h3 a{text-decoration:none}
.card h3 a:hover{text-decoration:underline}
.picks{display:flex;flex-direction:column;gap:14px}
.picks h2{margin:0;font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 720;font-size:24px;letter-spacing:-0.02em}
.pick-row{display:flex;flex-wrap:wrap;gap:14px}
.pick{flex:1 1 240px;min-width:0;position:relative;overflow:hidden;border-radius:22px 22px 22px 6px;background:var(--card);padding:18px 20px;display:flex;flex-direction:column;gap:6px;text-decoration:none;color:var(--ink)}
.pick:hover{opacity:1;box-shadow:0 10px 24px -18px rgba(20,48,74,.6)}
.pick .pblob{position:absolute;right:-26px;top:-30px;width:96px;height:88px;border-radius:42% 58% 63% 37%/41% 44% 56% 59%;background:var(--c,var(--accent));opacity:.28}
.pick strong{position:relative;font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 620;font-size:17px;line-height:1.3;padding-right:36px}
.pick span{position:relative;font-size:13px;color:var(--muted)}
footer{display:flex;gap:16px;align-items:center;flex-wrap:wrap;font-size:14px;color:var(--muted);padding-top:8px}
.welcome{border:0;border-radius:28px 28px 28px 8px;padding:0;max-width:min(560px,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain;background:var(--card);color:var(--ink);box-shadow:0 24px 60px -24px rgba(20,48,74,.7)}
.welcome::backdrop{background:rgba(14,27,43,.55)}
.welcome form{display:flex;flex-direction:column;gap:12px;padding:26px 28px}
.welcome h2{margin:0 0 4px;font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 750;font-size:clamp(22px,6vw,28px);letter-spacing:-0.02em;line-height:1.15}
.welcome h2:focus{outline:none}
.welcome p{margin:0;line-height:1.55}
.welcome label{font-weight:600;font-size:14px;margin-top:6px}
.welcome textarea{font:inherit;color:var(--ink);background:var(--card);border:1.5px solid var(--line);border-radius:12px;padding:8px 10px;width:100%;resize:vertical}
.welcome select,.welcome input{font:inherit;color:var(--ink);background:var(--card);border:1.5px solid var(--line);border-radius:12px;padding:8px 10px;min-height:44px;width:100%}
.wfield{display:flex;flex-direction:column;gap:6px}
.wbuttons{display:flex;flex-wrap:wrap;gap:10px;margin-top:6px}
.wsave{border:0;border-radius:15px;padding:0 22px;min-height:44px;font-weight:600;color:var(--onAccent);background:var(--accent)}
footer a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
@media (max-width:640px){
  .content{padding:10px 20px 56px}
  .filters{max-width:none;flex-basis:100%;gap:12px}
  .fgroup{flex-direction:row;flex-wrap:wrap;gap:6px}
  .ftitle{width:100%;padding:0 4px 2px}
  .filter{width:auto;background:var(--card);border:1px solid var(--line)}
  .filter[aria-pressed=true]{border-color:var(--ink)}
  .card{padding:18px}
  .me{order:3;flex-basis:100%;display:flex;justify-content:flex-end}
}
`;

/** The optional research group, under a name list. The script fills in the chosen person's group. */
function GroupFields(props: { prefix: string; groups: ResearchGroup[] }) {
  const id = props.prefix + '-group';
  return (
    <div class="wfield">
      <label for={id}>{t.groups.label}</label>
      <select id={id}>
        <option value="">{t.groups.none}</option>
        {props.groups.map((g) => <option value={String(g.id)}>{g.name}</option>)}
        <option value="new">{t.groups.addNew}</option>
      </select>
      <div id={`${id}-new-field`} class="wfield" hidden>
        <label for={`${id}-new`}>{t.groups.newLabel}</label>
        <input id={`${id}-new`} type="text" maxlength={60} autocomplete="organization" />
      </div>
    </div>
  );
}

export interface FeedProps {
  papers: FeedPaper[];
  tags: Tag[];
  people: Person[];
  groups: ResearchGroup[];
  now: number;
  flash?: string;
  input?: string;
  error?: string;
  me?: number;
  /** The secret part of the RSS address, or null when FEED_TOKEN is not set. */
  feedToken?: string | null;
}

export function FeedPage(props: FeedProps) {
  const { papers, tags, people, groups } = props;
  const counts = new Map<number, number>();
  const groupCounts = new Map<number, number>();
  const byCounts = new Map<number, number>();
  for (const p of papers) if (p.added_by) byCounts.set(p.added_by, (byCounts.get(p.added_by) ?? 0) + 1);
  for (const p of papers) if (p.added_by_group_id) groupCounts.set(p.added_by_group_id, (groupCounts.get(p.added_by_group_id) ?? 0) + 1);
  for (const p of papers) for (const tag of p.tags) counts.set(tag.id, (counts.get(tag.id) ?? 0) + 1);
  const config = {
    strings: t.feed.client,
    people: people.map((p) => ({ id: p.id, name: p.name, group: p.group_id })),
    groups: groups.map((g) => ({ id: g.id, name: g.name })),
    me: props.me ?? null,
  };
  const pCount = (n: number) => (n === 1 ? t.feed.client.count.one : t.feed.client.count.other).replace('{n}', String(n));

  return (
    <Layout title={t.feed.title} css={css}>
      <section class="hero">
        <Blobs />
        <div class="hero-in">
          <div class="topbar">
            <span class="logo">{t.siteName}</span>
            <span class="grow"></span>
            <button type="button" class="softbtn press fbtn" id="feedback-open" hidden>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"></path></svg>
              {t.feedback.open}
            </button>
            <div class="me" id="me" hidden>
              <span id="me-show" hidden>
                {t.feed.postingAs} <strong id="me-name"></strong> ·{' '}
                <button type="button" class="linkbtn" id="me-change" aria-expanded="false" aria-controls="me-panel">{t.feed.change}</button>
              </span>
              <button type="button" class="softbtn press" id="me-choose" aria-expanded="false" aria-controls="me-panel" hidden>{t.feed.chooseName}</button>
              <form class="me-panel" id="me-panel" hidden>
                <label for="me-select">{t.feed.yourName}</label>
                <select id="me-select">
                  <option value="">{t.feed.chooseName}</option>
                  {people.map((p) => <option value={String(p.id)}>{p.name}</option>)}
                  <option value="new">{t.share.personAddMe}</option>
                </select>
                <div id="me-new-field" hidden style="display:flex;flex-direction:column;gap:6px">
                  <label for="me-new">{t.feed.newName}</label>
                  <input id="me-new" type="text" maxlength={40} autocomplete="name" aria-describedby="me-error" />
                  <p id="me-error" class="me-error" role="alert" hidden></p>
                </div>
                <GroupFields prefix="me" groups={groups} />
                <button type="submit" class="softbtn press">{t.feed.saveName}</button>
              </form>
            </div>
            <ThemeToggle />
          </div>
          <div class="hero-main">
            <div class="hero-text">
              <span class="kicker" id="kicker" data-week={String(isoWeek(props.now))}>{t.feed.week(isoWeek(props.now))}</span>
              <h1>{t.feed.headlineStrong} <span>{t.feed.headlineLight}</span></h1>
              <p class="intro">{t.feed.intro}</p>
            </div>
            <form class="share" method="post" action="/share">
              <label for="share-input">{t.share.label}</label>
              <div class="share-row">
                <input id="share-input" type="text" name="input" value={props.input ?? ''} placeholder={t.share.placeholder}
                  autocomplete="off" spellcheck={false} aria-describedby={props.error ? 'share-error' : undefined} aria-invalid={props.error ? 'true' : undefined} />
                <button type="submit" class="press">{t.share.fetch}</button>
              </div>
              {props.error ? <p id="share-error" class="share-error" role="alert">{props.error}</p> : null}
            </form>
          </div>
        </div>
        <Wave />
      </section>

      <div class="content">
        {props.flash ? <p class="flash" role="status">{props.flash}</p> : null}
        <section class="picks" id="picks" aria-labelledby="picks-h" hidden>
          <h2 id="picks-h">{t.feed.picksHeading}</h2>
          <div class="pick-row" id="pick-row"></div>
        </section>
        <div class="layout">
          <nav class="filters" aria-label={t.feed.filterNav}>
            <button type="button" class="filter press" data-tag="all" aria-pressed="true">{t.feed.allPapers}<span class="n">{papers.length}</span></button>
            {/* Shown by the script once a name is chosen; the list belongs to that name. */}
            <button type="button" class="filter press" id="later-filter" data-tag="later" data-name={t.feed.myReadLater} aria-pressed="false" hidden>
              <span class="mark later" aria-hidden="true"></span>{t.feed.myReadLater}<span class="n" id="later-count">0</span>
            </button>
            {TAG_KINDS.map((kind) => {
              const ofKind = tags.filter((x) => x.kind === kind);
              if (ofKind.length === 0) return null;
              return (
                <div class="fgroup" role="group" aria-labelledby={`fg-${kind}`}>
                  <div class="ftitle" id={`fg-${kind}`}>{t.feed.groups[kind]}</div>
                  {ofKind.map((tag) => (
                    <button type="button" class={`filter press ${tag.colour_light ? 'tc' : ''}`} style={tagStyle(tag)} data-tag={String(tag.id)} data-name={tag.name} aria-pressed="false">
                      <span class={`mark ${kind}`} aria-hidden="true"></span>{tag.name}<span class="n">{counts.get(tag.id) ?? 0}</span>
                    </button>
                  ))}
                </div>
              );
            })}
            {people.some((x) => byCounts.get(x.id)) ? (
              <div class="fgroup" role="group" aria-labelledby="fg-people">
                <div class="ftitle" id="fg-people">{t.groups.sharedBy}</div>
                {people.filter((x) => byCounts.get(x.id)).map((x) => (
                  <button type="button" class="filter press" data-tag={`p${x.id}`} data-name={`${t.groups.sharedBy} ${x.name}`} aria-pressed="false">
                    <span class="mark person" aria-hidden="true" style={`--c:${x.colour}`}></span>{x.name}<span class="n">{byCounts.get(x.id)}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {groups.some((g) => groupCounts.get(g.id)) ? (
              <div class="fgroup" role="group" aria-labelledby="fg-groups">
                <div class="ftitle" id="fg-groups">{t.groups.filterTitle}</div>
                {groups.filter((g) => groupCounts.get(g.id)).map((g) => (
                  <button type="button" class="filter press" data-tag={`g${g.id}`} data-name={g.name} aria-pressed="false">
                    <span class="mark group" aria-hidden="true"></span>{g.name}<span class="n">{groupCounts.get(g.id)}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </nav>

          <main class="feed" id="main">
            <form class="search" role="search" action="/" method="get" id="search-form">
              <label for="search">{t.feed.searchLabel}</label>
              <input id="search" type="search" name="q" placeholder={t.feed.searchPlaceholder} autocomplete="off" />
            </form>
            <div class="feedhead">
              <h2 id="feed-heading">{t.feed.allPapers}</h2>
              <span id="feed-count">{pCount(papers.length)}</span>
            </div>
            {papers.length ? (
              <div class="tools">
                <span>{t.feed.exportLabel}</span>
                <a id="export-ris" href="/export.ris" download="">RIS</a>
                <a id="export-bib" href="/export.bib" download="">BibTeX</a>
                {props.feedToken ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <a id="rss" href={`/rss/${props.feedToken}`} data-base={`/rss/${props.feedToken}`} aria-describedby="rss-hint">{t.feed.rssLabel}</a>
                    <span id="rss-hint">{t.feed.rssHint}</span>
                  </>
                ) : null}
              </div>
            ) : null}
            <p class="live" id="live" role="status" aria-live="polite"></p>
            {papers.length === 0 ? <p class="empty">{t.feed.empty}</p> : null}
            <p class="empty" id="empty-filter" hidden>{t.feed.emptyFilter}</p>
            <p class="empty" id="empty-later" hidden>{t.feed.emptyReadLater}</p>
            <div class="divider" id="new-divider" hidden><span id="new-divider-text"></span></div>
            {papers.map((p) => <Card paper={p} />)}
          </main>
        </div>
        <footer>
          <form method="post" action="/logout"><button class="softbtn press" type="submit">{t.logout}</button></form>
          <button type="button" class="linkbtn" id="how-link" hidden>{t.welcome.howLink}</button>
          <a href="/admin">{t.feed.admin}</a>
        </footer>
      </div>
      <dialog id="welcome" class="welcome" aria-labelledby="welcome-title">
        <form id="welcome-form" novalidate>
          <h2 id="welcome-title" tabindex={-1} autofocus>{t.welcome.title}</h2>
          {t.welcome.paragraphs.map((text) => <p>{text}</p>)}
          <p><strong>{t.welcome.goodToKnowLabel}</strong> {t.welcome.goodToKnow}</p>
          <label for="welcome-select">{t.welcome.nameLabel}</label>
          <select id="welcome-select">
            <option value="">{t.welcome.choose}</option>
            {people.map((p) => <option value={String(p.id)}>{p.name}</option>)}
            <option value="new">{t.share.personAddMe}</option>
          </select>
          <div id="welcome-new-field" hidden class="wfield">
            <label for="welcome-new">{t.welcome.newName}</label>
            <input id="welcome-new" type="text" maxlength={40} autocomplete="name" aria-describedby="welcome-error" />
          </div>
          <p id="welcome-error" class="me-error" role="alert" hidden></p>
          <GroupFields prefix="welcome" groups={groups} />
          <div class="wbuttons">
            <button type="submit" class="wsave press">{t.welcome.save}</button>
            <button type="button" class="softbtn press" id="welcome-later">{t.welcome.notNow}</button>
          </div>
        </form>
      </dialog>
      <dialog id="feedback" class="welcome" aria-labelledby="feedback-title">
        <form id="feedback-form" novalidate>
          <h2 id="feedback-title" tabindex={-1} autofocus>{t.feedback.title}</h2>
          <p>{t.feedback.intro}</p>
          <label for="feedback-body">{t.feedback.bodyLabel}</label>
          <textarea id="feedback-body" maxlength={2000} rows={5} aria-describedby="feedback-error"></textarea>
          <label for="feedback-name">{t.feedback.nameLabel}</label>
          <input id="feedback-name" type="text" maxlength={40} autocomplete="name" />
          <p id="feedback-error" class="me-error" role="alert" hidden></p>
          <div class="wbuttons">
            <button type="submit" class="wsave press">{t.feedback.send}</button>
            <button type="button" class="softbtn press" id="feedback-cancel">{t.feedback.cancel}</button>
          </div>
        </form>
      </dialog>
      <script type="application/json" id="pc-config">{raw(JSON.stringify(config).replace(/</g, '\\u003c'))}</script>
      <script src="/feed.js" defer></script>
    </Layout>
  );
}

function Card(props: { paper: FeedPaper }) {
  const p = props.paper;
  const topics = p.tags.filter((x) => x.kind === 'topic');
  const methods = p.tags.filter((x) => x.kind === 'method');
  const types = p.tags.filter((x) => x.kind === 'type');
  const authors = authorLine(p.authors, t.paper.etAl);
  const metaParts = [authors, p.journal, p.year ? String(p.year) : ''].filter(Boolean);
  const missing = p.authors.length === 0 || !p.journal || !p.year;
  return (
    <article class="card" id={`paper-${p.id}`} data-id={String(p.id)} data-tags={p.tags.map((x) => x.id).join(',')} data-added={String(p.added_at)} data-readers={p.readers.join(',')} data-later={p.later.join(',')} data-by={p.added_by ? String(p.added_by) : ''} data-group={p.added_by_group_id ? String(p.added_by_group_id) : ''} data-search={searchText(p)} aria-labelledby={`pt-${p.id}`}>
      <div class="row1">
        {topics.map((tag) => <span class="tpill tc" style={tagStyle(tag)}>{tag.name}</span>)}
        <span class="who">
          {p.added_by_name ? <><strong>{p.added_by_name}</strong>{p.added_by_group ? <span class="grp"> ({p.added_by_group})</span> : null} · </> : null}
          <time datetime={new Date(p.added_at).toISOString()} data-ms={String(p.added_at)}>{formatDate(p.added_at)}</time>
        </span>
        <span class="newpill" hidden>{t.feed.newPill}</span>
      </div>
      <h3 id={`pt-${p.id}`}><a href={`/papers/${p.id}`}>{p.title}</a></h3>
      {metaParts.length ? (
        <div class="meta">
          {authors}
          {authors && (p.journal || p.year) ? ' · ' : ''}
          {p.journal ? <em>{p.journal}</em> : null}
          {p.journal && p.year ? ' · ' : ''}
          {p.year ?? ''}
        </div>
      ) : null}
      {p.note ? <p class="note">{`\u201C${p.note}\u201D`}</p> : null}
      {methods.length || types.length ? (
        <div class="chips">
          {methods.map((tag) => <span class="chip tc" style={tagStyle(tag)}>{tag.name}</span>)}
          {types.length ? <span class="ptype">{types.map((x) => x.name).join(', ')}</span> : null}
        </div>
      ) : null}
      <div class="actions">
        {p.pmid ? <a class="lp press" href={`https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/`} target="_blank" rel="noopener noreferrer">{t.paper.pubmed} ↗</a> : null}
        {p.doi ? <a class="lp press" href={`https://doi.org/${p.doi}`} target="_blank" rel="noopener noreferrer">{t.paper.publisher} ↗</a> : null}
        {p.oa_url ? <a class="lp pdf press" href={p.oa_url} target="_blank" rel="noopener noreferrer">{p.oa_is_pdf ? t.paper.freeFullTextDownload : t.paper.freeFullText} ↗</a> : null}
        {p.comments ? <a class="lp press" href={`/papers/${p.id}#comments`}>{t.paper.commentCount(p.comments)}</a> : null}
        {missing ? (
          <form method="post" action={`/papers/${p.id}/lookup`}><button class="again" type="submit">{t.paper.lookupAgain}</button></form>
        ) : null}
        <span class="grow"></span>
        <button type="button" class="later press" data-paper={String(p.id)} aria-pressed="false">
          <span class="bm" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOOKMARK }}></span>{t.feed.readLater}
        </button>
        <button type="button" class="read press" data-paper={String(p.id)} aria-pressed="false">
          <span class="tick"></span>
          {t.feed.readIt}<span aria-hidden="true"> · <span class="rc">{p.readers.length}</span></span>
          <span class="sr rcl">, {t.feed.readCountLabel(p.readers.length)}</span>
        </button>
      </div>
    </article>
  );
}
