import { Layout } from './layout.tsx';
import { t } from '../strings.ts';
import { TAG_KINDS, type Paper, type Person, type Tag, type Feedback, type ResearchGroup } from '../db/queries.ts';
import { TAG_PALETTE } from '../design/palette.ts';
import { formatDate } from './share.tsx';

const css = `
main{max-width:960px;margin:0 auto;padding:32px 20px 64px;display:flex;flex-direction:column;gap:28px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
h1{margin:0;font-variation-settings:'wght' 750;font-size:34px;letter-spacing:-0.025em}
h2{margin:0 0 4px;font-variation-settings:'wght' 720;font-size:24px}
h3{margin:0;font-size:17px}
p{margin:0;line-height:1.5}
.muted,.hint{color:var(--muted)}
.hint{font-size:14px}
.card{background:var(--card);border-radius:28px 28px 28px 8px;padding:22px 24px;display:flex;flex-direction:column;gap:14px}
.item{border-top:1px solid var(--line);padding-top:14px;display:flex;flex-direction:column;gap:10px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}
.row form{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end}
label{font-weight:600;font-size:14px;display:flex;flex-direction:column;gap:4px}
input[type=text],input[type=number],select,textarea{font:inherit;font-weight:400;color:var(--ink);background:var(--card);border:1.5px solid var(--line);border-radius:12px;padding:8px 10px;min-height:44px}
textarea{width:100%;min-height:64px}
.wide{flex:1 1 320px}
.wide input{width:100%}
.btn{border:0;border-radius:14px;padding:0 16px;min-height:44px;font-weight:600;color:var(--onAccent);background:var(--accent)}
.btn.secondary{color:var(--ink);background:var(--soft)}
.btn.danger{background:#A2492F;color:#fff}
.notice{border-radius:16px 16px 16px 4px;background:var(--soft);padding:12px 16px;font-weight:500}
.error{background:var(--soft);border-left:5px solid #A2492F;padding:10px 14px;border-radius:8px;font-weight:600}
.swatches{display:flex;flex-wrap:wrap;gap:6px;border:0;margin:0;padding:0}
.swatches legend{font-weight:600;font-size:14px;padding:0;margin-bottom:4px}
.sw{position:relative;display:inline-flex}
.sw input{position:absolute;opacity:0;width:1px;height:1px}
.sw span{display:inline-block;width:32px;height:32px;border-radius:999px;background:var(--c);border:3px solid transparent;box-shadow:0 0 0 1px var(--line)}
.sw input:checked + span{border-color:var(--ink)}
.sw input:focus-visible + span{outline:3px solid var(--accent);outline-offset:2px}
.tc{--c:var(--cl)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .tc{--c:var(--cd)}}
:root[data-theme=dark] .tc{--c:var(--cd)}
.dot{display:inline-block;width:12px;height:12px;border-radius:999px;background:var(--c);margin-right:8px}
details summary{cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center}
code{word-break:break-all;background:var(--soft);padding:4px 8px;border-radius:8px;font-size:14px}
ul{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;line-height:1.5}
nav ul{list-style:none;padding:0;flex-direction:row;flex-wrap:wrap;gap:6px 16px}
nav a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}
`;

function colourStyle(light: string, dark: string): string {
  return `--cl:${light};--cd:${dark}`;
}

export interface AdminProps {
  tags: (Tag & { uses: number })[];
  people: (Person & { papers: number })[];
  papers: Paper[];
  groups: ResearchGroup[];
  feedback: Feedback[];
  inviteLink: string;
  inviteChangedAt: number | null;
  flash?: string;
  error?: string;
}

