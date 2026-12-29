import type { Context, Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { t } from '../strings.ts';
import { allPapers, getPaper, listPeople, listTags, paperComments, paperHistory, type Paper } from '../db/queries.ts';
import { getCookie } from 'hono/cookie';
import { COOKIE_NAMES, verifySessionValue } from '../auth/session.ts';
import { checkForm, readForm, type CheckOptions, type FormBody, type ShareForm } from '../share/form.ts';
import { COMMENT_MAX, addComment, editPaper } from '../share/save.ts';
import { PaperPage } from '../pages/share.tsx';
import { matchesQuery, searchText } from '../lib/search.ts';
import { toBibtex, toRis, toRss } from './export.ts';
import { stringsEqual } from '../lib/bytes.ts';
import { clientIp, isLimited, recordFailure } from '../auth/ratelimit.ts';
import { authorLine } from '../lookup/types.ts';

const messages: CheckOptions['messages'] = {
  person: t.share.errors.person,
  personTooLong: t.share.errors.personTooLong,
  personTaken: t.share.errors.personTaken,
  topic: t.share.errors.topic,
  note: t.share.errors.note,
  title: t.share.errors.title,
  tagTooLong: t.share.errors.tagTooLong,
};

/** How many papers an RSS feed lists. */
export const RSS_ITEMS = 50;

function paperId(c: Context<AppEnv>): number | null {
  const id = Number(c.req.param('id'));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The papers the feed shows for ?tag=<id>&q=<words> (the same rules as public/feed.js). */
export function filterPapers<P extends Paper>(papers: P[], tag: string | undefined, q: string | undefined): P[] {
  // "g<id>": papers shared by someone in that research group.
  const groupId = tag?.startsWith('g') ? Number(tag.slice(1)) : NaN;
  // "p<id>": papers shared by that person.
  const personId = tag?.startsWith('p') ? Number(tag.slice(1)) : NaN;
  const tagId = Number(tag);
  return papers.filter(
    (p) =>
      (!tag || tag === 'all' || (Number.isInteger(groupId) ? p.added_by_group_id === groupId : Number.isInteger(personId) ? p.added_by === personId : p.tags.some((x) => x.id === tagId))) &&
      (!q || matchesQuery(searchText(p), q)),
  );
}

function download(c: Context<AppEnv>, body: string, name: string) {
  return c.body(body, 200, {
    // Plain text with a file name: reference managers recognise .ris and .bib by the extension.
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}"`,
  });
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

type PageProps = Parameters<typeof PaperPage>[0];

async function paperPage(
  c: Context<AppEnv>,
  paper: Paper,
  extra: { form?: ShareForm; errors?: Record<string, string>; suggestions?: PageProps['suggestions']; flash?: string; me?: number; commentForm?: PageProps['commentForm']; commentErrors?: PageProps['commentErrors'] } = {},
  status: 200 | 422 = 200,
) {
  const [people, tags, history, comments, isAdmin] = await Promise.all([
    listPeople(c.env.DB),
    listTags(c.env.DB),
    paperHistory(c.env.DB, paper.id),
    paperComments(c.env.DB, paper.id),
    verifySessionValue(c.env, 'admin', getCookie(c, COOKIE_NAMES.admin)),
  ]);
  const form: ShareForm = extra.form ?? {
    doi: null, pmid: null, title: '', person: '', newPerson: '',
    tagIds: paper.tags.map((x) => x.id), newNames: { topic: '', method: '', type: '' }, confirmed: [], note: paper.note ?? '',
  };
  return c.html(
    <PaperPage paper={paper} history={history} form={form} people={people} tags={tags} errors={extra.errors} suggestions={extra.suggestions}
      flash={extra.flash} me={extra.me} comments={comments} commentForm={extra.commentForm} commentErrors={extra.commentErrors} isAdmin={isAdmin} />,
    status,
  );
}

export function extrasRoutes(app: Hono<AppEnv>): void {
  // --- One paper: details, edit, history ---------------------------------------------------
  app.get('/papers/:id', async (c) => {
    const id = paperId(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    if (!paper) return c.text(t.errors.notFound, 404);
    const updated = c.req.query('updated');
    const me = Number(c.req.query('me'));
    const looked = c.req.query('looked');
    const flash =
      c.req.query('commented') !== undefined ? t.paper.commentPosted
      : c.req.query('commentDeleted') !== undefined ? t.paper.commentDeleted
      : looked !== undefined ? t.paper.lookedUp(Number(looked))
      : updated === undefined ? undefined
      : updated === '0' ? t.share.nothingChanged : t.share.updated;
    return paperPage(c, paper, { flash, me: Number.isInteger(me) && me > 0 ? me : undefined });
  });

  app.post('/papers/:id/edit', async (c) => {
    const id = paperId(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    if (!paper) return c.text(t.errors.notFound, 404);
    const form = readForm((await c.req.parseBody({ all: true })) as FormBody);
    const [people, tags] = await Promise.all([listPeople(c.env.DB), listTags(c.env.DB)]);
    const checked = checkForm(form, { people, tags, requireTopic: true, requireTitle: false, messages });
    if (!checked.ok) return paperPage(c, paper, { form, errors: checked.errors, suggestions: checked.suggestions }, 422);
    const changes = await editPaper(c.env.DB, paper.id, checked.plan, paper.note, paper.tags);
    const who = 'id' in checked.plan.person
      ? checked.plan.person.id
      : (await listPeople(c.env.DB)).find((p) => p.name === (checked.plan.person as { newName: string }).newName)?.id;
    return c.redirect(`/papers/${paper.id}?updated=${changes}${who ? `&me=${who}` : ''}`, 303);
  });

  app.post('/papers/:id/comments', async (c) => {
    const id = paperId(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    if (!paper) return c.text(t.errors.notFound, 404);
    const parsed = (await c.req.parseBody({ all: true })) as FormBody;
    const form = readForm(parsed);
    const raw = Array.isArray(parsed.body) ? parsed.body[0] : parsed.body;
    const body = (typeof raw === 'string' ? raw : '').replace(/\r\n?/g, '\n').trim();
    const people = await listPeople(c.env.DB);
    // checkForm with no tags checks only the name.
    const checked = checkForm({ ...form, tagIds: [], newNames: { topic: '', method: '', type: '' }, note: '' }, { people, tags: [], requireTopic: false, requireTitle: false, messages });
    const errors: { person?: string; body?: string } = {};
    if (!checked.ok && checked.errors.person) errors.person = checked.errors.person;
    if (!body) errors.body = t.paper.commentEmpty;
    else if (body.length > COMMENT_MAX) errors.body = t.paper.commentTooLong;
    if (!checked.ok || errors.person || errors.body) {
      return paperPage(c, paper, { commentForm: { person: form.person, newPerson: form.newPerson, body }, commentErrors: errors }, 422);
    }
    await addComment(c.env.DB, paper.id, checked.plan.person, body);
    const who = 'id' in checked.plan.person
      ? checked.plan.person.id
      : (await listPeople(c.env.DB)).find((p) => p.name === (checked.plan.person as { newName: string }).newName)?.id;
    return c.redirect(`/papers/${paper.id}?commented=1${who ? `&me=${who}` : ''}#comments`, 303);
  });

  // --- Export --------------------------------------------------------------------------------
  app.get('/papers/:id/export.ris', async (c) => {
    const id = paperId(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    return paper ? download(c, toRis([paper]), `phd-corner-${paper.id}.ris`) : c.text(t.errors.notFound, 404);
  });
  app.get('/papers/:id/export.bib', async (c) => {
    const id = paperId(c);
    const paper = id ? await getPaper(c.env.DB, id) : null;
    return paper ? download(c, toBibtex([paper]), `phd-corner-${paper.id}.bib`) : c.text(t.errors.notFound, 404);
  });
  app.get('/export.ris', async (c) => {
    const papers = filterPapers(await allPapers(c.env.DB), c.req.query('tag'), c.req.query('q'));
    return download(c, toRis(papers), `phd-corner-${today()}.ris`);
  });
  app.get('/export.bib', async (c) => {
    const papers = filterPapers(await allPapers(c.env.DB), c.req.query('tag'), c.req.query('q'));
    return download(c, toBibtex(papers), `phd-corner-${today()}.bib`);
  });

  // --- RSS (public path: the secret feed token in the address is the key) -------------------
  app.get('/rss/:token', async (c) => {
    const ip = clientIp(c.req.raw);
    if (await isLimited(c.env.DB, ip, 'feed')) return c.text(t.login.tooManyAttempts, 429);
    const expected = c.env.FEED_TOKEN ?? '';
    if (!(expected.length >= 32 && (await stringsEqual(c.req.param('token'), expected)))) {
      await recordFailure(c.env.DB, ip, 'feed');
      return c.text(t.errors.notFound, 404);
    }
    const tagParam = c.req.query('tag');
    const tags = await listTags(c.env.DB);
    const tag = tagParam ? tags.find((x) => String(x.id) === tagParam) : undefined;
    if (tagParam && !tag) return c.text(t.errors.notFound, 404);
    const papers = filterPapers(await allPapers(c.env.DB), tag ? String(tag.id) : undefined, undefined).slice(0, RSS_ITEMS);
    const origin = new URL(c.req.url).origin;
    const xml = toRss(
      {
        title: tag ? t.rss.titleTag(tag.name) : t.rss.title,
        link: `${origin}/${tag ? `?tag=${tag.id}` : ''}`,
        description: t.rss.description,
        describe: (p) =>
          [
            [authorLine(p.authors, t.paper.etAl), p.journal, p.year].filter(Boolean).join(' · '),
            p.note ? t.rss.note(p.note) : '',
            p.added_by_name ? t.rss.sharedBy(p.added_by_name) : '',
          ].filter(Boolean).join('\n'),
      },
      papers,
    );
    return c.body(xml, 200, { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'private, max-age=600' });
  });
}
