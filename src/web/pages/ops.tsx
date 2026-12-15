import { useState } from 'react';
import { api, fmtDate, fmtDay, qs, LANG_LABEL } from '../api';
import { Badge, Card, Empty, ErrorBox, Field, Freshness, KindBadge, Loading, Notice, PageHeader, Select, useCan, useLoad, useMe } from '../components';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

// ───────────── Sources ─────────────
export function Sources() {
  const canEdit = useCan('analyst');
  const canRun = useCan('manager');
  const outlets = useLoad(() => api('GET', '/outlets'), []);
  const status = useLoad(() => api('GET', '/capture/status'), []);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [clip, setClip] = useState({ outlet_name: '', kind: 'print', title: '', url: '', published_at: '', snippet: '' });
  const [csv, setCsv] = useState('');
  const reloadAll = () => { outlets.reload(); status.reload(); };
  const act = async (fn: () => Promise<any>, ok?: (r: any) => string) => { try { const r = await fn(); setErr(null); if (ok) setInfo(ok(r)); reloadAll(); } catch (e) { setErr((e as Error).message); } };

  const editFeed = (o: any) => {
    const url = window.prompt(`RSS/Atom feed URL for ${o.name}\n(https only. Confirm the publisher allows feed use first.)`, o.feed_url ?? '');
    if (url === null) return;
    act(() => api('PATCH', `/outlets/${o.id}`, { feed_url: url || null, feed_enabled: !!url }));
  };
  const verify = (o: any) => {
    const src = window.prompt(`How did you confirm the details for ${o.name}? (e.g. "publisher website masthead, checked today")`);
    if (src) act(() => api('POST', `/outlets/${o.id}/verify`, { info_source: src }));
  };
  const setAudience = (o: any) => {
    const n = window.prompt(`Audience estimate for ${o.name} (number; leave blank to clear)`, o.audience_estimate ?? '');
    if (n === null) return;
    const src = n ? window.prompt('Source of this figure (e.g. "Comscore Jan 2026", "rate card")') : null;
    if (n && !src) return;
    act(() => api('PATCH', `/outlets/${o.id}`, { audience_estimate: n ? Math.round(+n) : null, audience_source: src, audience_as_of: n ? new Date().toISOString().slice(0, 10) : null }));
  };

  const importCsv = () => {
    // Header: outlet,kind,title,url,date,language. Parsed client-side, validated server-side.
    const lines = csv.trim().split(/\r?\n/).filter(Boolean);
    const rows = lines.map((l) => {
      const c = parseCsvLine(l);
      return { outlet_name: c[0], kind: c[1], title: c[2], url: c[3] || undefined, published_at: c[4] || undefined, language: c[5] || undefined };
    });
    if (rows[0]?.kind === 'kind') rows.shift();
    act(() => api('POST', '/articles/import', { rows }), (r) => `Imported ${r.inserted}, skipped ${r.duplicate} duplicates, rejected ${r.rejected}${r.errors.length ? ` (first problem: row ${r.errors[0].row} ${r.errors[0].reason})` : ''}.`);
  };

  return (
    <>
      <PageHeader title="Sources" description="Outlets, RSS feeds and clippings. See what was captured, what failed, and which outlets have no feed." />
      <ErrorBox message={err ?? status.error ?? outlets.error} />
      {info && <Notice role="status">{info}</Notice>}
      <Card title="Capture status" actions={canRun && <Button variant="secondary" onClick={() => act(() => api('POST', '/capture/run'), (r) => `Checked ${r.feedsAttempted} feeds: ${r.itemsNew} new items, ${r.feedsFailed} failed.`)}>Run capture now</Button>}>
        {status.error ? <ErrorBox message={status.error} /> : status.loading || !status.data ? <Loading /> : (
          <>
            <p className="small muted">{status.data.note} {status.data.outlets_without_feed} outlets have no feed.</p>
            {status.data.feeds.length === 0 ? <Empty>No feeds configured yet. Use “Set feed” on an outlet below.</Empty> : (
              <Table>
                <TableHeader><TableRow><TableHead>Outlet</TableHead><TableHead>Health</TableHead><TableHead>Last success</TableHead><TableHead>Last error</TableHead></TableRow></TableHeader>
                <TableBody>{status.data.feeds.map((f: any) => (
                  <TableRow key={f.id}><TableCell>{f.name}</TableCell><TableCell><Badge tone={f.health === 'ok' ? 'ok' : f.health === 'failing' ? 'bad' : f.health === 'degraded' ? 'warn' : ''}>{f.health}</Badge></TableCell><TableCell>{fmtDate(f.feed_last_success_at)}</TableCell><TableCell className="small">{f.feed_last_error ?? '—'}</TableCell></TableRow>
                ))}</TableBody>
              </Table>
            )}
          </>
        )}
      </Card>

      <Card title="Outlets">
        <p className="small muted">The starter list contains names and websites only. Nothing is marked verified until someone confirms it and records how. Audience figures are optional and feed only the clearly labelled <em>estimated</em> measure in reports.</p>
        {outlets.error ? <ErrorBox message={outlets.error} /> : outlets.loading || !outlets.data ? <Loading /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Outlet</TableHead><TableHead>Channel</TableHead><TableHead>Languages</TableHead><TableHead>Details</TableHead><TableHead>Feed</TableHead><TableHead>Audience (est.)</TableHead>{canEdit && <TableHead />}</TableRow></TableHeader>
            <TableBody>{outlets.data.outlets.map((o: any) => (
              <TableRow key={o.id}>
                <TableCell>{o.website ? <a href={o.website} target="_blank" rel="noopener noreferrer">{o.name}</a> : o.name}<div className="small muted">{o.article_count} articles · {o.contact_count} contacts</div></TableCell>
                <TableCell><KindBadge k={o.kind} /></TableCell>
                <TableCell className="small">{o.languages.map((l: string) => LANG_LABEL[l]).join(', ') || '—'}</TableCell>
                <TableCell><Freshness f={o.freshness} at={o.info_verified_at} /><div className="small muted">{o.info_source}</div></TableCell>
                <TableCell className="small">{o.feed_url ? (o.feed_enabled ? 'Capturing' : 'Paused') : 'No feed'}</TableCell>
                <TableCell className="small">{o.audience_estimate ? <>{o.audience_estimate.toLocaleString('en-MY')}<div className="muted">{o.audience_source}</div></> : '—'}</TableCell>
                {canEdit && <TableCell><div className="row">
                  <Button variant="secondary" onClick={() => editFeed(o)}>{o.feed_url ? 'Edit feed' : 'Set feed'}</Button>
                  <Button variant="secondary" onClick={() => verify(o)}>Verify</Button>
                  <Button variant="secondary" onClick={() => setAudience(o)}>Audience</Button>
                </div></TableCell>}
              </TableRow>))}</TableBody>
          </Table>
        )}
      </Card>

      {canEdit && (
        <>
          <Card title="Add a clipping (print, broadcast, or anything without a feed)">
            <form className="stack" onSubmit={(e) => { e.preventDefault(); act(() => api('POST', '/articles', { ...clip, url: clip.url || undefined, published_at: clip.published_at ? new Date(clip.published_at).toISOString() : undefined, snippet: clip.snippet || undefined }), (r) => r.status === 'duplicate' ? 'Already captured.' : 'Clipping added.'); setClip({ ...clip, title: '', url: '', snippet: '' }); }}>
              <div className="row">
                <Field id="co" label="Outlet name"><Input id="co" required list="outlet-names" value={clip.outlet_name} onChange={(e) => setClip({ ...clip, outlet_name: e.target.value })} /></Field>
                <datalist id="outlet-names">{outlets.data?.outlets.map((o: any) => <option key={o.id} value={o.name} />)}</datalist>
                <Field id="ck" label="Channel"><Select id="ck" value={clip.kind} onChange={(v) => setClip({ ...clip, kind: v })} options={['print', 'broadcast', 'online', 'blog', 'social', 'wire'].map((k) => ({ value: k, label: k }))} /></Field>
                <Field id="cd" label="Date"><Input id="cd" type="datetime-local" value={clip.published_at} onChange={(e) => setClip({ ...clip, published_at: e.target.value })} /></Field>
              </div>
              <Field id="ct" label="Headline / segment title"><Input id="ct" required minLength={3} value={clip.title} onChange={(e) => setClip({ ...clip, title: e.target.value })} /></Field>
              <div className="row">
                <Field id="cu" label="URL (optional)"><Input id="cu" type="url" value={clip.url} onChange={(e) => setClip({ ...clip, url: e.target.value })} /></Field>
                <Field id="cs" label="Short excerpt (optional)"><Input id="cs" value={clip.snippet} onChange={(e) => setClip({ ...clip, snippet: e.target.value })} /></Field>
              </div>
              <Button>Add clipping</Button>
            </form>
          </Card>
          <Card title="Import clippings from CSV">
            <p className="small muted">One per line: <code>outlet,channel,title,url,date,language</code> (url, date, language optional; language is ms/en/zh/ta). Up to 500 rows. Titles containing commas must be quoted.</p>
            <Textarea aria-label="CSV rows" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'Berita Harian,print,"Harga minyak naik, rakyat tertekan",,2026-06-01,ms'} />
            <Button variant="secondary" onClick={importCsv} disabled={!csv.trim()}>Import</Button>
          </Card>
        </>
      )}
    </>
  );
}