export function AdminPage(props: AdminProps) {
  const a = t.admin;
  return (
    <Layout title={`${a.title} · ${t.siteName}`} css={css}>
      <main>
        <header>
          <h1 class="display">{a.title}</h1>
          <div class="row" style="align-items:center">
            <a href="/">{a.back}</a>
            <form method="post" action="/admin/logout"><button class="btn secondary press" type="submit">{a.logout}</button></form>
          </div>
        </header>
        <p class="muted">{a.intro}</p>
        {props.flash ? <p class="notice" role="status">{props.flash}</p> : null}
        {props.error ? <p class="error" role="alert">{props.error}</p> : null}
        <nav aria-label={a.title}>
          <ul>
            <li><a href="#feedback">{a.sections.feedback} ({props.feedback.length})</a></li>
            <li><a href="#tags">{a.sections.tags}</a></li>
            <li><a href="#people">{a.sections.people}</a></li>
            <li><a href="#groups">{a.sections.groups}</a></li>
            <li><a href="#papers">{a.sections.papers}</a></li>
            <li><a href="#invite">{a.sections.invite}</a></li>
            <li><a href="#passwords">{a.sections.passwords}</a></li>
          </ul>
        </nav>

        <section class="card" id="feedback" aria-labelledby="feedback-h">
          <h2 id="feedback-h" class="display">{a.sections.feedback}</h2>
          {props.feedback.length === 0 ? <p class="muted">{a.noFeedback}</p> : props.feedback.map((f) => (
            <div class="item" id={`feedback-${f.id}`}>
              <p class="muted"><strong>{f.name ?? a.noName}</strong> · {formatDate(f.created_at)}</p>
              <p style="white-space:pre-line">{f.body}</p>
              <form method="post" action={`/admin/feedback/${f.id}/delete`}>
                <button class="btn secondary press" type="submit">{a.deleteFeedback}</button>
              </form>
            </div>
          ))}
        </section>

        <section class="card" id="tags" aria-labelledby="tags-h">
          <h2 id="tags-h" class="display">{a.sections.tags}</h2>
          <p class="hint">{a.mergeHint}</p>
          {TAG_KINDS.map((kind) => {
            const ofKind = props.tags.filter((x) => x.kind === kind);
            return ofKind.map((tag) => (
              <div class="item" id={`tag-${tag.id}`}>
                <h3>
                  {tag.colour_light ? <span class="dot tc" style={colourStyle(tag.colour_light, tag.colour_dark ?? tag.colour_light)} aria-hidden="true"></span> : null}
                  {tag.name} <span class="muted">· {a.kinds[kind]} · {a.papersUsed(tag.uses)}</span>
                </h3>
                <div class="row">
                  <form method="post" action={`/admin/tags/${tag.id}/rename`}>
                    <label>{a.name}<input type="text" name="name" value={tag.name} maxlength={40} required /></label>
                    <button class="btn secondary press" type="submit">{a.rename}</button>
                  </form>
                  {ofKind.length > 1 ? (
                    <form method="post" action={`/admin/tags/${tag.id}/merge`}>
                      <label>{a.mergeInto}
                        <select name="into" required>
                          <option value="">{a.mergeChoose}</option>
                          {ofKind.filter((x) => x.id !== tag.id).map((x) => <option value={String(x.id)}>{x.name}</option>)}
                        </select>
                      </label>
                      <button class="btn secondary press" type="submit">{a.merge}</button>
                    </form>
                  ) : null}
                </div>
                {kind !== 'type' ? (
                  <form method="post" action={`/admin/tags/${tag.id}/colour`} class="row">
                    <fieldset class="swatches">
                      <legend>{a.colour}</legend>
                      {TAG_PALETTE.map((c, i) => (
                        <label class="sw tc" style={colourStyle(c.light, c.dark)}>
                          <input type="radio" name="colour" value={String(i)} checked={c.light === tag.colour_light} aria-label={a.colourOption(i + 1)} />
                          <span aria-hidden="true"></span>
                        </label>
                      ))}
                    </fieldset>
                    <button class="btn secondary press" type="submit">{a.recolour}</button>
                  </form>
                ) : null}
              </div>
            ));
          })}
        </section>

        <section class="card" id="people" aria-labelledby="people-h">
          <h2 id="people-h" class="display">{a.sections.people}</h2>
          {props.people.map((p) => (
            <div class="item" id={`person-${p.id}`}>
              <h3>{p.name} <span class="muted">· {a.papersUsed(p.papers)}{p.group_id ? ` · ${props.groups.find((g) => g.id === p.group_id)?.name ?? ''}` : ''}</span></h3>
              <div class="row">
                <form method="post" action={`/admin/people/${p.id}/rename`}>
                  <label>{a.name}<input type="text" name="name" value={p.name} maxlength={40} required /></label>
                  <button class="btn secondary press" type="submit">{a.rename}</button>
                </form>
                {props.groups.length ? (
                  <form method="post" action={`/admin/people/${p.id}/group`}>
                    <label>{a.group}
                      <select name="group">
                        <option value="" selected={!p.group_id}>{a.noGroup}</option>
                        {props.groups.map((g) => <option value={String(g.id)} selected={p.group_id === g.id}>{g.name}</option>)}
                      </select>
                    </label>
                    <button class="btn secondary press" type="submit">{a.setGroup}</button>
                  </form>
                ) : null}
                {props.people.length > 1 ? (
                  <form method="post" action={`/admin/people/${p.id}/merge`}>
                    <label>{a.mergeInto}
                      <select name="into" required>
                        <option value="">{a.mergeChoose}</option>
                        {props.people.filter((x) => x.id !== p.id).map((x) => <option value={String(x.id)}>{x.name}</option>)}
                      </select>
                    </label>
                    <button class="btn secondary press" type="submit">{a.merge}</button>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
        </section>

        <section class="card" id="groups" aria-labelledby="groups-h">
          <h2 id="groups-h" class="display">{a.sections.groups}</h2>
          <form method="post" action="/admin/groups/add" class="row">
            <label>{a.addGroup}<input type="text" name="name" maxlength={60} required /></label>
            <button class="btn press" type="submit">{a.addGroupButton}</button>
          </form>
          {props.groups.length === 0 ? <p class="muted">{a.noGroups}</p> : props.groups.map((g) => (
            <div class="item" id={`group-${g.id}`}>
              <h3>{g.name} <span class="muted">· {a.members(g.members)}</span></h3>
              <div class="row">
                <form method="post" action={`/admin/groups/${g.id}/rename`}>
                  <label>{a.name}<input type="text" name="name" value={g.name} maxlength={60} required /></label>
                  <button class="btn secondary press" type="submit">{a.rename}</button>
                </form>
                <form method="post" action={`/admin/groups/${g.id}/delete`}>
                  <button class="btn secondary press" type="submit" aria-describedby={`gdel-${g.id}`}>{a.deleteGroup}</button>
                  <span class="hint" id={`gdel-${g.id}`}> {a.deleteGroupHint}</span>
                </form>
              </div>
            </div>
          ))}
        </section>

        <section class="card" id="papers" aria-labelledby="papers-h">
          <h2 id="papers-h" class="display">{a.sections.papers}</h2>
          <p class="hint">{a.commentsNote}</p>
          {props.papers.map((p) => (
            <details class="item" id={`paper-${p.id}`}>
              <summary>{p.title}</summary>
              <form method="post" action={`/admin/papers/${p.id}/edit`} style="display:flex;flex-direction:column;gap:10px">
                <label>{a.paperFields.title}<input type="text" name="title" value={p.title} maxlength={500} required /></label>
                <div class="row">
                  <label class="wide">{a.paperFields.journal}<input type="text" name="journal" value={p.journal ?? ''} maxlength={300} /></label>
                  <label>{a.paperFields.year}<input type="number" name="year" value={p.year ? String(p.year) : ''} min={1000} max={2999} /></label>
                </div>
                <label>{a.paperFields.note}<textarea name="note" maxlength={280}>{p.note ?? ''}</textarea></label>
                <div class="row"><button class="btn press" type="submit">{a.savePaper}</button> <a href={`/papers/${p.id}`}>{t.paper.details}</a></div>
              </form>
              <form method="post" action={`/admin/papers/${p.id}/delete`} class="row">
                <label style="flex-direction:row;align-items:center;gap:8px;min-height:44px">
                  <input type="checkbox" name="confirm" value="yes" required style="width:20px;height:20px" />
                  {a.deleteConfirm(p.title)}
                </label>
                <button class="btn danger press" type="submit">{a.deletePaper}</button>
              </form>
            </details>
          ))}
        </section>

        <section class="card" id="invite" aria-labelledby="invite-h">
          <h2 id="invite-h" class="display">{a.sections.invite}</h2>
          <p>{a.inviteCurrent}</p>
          <p><code>{props.inviteLink}</code></p>
          <p class="hint">{props.inviteChangedAt ? a.inviteFromAdmin(formatDate(props.inviteChangedAt)) : a.inviteFromSecret}</p>
          <form method="post" action="/admin/invite/rotate" class="row">
            <label style="flex-direction:row;align-items:center;gap:8px;min-height:44px">
              <input type="checkbox" name="confirm" value="yes" required style="width:20px;height:20px" />
              {a.rotateWarning}
            </label>
            <button class="btn danger press" type="submit">{a.rotate}</button>
          </form>
        </section>

        <section class="card" id="passwords" aria-labelledby="passwords-h">
          <h2 id="passwords-h" class="display">{a.sections.passwords}</h2>
          <ul>{a.passwordsHelp.map((line) => <li>{line}</li>)}</ul>
        </section>
      </main>
    </Layout>
  );
}
