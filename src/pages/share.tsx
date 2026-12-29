import type { Child } from 'hono/jsx';
import { Layout } from './layout.tsx';
import { t } from '../strings.ts';
import { TAG_KINDS, type Comment, type Edit, type Paper, type Person, type Tag, type TagKind } from '../db/queries.ts';
import { authorLine, type Reference, type Source } from '../lookup/types.ts';
import { NOTE_MAX, type ShareForm, type Suggestion } from '../share/form.ts';

/** The form pages (preview, duplicate, paper details): plain, accessible forms in the A5 colours and fonts. */
const css = `
main{max-width:860px;margin:0 auto;padding:32px 20px 64px;display:flex;flex-direction:column;gap:24px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.logo{font-variation-settings:'wght' 750;font-size:21px;text-decoration:none}
h1{margin:0;font-variation-settings:'wght' 750;font-size:34px;letter-spacing:-0.025em;line-height:1.1}
h2{margin:0;font-variation-settings:'wght' 720;font-size:24px}
p{margin:0;line-height:1.5}
.muted{color:var(--muted)}
.card{background:var(--card);border-radius:28px 28px 28px 8px;padding:22px 24px;display:flex;flex-direction:column;gap:12px}
.sharebox{background:var(--hero);border-radius:24px;padding:20px;display:flex;flex-direction:column;gap:10px}
.sharebox label{font-size:14px;font-weight:600}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.inputrow{display:flex;gap:8px;background:var(--card);border-radius:20px;padding:6px;box-shadow:0 4px 18px rgb(20 48 74 / .08)}
input[type=text],select,textarea{font:inherit;color:var(--ink);background:var(--card);border:1.5px solid var(--line);border-radius:14px;padding:10px 12px;min-height:44px;width:100%}
.inputrow input{border:0;flex:1 1 0;min-width:0}
textarea{min-height:72px;resize:vertical}
.btn{border:0;border-radius:15px;padding:0 20px;min-height:44px;font-weight:600;color:var(--onAccent);background:var(--accent)}
.btn.secondary{color:var(--ink);background:var(--soft)}
a.btn{display:inline-flex;align-items:center;text-decoration:none}
fieldset{border:0;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
legend{font-weight:600;font-size:17px;padding:0;margin-bottom:4px}
.field{display:flex;flex-direction:column;gap:6px}
.field>label{font-weight:600}
.hint{font-size:14px;color:var(--muted)}
.pills{display:flex;flex-wrap:wrap;gap:8px}
.pill{position:relative;display:inline-flex}
.pill input{position:absolute;opacity:0;width:1px;height:1px}
.pill input + span{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:999px;border:1.5px solid var(--line);background:var(--card);cursor:pointer;font-weight:500}
.pill .mark{display:inline-block;width:10px;height:10px;border-radius:999px;flex:none;box-sizing:border-box}
.pill.method .mark{background:transparent;border:2.5px solid currentColor}
.pill.type .mark{border-radius:2px;background:var(--muted)}
.pill input:checked + span{border-color:var(--ink);background:var(--soft);font-weight:600}
.pill input:checked + span::after{content:'\\2713';font-weight:700}
.pill input:focus-visible + span{outline:3px solid var(--accent);outline-offset:2px}
.notice{border-radius:16px 16px 16px 4px;background:var(--soft);padding:12px 16px}
.notice .btn.secondary{background:var(--card);border:1.5px solid var(--line)}
.error{color:var(--ink);background:var(--soft);border-left:5px solid #A2492F;padding:10px 14px;border-radius:8px}
.field-error{color:var(--ink);font-weight:600;font-size:14px}
.field-error::before{content:'\\26A0\\FE0E  '}
.meta{color:var(--muted)}
.journal{font-style:italic}
.tags{display:flex;flex-wrap:wrap;gap:6px}
.tag{display:inline-flex;align-items:center;min-height:28px;padding:0 12px;border-radius:999px;font-size:14px;font-weight:600}
.tag.topic{color:var(--onTopic)}
.tag.method{border:2px solid}
.tag.type{color:var(--muted);font-weight:500;padding:0 4px}
.links{display:flex;flex-wrap:wrap;gap:4px 18px;border-top:1px solid var(--line);padding-top:10px}
.links a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
.paper-title{font-family:'Bricolage Grotesque',sans-serif;font-variation-settings:'wght' 620;font-size:22px;line-height:1.25;margin:0}
.note{border-radius:16px 16px 16px 4px;background:var(--soft);padding:10px 14px}
.history{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.history li{line-height:1.45}
.history time{color:var(--muted);font-size:14px;display:block}
.abstract{white-space:pre-line;line-height:1.6}
.edit summary{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;list-style:none;cursor:pointer}
.edit summary::-webkit-details-marker{display:none}
.edit summary::before{content:'\\270E';font-size:16px}
.edit[open] summary{margin-bottom:4px}
.edit:not([open]){background:transparent;padding:0}
.comments{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.comment{border-radius:16px 16px 16px 4px;background:var(--soft);padding:12px 16px;display:flex;flex-direction:column;gap:4px}
.comment .who{font-size:14px;color:var(--muted)}
.comment .who strong{color:var(--ink)}
.comment p{white-space:pre-line}
.comment form{align-self:flex-start}
.linkbtn{background:none;border:0;padding:0;min-height:44px;font-weight:600;text-decoration:underline;color:inherit}
`;