function parseCsvLine(l: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

// ───────────── Contacts ─────────────
export function Contacts() {
  const canManage = useCan('manager');
  const [q, setQ] = useState(''); const [beat, setBeat] = useState(''); const [lang, setLang] = useState(''); const [fresh, setFresh] = useState('');
  const list = useLoad(() => api('GET', '/contacts' + qs({ q, beat, lang, freshness: fresh })), [q, beat, lang, fresh]);
  const outlets = useLoad(() => api('GET', '/outlets'), []);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const blank = { name: '', outlet_id: '', title: '', beats: '', languages: [] as string[], location: '', email: '', phone: '', source_note: '', source_url: '' };
  const [f, setF] = useState(blank);
  const act = async (fn: () => Promise<any>) => { try { await fn(); setErr(null); list.reload(); if (open) show(open); } catch (e) { setErr((e as Error).message); } };
  const show = async (id: string) => { setOpen(id); try { setDetail(await api('GET', `/contacts/${id}`)); } catch (e) { setErr((e as Error).message); } };

  return (
    <>
      <PageHeader title="Media contacts" description="Outlet contacts with provenance and verification dates. Personal data stays inside your workspace." />
      <Notice>{list.data?.disclaimer ?? 'Only what your team has entered.'} Contact details are personal data: record where each came from and keep it up to date.</Notice>
      <ErrorBox message={err ?? list.error} />
      <div className="card row">
        <Field id="cq" label="Name, title or outlet"><Input id="cq" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        <Field id="cb" label="Beat"><Input id="cb" value={beat} onChange={(e) => setBeat(e.target.value)} placeholder="e.g. property, 科技" /></Field>
        <Field id="cl" label="Language"><Select id="cl" value={lang} onChange={setLang} options={[{ value: '', label: 'Any' }, ...['ms', 'en', 'zh', 'ta'].map((l) => ({ value: l, label: LANG_LABEL[l] }))]} /></Field>
        <Field id="cf" label="Verification"><Select id="cf" value={fresh} onChange={setFresh} options={[{ value: '', label: 'Any' }, { value: 'current', label: 'Verified ≤90 days' }, { value: 'aging', label: '91–180 days' }, { value: 'stale', label: 'Over 180 days' }, { value: 'unverified', label: 'Never verified' }]} /></Field>
        {canManage && <Button asChild variant="secondary"><a href="/api/contacts/export.csv">Export CSV</a></Button>}
      </div>
      <Card title={list.data ? `${list.data.total} contacts` : 'Contacts'}>
        {list.loading ? <Loading /> : !list.data?.contacts?.length ? <Empty>No contacts match. Add the first below, with its source.</Empty> : (
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Outlet</TableHead><TableHead>Beats</TableHead><TableHead>Languages</TableHead><TableHead>Source & verification</TableHead><TableHead>Last contact</TableHead></TableRow></TableHeader>
            <TableBody>{list.data.contacts.map((c: any) => (
              <TableRow key={c.id}>
                <TableCell><Button variant="link" className="h-auto p-0" onClick={() => show(c.id)}>{c.name}</Button>{c.do_not_contact && <> <Badge tone="bad">Do not contact</Badge></>}<div className="small muted">{c.title}</div></TableCell>
                <TableCell>{c.outlet_name ?? '—'}</TableCell>
                <TableCell className="small">{c.beats.join(', ') || '—'}</TableCell>
                <TableCell className="small">{c.languages.map((l: string) => LANG_LABEL[l]).join(', ') || '—'}</TableCell>
                <TableCell><Freshness f={c.freshness} at={c.verified_at} /><div className="small muted">Source: {c.source_note}</div></TableCell>
                <TableCell className="small">{c.last_contacted_at ? fmtDay(c.last_contacted_at) : 'Never'}</TableCell>
              </TableRow>))}</TableBody>
          </Table>
        )}
      </Card>

      {detail && (
        <Card title={detail.contact.name} actions={<Button variant="secondary" onClick={() => { setOpen(null); setDetail(null); }}>Close</Button>}>
          <p className="small">{detail.contact.email ?? 'no email'} · {detail.contact.phone ?? 'no phone'} · {detail.contact.location ?? 'location unknown'}</p>
          <div className="row">
            <Button variant="secondary" onClick={() => { const s = window.prompt('How did you confirm these details just now? (e.g. "confirmed by phone with the desk")'); if (s) act(() => api('POST', `/contacts/${detail.contact.id}/verify`, { source_note: s })); }}>Mark verified today</Button>
            <Button variant="secondary" onClick={() => { const t = window.prompt('Type (email, call, meeting, message, event, note)', 'email'); const s = t && window.prompt('Summary'); if (t && s) act(() => api('POST', `/contacts/${detail.contact.id}/interactions`, { type: t, summary: s })); }}>Log interaction</Button>
            {canManage && <Button variant="destructive" onClick={() => window.confirm('Delete this contact?') && act(async () => { await api('DELETE', `/contacts/${detail.contact.id}`); setOpen(null); setDetail(null); })}>Delete</Button>}
          </div>
          <h3>History</h3>
          {detail.interactions.length === 0 ? <p className="muted small">No interactions logged.</p> : detail.interactions.map((i: any) => <div key={i.id} className="small story"><Badge>{i.type}</Badge> {i.summary} <span className="muted">· {i.by} · {fmtDate(i.at)}</span></div>)}
        </Card>
      )}

      <Card title="Add a contact">
        <form className="stack" onSubmit={(e) => { e.preventDefault(); act(async () => { await api('POST', '/contacts', { name: f.name, outlet_id: f.outlet_id || null, title: f.title || null, beats: f.beats.split(',').map((s) => s.trim()).filter(Boolean), languages: f.languages, location: f.location || null, email: f.email || null, phone: f.phone || null, source_note: f.source_note, source_url: f.source_url || null }); setF(blank); }); }}>
          <div className="row">
            <Field id="nn" label="Name"><Input id="nn" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field id="no" label="Outlet"><Select id="no" value={f.outlet_id} onChange={(v) => setF({ ...f, outlet_id: v })} options={[{ value: '', label: 'Freelance / none' }, ...(outlets.data?.outlets ?? []).map((o: any) => ({ value: o.id, label: o.name }))]} /></Field>
            <Field id="nt" label="Title"><Input id="nt" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field id="nb" label="Beats (comma-separated)"><Input id="nb" value={f.beats} onChange={(e) => setF({ ...f, beats: e.target.value })} /></Field>
            <Field id="nl" label="Location"><Input id="nl" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
            <div className="field"><Label className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Languages</Label><div className="flex flex-wrap gap-s2">{['ms', 'en', 'zh', 'ta'].map((l) => <Button size="sm" variant={f.languages.includes(l) ? 'default' : 'outline'} className="rounded-full" type="button" key={l} aria-pressed={f.languages.includes(l)} onClick={() => setF({ ...f, languages: f.languages.includes(l) ? f.languages.filter((x) => x !== l) : [...f.languages, l] })}>{LANG_LABEL[l]}</Button>)}</div></div>
          </div>
          <div className="row">
            <Field id="ne" label="Email"><Input id="ne" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field id="np" label="Phone"><Input id="np" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          </div>
          <div className="row">
            <Field id="ns" label="Where did this information come from? (required)"><Input id="ns" required minLength={3} value={f.source_note} onChange={(e) => setF({ ...f, source_note: e.target.value })} placeholder="e.g. outlet masthead; introduced at event; byline" /></Field>
            <Field id="nu" label="Source link (optional)"><Input id="nu" type="url" value={f.source_url} onChange={(e) => setF({ ...f, source_url: e.target.value })} /></Field>
          </div>
          <p className="small muted">Saved as <strong>never verified</strong>. Use “Mark verified” only after you actually confirm the details.</p>
          <Button>Add contact</Button>
        </form>
      </Card>
    </>
  );
}

// ───────────── Setup: entities, team, workspace, audit ─────────────
export function Setup() {
  const { me, reload } = useMe();
  const canEdit = useCan('analyst'); const isOwner = useCan('owner'); const isMgr = useCan('manager');
  const ents = useLoad(() => api('GET', '/entities'), []);
  const members = useLoad(() => api('GET', '/workspace/members'), []);
  const audit = useLoad(() => (isMgr ? api('GET', '/audit?limit=100') : Promise.resolve({ entries: [] })), [isMgr]);
  const [err, setErr] = useState<string | null>(null);
  const [e, setE] = useState({ name: '', type: 'brand', aliases: '', excludes: '' });
  const [m, setM] = useState({ email: '', name: '', role: 'analyst', password: '' });
  const [hook, setHook] = useState({ url: '', secret: '' });
  const keys = useLoad(() => (isOwner ? api('GET', '/workspace/api-keys') : Promise.resolve({ keys: [] })), [isOwner]);
  const [lim, setLim] = useState(String(me.workspace.ai_daily_limit));
  const [kf, setKf] = useState({ name: '', role: 'viewer' });
  const [newKey, setNewKey] = useState<string | null>(null);
  const act = async (fn: () => Promise<any>) => { try { await fn(); setErr(null); ents.reload(); members.reload(); audit.reload(); keys.reload(); reload(); } catch (x) { setErr((x as Error).message); } };
  const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

  return (
    <>
      <PageHeader title="Setup" description="Brands, team, roles, AI limits, webhooks, retention and the audit trail." />
      <ErrorBox message={err ?? ents.error ?? members.error ?? audit.error} />
      <Card title="Brands, competitors, spokespeople and topics">
        <p className="small muted">Give each entity every name people use for it: Bahasa Malaysia, English, Chinese, abbreviations. Reports use these for share of voice. <em>Excluded terms</em> remove look-alikes.</p>
        {ents.data?.entities.length ? <Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Also matched as</TableHead><TableHead>Excluding</TableHead><TableHead /></TableRow></TableHeader><TableBody>
          {ents.data.entities.map((x: any) => <TableRow key={x.id}><TableCell>{x.name}</TableCell><TableCell><Badge>{x.type}</Badge></TableCell><TableCell className="small">{x.aliases.join(', ') || '—'}</TableCell><TableCell className="small">{x.excludes.join(', ') || '—'}</TableCell><TableCell>{isMgr && <Button variant="destructive" onClick={() => window.confirm(`Delete ${x.name}?`) && act(() => api('DELETE', `/entities/${x.id}`))}>Delete</Button>}</TableCell></TableRow>)}
        </TableBody></Table> : <Empty>No entities yet.</Empty>}
        {canEdit && (
          <form className="stack" style={{ marginTop: 16 }} onSubmit={(ev) => { ev.preventDefault(); act(async () => { await api('POST', '/entities', { name: e.name, type: e.type, aliases: list(e.aliases), excludes: list(e.excludes) }); setE({ name: '', type: 'brand', aliases: '', excludes: '' }); }); }}>
            <div className="row">
              <Field id="en" label="Name"><Input id="en" required value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} /></Field>
              <Field id="et" label="Type"><Select id="et" value={e.type} onChange={(v) => setE({ ...e, type: v })} options={['brand', 'competitor', 'spokesperson', 'topic'].map((t) => ({ value: t, label: t }))} /></Field>
            </div>
            <div className="row">
              <Field id="ea" label="Other names (comma-separated; e.g. 国油, Petroliam Nasional)"><Input id="ea" value={e.aliases} onChange={(x) => setE({ ...e, aliases: x.target.value })} /></Field>
              <Field id="ex" label="Excluded terms (comma-separated)"><Input id="ex" value={e.excludes} onChange={(x) => setE({ ...e, excludes: x.target.value })} /></Field>
            </div>
            <Button>Add entity</Button>
          </form>
        )}
      </Card>

      <Card title="Team">
        <Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead /></TableRow></TableHeader><TableBody>
          {members.data?.members.map((x: any) => <TableRow key={x.id}><TableCell>{x.name}</TableCell><TableCell>{x.email}</TableCell><TableCell><Badge>{x.role}</Badge></TableCell><TableCell>{isOwner && x.id !== me.user.id && <Button variant="destructive" onClick={() => window.confirm(`Remove ${x.name}?`) && act(() => api('DELETE', `/workspace/members/${x.id}`))}>Remove</Button>}</TableCell></TableRow>)}
        </TableBody></Table>
        <p className="small muted">Viewers (e.g. client staff) can read coverage and reports but not contacts. Analysts edit coverage, contacts and tasks. Managers manage alert rules, approvals and publishing. Owners manage the team and settings.</p>
        {isOwner && (
          <form className="stack" onSubmit={(ev) => { ev.preventDefault(); act(async () => { await api('POST', '/workspace/members', { ...m, password: m.password || undefined }); setM({ email: '', name: '', role: 'analyst', password: '' }); }); }}>
            <div className="row">
              <Field id="me" label="Email"><Input id="me" type="email" required value={m.email} onChange={(x) => setM({ ...m, email: x.target.value })} /></Field>
              <Field id="mn" label="Name"><Input id="mn" required value={m.name} onChange={(x) => setM({ ...m, name: x.target.value })} /></Field>
              <Field id="mr" label="Role"><Select id="mr" value={m.role} onChange={(v) => setM({ ...m, role: v })} options={['viewer', 'analyst', 'manager', 'owner'].map((r) => ({ value: r, label: r }))} /></Field>
              <Field id="mp" label="Initial password (new users)"><Input id="mp" type="password" minLength={10} value={m.password} onChange={(x) => setM({ ...m, password: x.target.value })} /></Field>
            </div>
            <Button>Add or update member</Button>
          </form>
        )}
      </Card>

      {isOwner && (
        <Card title="Workspace settings">
          <div className="flex items-center gap-2"><Checkbox id="ras" checked={me.workspace.require_approval_to_share} onCheckedChange={(v) => act(() => api('PATCH', '/workspace/settings', { require_approval_to_share: !!v }))} /><Label htmlFor="ras" className="text-sm font-normal">Require an approved report before sharing a client link</Label></div>
          <form className="stack" style={{ marginTop: 12 }} onSubmit={(ev) => { ev.preventDefault(); act(() => api('PATCH', '/workspace/settings', { alert_webhook_url: hook.url || null, alert_webhook_secret: hook.secret || undefined })); }}>
            <p className="small muted">Alert webhook {me.workspace.webhook_configured ? '(configured)' : '(not set)'}: https only. Requests carry an <code>x-veer-signature</code> HMAC-SHA256 header when a secret is set.</p>
            <div className="row">
              <Field id="hu" label="Webhook URL"><Input id="hu" type="url" value={hook.url} onChange={(x) => setHook({ ...hook, url: x.target.value })} /></Field>
              <Field id="hs" label="Signing secret (16+ chars)"><Input id="hs" type="password" minLength={16} value={hook.secret} onChange={(x) => setHook({ ...hook, secret: x.target.value })} /></Field>
            </div>
            <Button variant="secondary">Save webhook</Button>
          </form>
          <h3>AI (Workers AI)</h3>
          <p className="small muted">When on, headlines and short excerpts of captured articles are sent to Cloudflare Workers AI to suggest sentiment, translate headlines, and find duplicate stories. Article bodies are never stored or sent. Confirm Cloudflare's current data-handling terms and your clients' contracts before enabling. Output is labelled AI and needs human acceptance.</p>
          <div className="flex items-center gap-2"><Checkbox id="aion" checked={me.workspace.ai_enabled} onCheckedChange={(v) => act(() => api('PATCH', '/workspace/settings', { ai_enabled: !!v }))} /><Label htmlFor="aion" className="text-sm font-normal">Enable AI features for this workspace</Label></div>
          <form className="row" style={{ marginTop: 8 }} onSubmit={(ev) => { ev.preventDefault(); act(() => api('PATCH', '/workspace/settings', { ai_daily_limit: +lim })); }}>
            <Field id="lim" label={`Daily AI budget in units (currently ${me.workspace.ai_daily_limit}; about 3 units per article)`}><Input id="lim" type="number" min={0} value={lim} onChange={(x) => setLim(x.target.value)} /></Field><Button variant="secondary" style={{ alignSelf: 'end' }}>Save budget</Button>
          </form>
          <h3>Data retention</h3>
          <p className="small muted">Deletes captured articles older than the chosen age (nightly cron). Frozen report snapshots are kept. Currently: {me.workspace.retention_days ? `${me.workspace.retention_days} days` : 'keep forever'}.</p>
          <div className="row"><Select aria-label="Retention" className="w-auto" value={me.workspace.retention_days != null ? String(me.workspace.retention_days) : ''} onChange={(v) => act(() => api('PATCH', '/workspace/settings', { retention_days: v ? +v : null }))} options={[{ value: '', label: 'Keep forever' }, { value: '90', label: '90 days' }, { value: '365', label: '1 year' }, { value: '730', label: '2 years' }, { value: '1825', label: '5 years' }]} /></div>
          <h3>Sample data</h3>
          <p className="small muted">Loads clearly labelled synthetic coverage from fictional outlets, for trying the product out. It is flagged in search and in any report that includes it.</p>
          <div className="row"><Button variant="secondary" onClick={() => act(() => api('POST', '/demo/load'))}>Load sample data</Button><Button variant="destructive" onClick={() => act(() => api('DELETE', '/demo'))}>Remove sample data</Button></div>
        </Card>
      )}

      {isOwner && (
        <Card title="API keys">
          <p className="small muted">For integrations and BI tools: send <code>Authorization: Bearer &lt;key&gt;</code> to the same <code>/api</code> endpoints. A key acts with the role you choose (never owner), is rate-limited to 300 requests/minute, and appears by name in the audit trail.</p>
          {newKey && <Notice role="status">Copy this key now; it will not be shown again:<br /><code>{newKey}</code></Notice>}
          <Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Key</TableHead><TableHead>Role</TableHead><TableHead>Last used</TableHead><TableHead /></TableRow></TableHeader><TableBody>
            {keys.data?.keys.map((k: any) => <TableRow key={k.id}><TableCell>{k.name}</TableCell><TableCell><code>{k.prefix}…</code></TableCell><TableCell>{k.role ?? '—'}</TableCell><TableCell className="small">{k.revoked_at ? <Badge tone="bad">revoked</Badge> : fmtDate(k.last_used_at)}</TableCell><TableCell>{!k.revoked_at && <Button variant="destructive" onClick={() => window.confirm(`Revoke ${k.name}?`) && act(() => api('DELETE', `/workspace/api-keys/${k.id}`))}>Revoke</Button>}</TableCell></TableRow>)}
          </TableBody></Table>
          <form className="row" onSubmit={(ev) => { ev.preventDefault(); act(async () => { const r = await api('POST', '/workspace/api-keys', kf); setNewKey(r.key); setKf({ name: '', role: 'viewer' }); }); }}>
            <Field id="kn" label="Key name"><Input id="kn" required value={kf.name} onChange={(x) => setKf({ ...kf, name: x.target.value })} /></Field>
            <Field id="kr" label="Role"><Select id="kr" value={kf.role} onChange={(v) => setKf({ ...kf, role: v })} options={['viewer', 'analyst', 'manager'].map((r) => ({ value: r, label: r }))} /></Field>
            <Button variant="secondary" style={{ alignSelf: 'end' }}>Create key</Button>
          </form>
        </Card>
      )}

      {isMgr && (
        <Card title="Audit trail (latest 100)" actions={<Button asChild variant="secondary"><a href="/api/audit/export.csv">Export full log (CSV)</a></Button>}>
          <Table><TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead>Detail</TableHead></TableRow></TableHeader><TableBody>
            {audit.data?.entries.map((x: any) => <TableRow key={x.id}><TableCell className="small">{fmtDate(x.at)}</TableCell><TableCell>{x.actor}</TableCell><TableCell><code>{x.action}</code></TableCell><TableCell className="small muted">{Object.keys(x.detail).length ? JSON.stringify(x.detail).slice(0, 200) : ''}</TableCell></TableRow>)}
          </TableBody></Table>
        </Card>
      )}
    </>
  );
}