/** Tag colours: light and dark values are set as CSS variables on the element, and picked by theme. */
const tagColourCss = `
.tc{--c:var(--cl)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .tc{--c:var(--cd)}}
:root[data-theme=dark] .tc{--c:var(--cd)}
.tag.topic.tc{background:var(--c)}
.tag.method.tc{border-color:var(--c);color:var(--c)}
.pill.tc .mark{background:var(--c)}
.pill.method.tc .mark{background:transparent;border-color:var(--c);color:var(--c)}
`;

function colourStyle(tag: Pick<Tag, 'colour_light' | 'colour_dark'>): string | undefined {
  if (!tag.colour_light) return undefined;
  return `--cl:${tag.colour_light};--cd:${tag.colour_dark ?? tag.colour_light}`;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function Page(props: { title: string; children: Child; script?: boolean }) {
  return (
    <Layout title={props.title === t.siteName ? t.siteName : `${props.title} · ${t.siteName}`} css={css + tagColourCss}>
      <main>
        <header>
          <a class="logo display" href="/">{t.siteName}</a>
          <form method="post" action="/logout"><button class="btn secondary press" type="submit">{t.logout}</button></form>
        </header>
        {props.children}
      </main>
      {props.script ? <script src="/share.js" defer></script> : null}
    </Layout>
  );
}

export function ShareBox(props: { value?: string; error?: string }) {
  return (
    <form class="sharebox" method="post" action="/share">
      <label for="share-input">{t.share.label}</label>
      <div class="inputrow">
        <input id="share-input" type="text" name="input" value={props.value ?? ''} placeholder={t.share.placeholder}
          autocomplete="off" spellcheck={false} aria-describedby={props.error ? 'share-error' : undefined} aria-invalid={props.error ? 'true' : undefined} />
        <button class="btn press" type="submit">{t.share.fetch}</button>
      </div>
      {props.error ? <p id="share-error" class="error" role="alert">{props.error}</p> : null}
    </form>
  );
}

export function TagList(props: { tags: Tag[] }) {
  return (
    <div class="tags">
      {props.tags.map((tag) => (
        <span class={`tag ${tag.kind} ${tag.colour_light ? 'tc' : ''}`} style={colourStyle(tag)}>{tag.name}</span>
      ))}
    </div>
  );
}

export function Links(props: { doi: string | null; pmid: string | null; oaUrl: string | null; oaIsPdf: boolean }) {
  return (
    <div class="links">
      {props.pmid ? <a href={`https://pubmed.ncbi.nlm.nih.gov/${props.pmid}/`} rel="noopener noreferrer" target="_blank">{t.paper.pubmed}</a> : null}
      {props.doi ? <a href={`https://doi.org/${props.doi}`} rel="noopener noreferrer" target="_blank">{t.paper.publisher}</a> : null}
      {props.oaUrl ? <a href={props.oaUrl} rel="noopener noreferrer" target="_blank">{props.oaIsPdf ? t.paper.freeFullTextDownload : t.paper.freeFullText}</a> : null}
    </div>
  );
}

export function RefSummary(props: { title?: string | null; authors: Reference['authors']; journal: string | null; year: number | null }) {
  const authors = authorLine(props.authors, t.paper.etAl);
  return (
    <>
      {/* title undefined: the caller shows the title itself. */}
      {props.title === undefined ? null : props.title ? <h2 class="paper-title">{props.title}</h2> : <p class="muted">{t.share.noTitle}</p>}
      {authors || props.journal || props.year ? (
        <p class="meta">
          {authors}
          {authors && (props.journal || props.year) ? ' · ' : ''}
          {props.journal ? <span class="journal">{props.journal}</span> : null}
          {props.journal && props.year ? ' · ' : ''}
          {props.year ?? ''}
        </p>
      ) : null}
    </>
  );
}

interface PickerProps {
  form: ShareForm;
  people: Person[];
  tags: Tag[];
  errors: Partial<Record<string, string>>;
  suggestions: Suggestion[];
  /** Tags already on the paper: shown ticked and not changeable here. */
  lockedTagIds?: number[];
  action: string;
}

function Err(props: { id: string; text?: string }) {
  return props.text ? <p id={props.id} class="field-error">{props.text}</p> : null;
}

function Pickers(props: PickerProps) {
  const { form, people, tags, errors, suggestions } = props;
  const locked = new Set(props.lockedTagIds ?? []);
  return (
    <>
      <fieldset>
        <legend>{t.share.personLegend}</legend>
        <div class="field">
          <label for="person">{t.share.personLabel}</label>
          <select id="person" name="person" aria-describedby={errors.person ? 'person-error' : undefined} aria-invalid={errors.person ? 'true' : undefined}>
            <option value="" selected={form.person === ''}>{t.share.personChoose}</option>
            {people.map((p) => <option value={String(p.id)} selected={form.person === String(p.id)}>{p.name}</option>)}
            <option value="new" selected={form.person === 'new'}>{t.share.personAddMe}</option>
          </select>
        </div>
        <div class="field" id="new-person-field">
          <label for="new_person">{t.share.newPersonLabel}</label>
          <input id="new_person" type="text" name="new_person" value={form.newPerson} maxlength={40} autocomplete="name" />
        </div>
        <Err id="person-error" text={errors.person} />
      </fieldset>

      {TAG_KINDS.map((kind: TagKind) => {
        const k = t.share.kinds[kind];
        const ofKind = tags.filter((x) => x.kind === kind);
        const err = kind === 'topic' ? errors.topic : undefined;
        return (
          <fieldset aria-describedby={`${kind}-hint${err ? ` ${kind}-error` : ''}`}>
            <legend>{k.legend}</legend>
            <p id={`${kind}-hint`} class="hint">{k.hint}</p>
            <div class="pills">
              {ofKind.map((tag) => (
                <label class={`pill ${kind} ${tag.colour_light ? 'tc' : ''}`} style={colourStyle(tag)}>
                  <input type="checkbox" name="tag" value={String(tag.id)} checked={locked.has(tag.id) || form.tagIds.includes(tag.id)} disabled={locked.has(tag.id)} />
                  <span><span class="mark" aria-hidden="true"></span>{tag.name}</span>
                </label>
              ))}
            </div>
            <div class="field">
              <label for={`new_${kind}`}>{k.newLabel}</label>
              <input id={`new_${kind}`} type="text" name={`new_${kind}`} value={form.newNames[kind]} list={`list-${kind}`} autocomplete="off" aria-describedby={`newtag-hint-${kind}`} />
              <datalist id={`list-${kind}`}>{ofKind.map((tag) => <option value={tag.name}></option>)}</datalist>
              <p id={`newtag-hint-${kind}`} class="hint">{t.share.newTagHint}</p>
            </div>
            {suggestions.filter((s) => s.kind === kind).map((s) => (
              <div class="notice" role="alert">
                <p>{t.share.didYouMean(s.name, k.singular)}</p>
                <div class="row" style="margin-top:8px">
                  {s.similar.map((tag) => (
                    <button class="btn secondary press" type="submit" formaction={props.action} name="resolve" value={`use:${kind}:${tag.id}:${s.name}`}>{t.share.useTag(tag.name)}</button>
                  ))}
                  <button class="btn secondary press" type="submit" formaction={props.action} name="resolve" value={`new:${kind}:${s.name}`}>{t.share.createTag(s.name)}</button>
                </div>
              </div>
            ))}
            <Err id={`${kind}-error`} text={err} />
          </fieldset>
        );
      })}
      {errors.tags ? <p class="field-error">{errors.tags}</p> : null}
      {form.confirmed.map((c) => <input type="hidden" name="confirmed" value={c} />)}

      <div class="field">
        <label for="note">{props.lockedTagIds ? t.share.noteCurrent : t.share.noteLabel}</label>
        <textarea id="note" name="note" maxlength={NOTE_MAX} aria-describedby={`note-hint${errors.note ? ' note-error' : ''}`}>{form.note}</textarea>
        <p id="note-hint" class="hint">{t.share.noteHint}</p>
        <Err id="note-error" text={errors.note} />
      </div>
    </>
  );
}

export function PreviewPage(props: {
  ref_: Reference;
  failed: Source[];
  notFound: boolean;
  noContact?: boolean;
  form: ShareForm;
  people: Person[];
  tags: Tag[];
  errors?: Partial<Record<string, string>>;
  suggestions?: Suggestion[];
}) {
  const { ref_: ref, form } = props;
  const errors = props.errors ?? {};
  const failedNames = props.failed.map((s) => t.share.sourceNames[s] ?? s).join(', ');
  const needsTitle = !ref.title;
  const hasErrors = Object.keys(errors).length > 0;
  return (
    <Page title={t.share.previewTitle} script>
      <h1 class="display">{t.share.previewTitle}</h1>
      <p class="muted">{t.share.previewIntro}</p>
      {hasErrors ? <p class="error" role="alert">{t.share.errors.fixBelow}</p> : null}
      {props.noContact ? <p class="notice">{t.share.noContact}</p> : null}
      {props.notFound ? <p class="notice">{t.share.notFound}</p> : null}
      {props.failed.length ? (
        <div class="notice">
          <p>{t.share.failed(failedNames)}</p>
          <form method="post" action="/share" style="margin-top:8px">
            <input type="hidden" name="input" value={ref.doi ?? ref.pmid ?? ''} />
            <button class="btn secondary press" type="submit">{t.share.tryAgain}</button>
          </form>
        </div>
      ) : null}
      <article class="card" aria-label={ref.title ?? t.share.noTitle}>
        <RefSummary title={ref.title} authors={ref.authors} journal={ref.journal} year={ref.year} />
        <Links doi={ref.doi} pmid={ref.pmid} oaUrl={ref.oaUrl} oaIsPdf={ref.oaIsPdf} />
      </article>
      <form method="post" action="/share/save" class="card" id="share-form" novalidate>
        <input type="hidden" name="doi" value={ref.doi ?? ''} />
        <input type="hidden" name="pmid" value={ref.pmid ?? ''} />
        {needsTitle ? (
          <div class="field">
            <label for="title">{t.share.titleLabel}</label>
            <input id="title" type="text" name="title" value={form.title} maxlength={500} required aria-describedby={`title-hint${errors.title ? ' title-error' : ''}`} />
            <p id="title-hint" class="hint">{t.share.titleHint}</p>
            <Err id="title-error" text={errors.title} />
          </div>
        ) : null}
        <Pickers form={form} people={props.people} tags={props.tags} errors={errors} suggestions={props.suggestions ?? []} action="/share/save" />
        <div class="row">
          <button class="btn press" type="submit">{t.share.save}</button>
          <a class="btn secondary press" href="/">{t.share.cancel}</a>
        </div>
      </form>
    </Page>
  );
}

export function DuplicatePage(props: {
  paper: Paper;
  form: ShareForm;
  people: Person[];
  tags: Tag[];
  errors?: Partial<Record<string, string>>;
  suggestions?: Suggestion[];
  flash?: string;
}) {
  const p = props.paper;
  const date = formatDate(p.added_at);
  const errors = props.errors ?? {};
  return (
    <Page title={t.share.duplicateTitle} script>
      <h1 class="display">{t.share.duplicateTitle}</h1>
      <p class="notice" role="status">{p.added_by_name ? t.share.duplicate(p.added_by_name, date) : t.share.duplicateUnknown(date)} {t.share.addIntro}</p>
      {props.flash ? <p class="notice" role="status">{props.flash}</p> : null}
      {Object.keys(errors).length ? <p class="error" role="alert">{t.share.errors.fixBelow}</p> : null}
      <article class="card">
        <TagList tags={p.tags} />
        <RefSummary title={p.title} authors={p.authors} journal={p.journal} year={p.year} />
        <Links doi={p.doi} pmid={p.pmid} oaUrl={p.oa_url} oaIsPdf={p.oa_is_pdf === 1} />
      </article>
      <form method="post" action={`/papers/${p.id}/add`} class="card" id="share-form" novalidate>
        <Pickers form={props.form} people={props.people} tags={props.tags} errors={errors} suggestions={props.suggestions ?? []}
          lockedTagIds={p.tags.map((x) => x.id)} action={`/papers/${p.id}/add`} />
        <div class="row">
          <button class="btn press" type="submit">{t.share.addSave}</button>
          <a class="btn secondary press" href="/">{t.share.cancel}</a>
        </div>
      </form>
    </Page>
  );
}

function historyText(e: Edit): { who: string; what: string } {
  const h = t.paper.historyLine;
  const [prefix, field = ''] = e.field.split(':');
  const fieldName = t.paper.fieldNames[field] ?? field;
  if (prefix === 'lookup') return { who: e.person_name ?? t.paper.lookupBot, what: h.lookup(fieldName) };
  if (prefix === 'admin') return { who: e.person_name ?? t.paper.adminBot, what: h.admin(fieldName, field === 'note' || field === 'title' || field === 'journal' || field === 'year' ? e.new_value ?? '' : '') };
  const who = e.person_name ?? t.paper.someone;
  if (e.field === 'tag_added') return { who, what: h.tag_added(e.new_value ?? '') };
  if (e.field === 'tag_removed') return { who, what: h.tag_removed(e.old_value ?? '') };
  if (e.field === 'note') return { who, what: h.note(e.new_value ?? '') };
  return { who, what: e.field };
}

export function PaperPage(props: {
  paper: Paper;
  history: Edit[];
  form: ShareForm;
  people: Person[];
  tags: Tag[];
  errors?: Partial<Record<string, string>>;
  suggestions?: Suggestion[];
  flash?: string;
  /** The person who just saved, remembered by share.js as "Posting as". */
  me?: number;
  comments: Comment[];
  commentForm?: { person: string; newPerson: string; body: string };
  commentErrors?: { person?: string; body?: string };
  isAdmin?: boolean;
}) {
  const p = props.paper;
  const errors = props.errors ?? {};
  const date = formatDate(p.added_at);
  return (
    <Page title={p.title} script>
      <p><a href={`/#paper-${p.id}`}>{t.paper.back}</a></p>
      {props.flash ? <p class="notice" role="status">{props.flash}</p> : null}
      {props.me ? <span id="pc-me" data-id={String(props.me)} hidden></span> : null}
      {Object.keys(errors).length ? <p class="error" role="alert">{t.share.errors.fixBelow}</p> : null}
      <article class="card" aria-labelledby="paper-title">
        <TagList tags={p.tags} />
        <h1 id="paper-title" class="paper-title">{p.title}</h1>
        <RefSummary authors={p.authors} journal={p.journal} year={p.year} />
        <p class="muted">{p.added_by_name ? t.paper.sharedBy(p.added_by_name, date) : t.paper.sharedOn(date)}</p>
        {p.note ? <p class="note">{`\u201C${p.note}\u201D`}</p> : null}
        <h2>{t.paper.abstract}</h2>
        {p.abstract ? <p class="abstract">{p.abstract}</p> : (
          <div class="row">
            <p class="muted">{t.paper.noAbstract}</p>
            <form method="post" action={`/papers/${p.id}/lookup`}>
              <input type="hidden" name="back" value="paper" />
              <button class="linkbtn" type="submit">{t.paper.lookupAgain}</button>
            </form>
          </div>
        )}
        <Links doi={p.doi} pmid={p.pmid} oaUrl={p.oa_url} oaIsPdf={p.oa_is_pdf === 1} />
        <p class="row">
          <span>{t.paper.export}:</span>
          <a href={`/papers/${p.id}/export.ris`} download="">RIS</a>
          <a href={`/papers/${p.id}/export.bib`} download="">BibTeX</a>
        </p>
      </article>

      <section class="card" id="comments" aria-labelledby="comments-heading">
        <h2 id="comments-heading">{t.paper.comments}</h2>
        {props.comments.length === 0 ? <p class="muted">{t.paper.noComments}</p> : (
          <ol class="comments">
            {props.comments.map((cm) => (
              <li class="comment" id={`comment-${cm.id}`}>
                <span class="who"><strong>{cm.person_name ?? t.paper.someone}</strong> · <time datetime={new Date(cm.created_at).toISOString()}>{formatDate(cm.created_at)}</time></span>
                <p>{cm.body}</p>
                {props.isAdmin ? (
                  <form method="post" action={`/admin/comments/${cm.id}/delete`}>
                    <button class="linkbtn" type="submit">{t.paper.commentDelete}</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ol>
        )}
        <form method="post" action={`/papers/${p.id}/comments`} id="comment-form" novalidate style="display:flex;flex-direction:column;gap:12px">
          <div class="field">
            <label for="comment-person">{t.share.personLabel}</label>
            <select id="comment-person" name="person" data-person-select="comment-new-person-field"
              aria-describedby={props.commentErrors?.person ? 'comment-person-error' : undefined} aria-invalid={props.commentErrors?.person ? 'true' : undefined}>
              <option value="" selected={!props.commentForm?.person}>{t.share.personChoose}</option>
              {props.people.map((x) => <option value={String(x.id)} selected={props.commentForm?.person === String(x.id)}>{x.name}</option>)}
              <option value="new" selected={props.commentForm?.person === 'new'}>{t.share.personAddMe}</option>
            </select>
          </div>
          <div class="field" id="comment-new-person-field">
            <label for="comment-new-person">{t.share.newPersonLabel}</label>
            <input id="comment-new-person" type="text" name="new_person" value={props.commentForm?.newPerson ?? ''} maxlength={40} autocomplete="name" />
          </div>
          <Err id="comment-person-error" text={props.commentErrors?.person} />
          <div class="field">
            <label for="comment-body">{t.paper.commentLabel}</label>
            <textarea id="comment-body" name="body" maxlength={2000} aria-describedby={`comment-hint${props.commentErrors?.body ? ' comment-body-error' : ''}`}
              aria-invalid={props.commentErrors?.body ? 'true' : undefined}>{props.commentForm?.body ?? ''}</textarea>
            <p id="comment-hint" class="hint">{t.paper.commentHint}</p>
            <Err id="comment-body-error" text={props.commentErrors?.body} />
          </div>
          <div class="row"><button class="btn press" type="submit">{t.paper.commentSubmit}</button></div>
        </form>
      </section>

      {/* Closed until someone chooses to edit; opens by itself when the last save needs fixing. */}
      <details class="card edit" id="edit" open={Object.keys(errors).length > 0 || (props.suggestions ?? []).length > 0}>
        <summary class="btn secondary press">{t.paper.edit}</summary>
        <form method="post" action={`/papers/${p.id}/edit`} id="share-form" novalidate aria-label={t.paper.edit} style="display:flex;flex-direction:column;gap:12px">
          <p class="hint">{t.paper.editIntro}</p>
          <Pickers form={props.form} people={props.people} tags={props.tags} errors={errors} suggestions={props.suggestions ?? []} action={`/papers/${p.id}/edit`} />
          <div class="row">
            <button class="btn press" type="submit">{t.paper.saveChanges}</button>
            <a class="btn secondary press" href={`/papers/${p.id}`}>{t.share.cancel}</a>
          </div>
        </form>
      </details>

      <section class="card" aria-labelledby="history-heading">
        <h2 id="history-heading">{t.paper.history}</h2>
        {props.history.length === 0 ? <p class="muted">{t.paper.noHistory}</p> : (
          <ol class="history">
            {props.history.map((e) => {
              const { who, what } = historyText(e);
              return (
                <li>
                  <time datetime={new Date(e.created_at).toISOString()}>{formatDate(e.created_at)}</time>
                  <strong>{who}</strong> {what}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </Page>
  );
}
