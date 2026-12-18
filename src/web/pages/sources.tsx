import { useState } from 'react';
import { api, fmtDate, LANG_LABEL, SOURCE_TYPE_LABEL, SOURCE_TYPES } from '../api';
import { Badge, Card, Empty, ErrorBox, Field, Freshness, KindBadge, Loading, Notice, PageHeader, Select, SourceTypeBadge, useCan, useLoad } from '../components';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

const TYPE_LABEL: Record<string, string> = { rss: 'RSS feed', sitemap: 'Sitemap', page: 'Public page' };
const HEALTH_LABEL: Record<string, string> = { ok: 'Live', degraded: 'Degraded', failing: 'Failing', paused: 'Paused', pending: 'Waiting for first capture', none: 'No source' };
const healthTone = (h: string) => (h === 'ok' ? 'ok' : h === 'degraded' ? 'warn' : h === 'failing' ? 'bad' : '');
const healthLabel = (f: any) => (f.health === 'degraded' && f.stale ? 'Stale' : HEALTH_LABEL[f.health] ?? f.health);

export function Sources() {
  const canEdit = useCan('analyst');
  const canRun = useCan('manager');
  const outlets = useLoad(() => api('GET', '/outlets'), []);
  const status = useLoad(() => api('GET', '/capture/status'), []);
  const catalog = useLoad(() => api('GET', '/sources/catalog'), []);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [clip, setClip] = useState({ outlet_name: '', kind: 'print', source_type: 'news', title: '', url: '', published_at: '', snippet: '', author: '' });
  const [socialUrl, setSocialUrl] = useState('');
  const [socialBusy, setSocialBusy] = useState(false);
  const [csv, setCsv] = useState('');

  // One-step live source form
  const [url, setUrl] = useState('');
  const [pickedName, setPickedName] = useState('');
  const [disc, setDisc] = useState<any>(null);
  const [chosen, setChosen] = useState('');
  const [srcName, setSrcName] = useState('');

  const reloadAll = () => { outlets.reload(); status.reload(); catalog.reload(); };
  const act = async (fn: () => Promise<any>, ok?: (r: any) => string) => {
    try { const r = await fn(); setErr(null); if (ok) setInfo(ok(r)); reloadAll(); } catch (e) { setErr((e as Error).message); }
  };

  const findSources = async (input?: string) => {
    const target = (input ?? url).trim();
    if (!target) return;
    setErr(null); setInfo(null); setBusy('discover'); setDisc(null); setChosen('');
    try {
      const r = await api('POST', '/sources/discover', { url: target });
      setDisc(r);
      setSrcName(r.suggested_name ?? '');
      if (r.sources?.length) setChosen(`${r.sources[0].type}|${r.sources[0].url}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally { setBusy(null); }
  };

  const pickCatalog = (val: string) => {
    setPickedName(val);
    const o = catalog.data?.outlets.find((x: any) => x.name === val);
    if (!o) return;
    if (o.website) { setUrl(o.website); void findSources(o.website); }
    else { setUrl(''); setDisc(null); setInfo(`${o.name} has no website on the starter list. Paste its website or feed address, then click “Find sources”.`); }
  };

  const startForOutlet = (o: any) => {
    document.getElementById('add-source')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!o.website) {
      setPickedName(o.name); setUrl(''); setDisc(null);
      setInfo(`Paste a website or feed address for ${o.name}, then click “Find sources”.`);
      return;
    }
    setPickedName(o.name); setUrl(o.website);
    void findSources(o.website);
  };

  const addSource = async () => {
    if (!chosen) return;
    const i = chosen.indexOf('|');
    const type = chosen.slice(0, i);
    const srcUrl = chosen.slice(i + 1);
    setBusy('add'); setErr(null); setInfo(null);
    try {
      const r = await api('POST', '/sources', {
        url: srcUrl,
        capture_type: type,
        outlet_id: disc?.outlet_id ?? undefined,
        name: srcName.trim() || undefined,
        website: disc?.website,
        kind: disc?.catalog?.kind,
        languages: disc?.catalog?.languages,
      });
      setInfo(`${r.name} is set up as a ${TYPE_LABEL[r.capture_type] ?? r.capture_type} source. ${r.items_seen} items were readable on first check. Capture runs every 5 minutes, or use “Run capture now”.`);
      setDisc(null); setChosen(''); setUrl(''); setSrcName(''); setPickedName('');
      reloadAll();
    } catch (e) {
      setErr((e as Error).message);
    } finally { setBusy(null); }
  };

  const testSource = async (f: any) => {
    setBusy('test:' + f.id); setErr(null);
    try {
      const r = await api('POST', `/sources/${f.id}/test`);
      if (r.ok) setInfo(`${f.name}: the source is readable now. ${r.items} items found. Health: ${HEALTH_LABEL[r.health] ?? r.health}.`);
      else setErr(`${f.name} could not be read: ${r.error}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally { setBusy(null); reloadAll(); }
  };

  const runCapture = async () => {
    setBusy('run'); setErr(null);
    try {
      const r = await api('POST', '/capture/run');
      setInfo(`Checked ${r.feedsAttempted} sources: ${r.itemsNew} new items, ${r.feedsFailed} failed.`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); reloadAll(); }
  };

  const verify = (o: any) => {
    const src = window.prompt(`How did you confirm the details for ${o.name}? (e.g. "publisher website masthead, checked today")`);
    if (src) act(() => api('POST', `/outlets/${o.id}/verify`, { info_source: src }));
  };
  const setAudience = (o: any) => {
    const n = window.prompt(`Audience estimate for ${o.name} (number; leave blank to clear)`, o.audience_estimate ?? '');
    if (n === null) return;
    const source = n ? window.prompt('Source of this figure (e.g. "Comscore Jan 2026", "rate card")') : null;
    if (n && !source) return;
    act(() => api('PATCH', `/outlets/${o.id}`, { audience_estimate: n ? Math.round(+n) : null, audience_source: source, audience_as_of: n ? new Date().toISOString().slice(0, 10) : null }));
  };

  const importCsv = () => {
    // Header: outlet,kind,title,url,date,language[,source_type,author]. Parsed client-side, validated server-side.
    const lines = csv.trim().split(/\r?\n/).filter(Boolean);
    const rows = lines.map((l) => {
      const c = parseCsvLine(l);
      return { outlet_name: c[0], kind: c[1], title: c[2], url: c[3] || undefined, published_at: c[4] || undefined, language: c[5] || undefined, source_type: c[6] || undefined, author: c[7] || undefined };
    });
    if (rows[0]?.kind === 'kind') rows.shift();
    act(() => api('POST', '/articles/import', { rows }), (r) => `Imported ${r.inserted}, skipped ${r.duplicate} duplicates, rejected ${r.rejected}${r.errors.length ? ` (first problem: row ${r.errors[0].row} ${r.errors[0].reason})` : ''}.`);
  };

  const saveSocialLink = async () => {
    const target = socialUrl.trim();
    if (!target) return;
    setSocialBusy(true); setErr(null); setInfo(null);
    try {
      const r = await api('POST', '/articles/social-link', { url: target });
      const p = r.preview;
      const stLabel = /onion/i.test(p.platform) ? 'Dark web' : p.platform === 'Telegram' ? 'Chat' : 'Social';
      if (r.status === 'duplicate') setInfo(`${p.platform} post was already saved. The link already exists in coverage.`);
      else setInfo(`Saved ${p.platform} post. Title: ${p.title}. ${p.author ? `Author: ${p.author}. ` : ''}${p.published ? `Posted ${fmtDate(p.published)}. ` : ''}Text excerpt saved. Open Search and filter by source type ${stLabel}.`);
      setSocialUrl('');
    } catch (e) { setErr((e as Error).message); }
    finally { setSocialBusy(false); }
  };

  const data = status.data;
  const events = (data?.events ?? []) as any[];
  const failedEvents = events.filter((e) => e.status === 'failed').slice(0, 5);
  const runs = (data?.runs ?? []) as any[];
  const s = data?.summary ?? { live: 0, degraded: 0, failing: 0, paused: 0, pending: 0 };

  return (
    <>
      <PageHeader title="Live coverage" description="Add Malaysian outlet sources in one step: RSS feed, sitemap or public page. Source health shows what works and what failed to capture." />
      <ErrorBox message={err ?? status.error ?? outlets.error ?? catalog.error} />
      {info && <Notice role="status">{info}</Notice>}

      <Card
        title="Source health"
        description="Checked every 5 minutes. A failing source retries with backoff; its last error stays visible here."
        actions={canRun && <Button variant="secondary" disabled={busy === 'run'} onClick={runCapture}>{busy === 'run' ? 'Running…' : 'Run capture now'}</Button>}
      >
        {status.error ? <ErrorBox message={status.error} /> : status.loading || !data ? <Loading /> : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: 'Live', value: s.live, tone: 'ok' },
                { label: 'Degraded', value: s.degraded, tone: 'warn' },
                { label: 'Failing', value: s.failing, tone: 'bad' },
                { label: 'Paused', value: s.paused, tone: '' },
                { label: 'Waiting', value: s.pending, tone: '' },
              ].map((x) => (
                <div key={x.label} className="rounded-lg border border-border bg-surface-2/60 px-3 py-2.5">
                  <div className="text-xl font-semibold tabular-nums" style={x.value && x.tone ? { color: `var(--color-${x.tone === 'bad' ? 'danger' : x.tone === 'warn' ? 'warn' : 'ok'})` } : undefined}>{x.value}</div>
                  <div className="text-[11px] text-muted-foreground">{x.label}</div>
                </div>
              ))}
            </div>
            {(s.failing > 0 || s.degraded > 0) && (
              <Notice>
                <span>
                  <strong>{s.failing + s.degraded} {s.failing + s.degraded === 1 ? 'source needs' : 'sources need'} attention.</strong>{' '}
                  {s.failing > 0 ? `${s.failing} failing. ` : ''}{s.degraded > 0 ? `${s.degraded} degraded or stale. ` : ''}
                  Coverage from these outlets may be missing. Read the last error below and use “Test now”.
                </span>
              </Notice>
            )}
            {data.feeds.length === 0 ? <Empty>No live sources yet. Add one below: choose a Malaysian outlet or paste its website.</Empty> : (
              <Table>
                <TableHeader><TableRow><TableHead>Outlet</TableHead><TableHead>Type</TableHead><TableHead>Health</TableHead><TableHead>Last attempt</TableHead><TableHead>Last success</TableHead><TableHead>Last error</TableHead>{canEdit && <TableHead />}</TableRow></TableHeader>
                <TableBody>{data.feeds.map((f: any) => (
                  <TableRow key={f.id}>
                    <TableCell>
                      {f.name}
                      <div className="small muted break-all">{f.feed_url}</div>
                    </TableCell>
                    <TableCell><Badge>{TYPE_LABEL[f.capture_type] ?? f.capture_type}</Badge></TableCell>
                    <TableCell>
                      <Badge tone={healthTone(f.health)}>{healthLabel(f)}</Badge>
                      {f.feed_consecutive_failures > 0 && <div className="small muted">{f.feed_consecutive_failures} failed {f.feed_consecutive_failures === 1 ? 'try' : 'tries'} in a row</div>}
                    </TableCell>
                    <TableCell className="small">{fmtDate(f.feed_last_attempt_at)}</TableCell>
                    <TableCell className="small">{fmtDate(f.feed_last_success_at)}</TableCell>
                    <TableCell className="small">{f.feed_last_error ?? '—'}</TableCell>
                    {canEdit && <TableCell><div className="row">
                      <Button variant="secondary" size="sm" disabled={busy === 'test:' + f.id} onClick={() => testSource(f)}>{busy === 'test:' + f.id ? 'Testing…' : 'Test now'}</Button>
                      <Button variant="secondary" size="sm" onClick={() => act(() => api('PATCH', `/outlets/${f.id}`, { feed_enabled: !f.feed_enabled }), () => `${f.name} capture ${f.feed_enabled ? 'paused' : 'resumed'}.`)}>{f.feed_enabled ? 'Pause' : 'Resume'}</Button>
                    </div></TableCell>}
                  </TableRow>
                ))}</TableBody>
              </Table>
            )}
            <p className="small muted" style={{ marginTop: 10 }}>{data.outlets_without_feed} outlets have no live source. Print, broadcast and social coverage enters through clippings or CSV import below.</p>

            {runs.length > 0 && (
              <>
                <h3 className="mt-5">Recent capture runs</h3>
                <Table>
                  <TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Trigger</TableHead><TableHead>Sources tried</TableHead><TableHead>Failed</TableHead><TableHead>Items seen</TableHead><TableHead>New items</TableHead></TableRow></TableHeader>
                  <TableBody>{runs.slice(0, 8).map((r: any) => (
                    <TableRow key={r.id}>
                      <TableCell className="small">{fmtDate(r.started_at)}</TableCell>
                      <TableCell className="small">{r.trigger}</TableCell>
                      <TableCell className="small tabular-nums">{r.feeds_attempted}</TableCell>
                      <TableCell className="small tabular-nums">{r.feeds_failed > 0 ? <Badge tone="bad">{r.feeds_failed}</Badge> : r.feeds_failed}</TableCell>
                      <TableCell className="small tabular-nums">{r.items_seen}</TableCell>
                      <TableCell className="small tabular-nums">{r.items_new}</TableCell>
                    </TableRow>
                  ))}</TableBody>
                </Table>
              </>
            )}
            {failedEvents.length > 0 && (
              <>
                <h3 className="mt-5">Recent failed attempts</h3>
                <div className="stack">
                  {failedEvents.map((e: any) => (
                    <div key={e.id} className="small">
                      <Badge tone="bad">failed</Badge> <strong>{e.outlet_name}</strong> · {e.event === 'test' ? 'manual test' : 'capture'} · {fmtDate(e.at)} <span className="muted">— {e.error}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </Card>

      <div id="add-source">
        <Card
          title="Add a live source in one step"
          description="Choose a Malaysian outlet from the starter list, or paste its website or feed address. Veer reads the site, finds an RSS feed, sitemap or public article page, and turns on capture."
        >
          <div className="row">
            <Field id="src-outlet" label="Malaysian outlet (optional)">
              <Select
                id="src-outlet"
                value={pickedName}
                onChange={pickCatalog}
                options={[
                  { value: '', label: 'Choose an outlet…' },
                  ...(catalog.data?.outlets ?? []).filter((o: any) => o.website).map((o: any) => ({ value: o.name, label: `${o.name}${o.live ? ' · live' : o.configured ? ' · paused' : ''}` })),
                ]}
              />
            </Field>
            <Field id="src-url" label="Outlet website or feed address">
              <Input
                id="src-url"
                value={url}
                onChange={(e) => { setUrl(e.target.value); setPickedName(''); }}
                placeholder="https://www.thestar.com.my  or  https://www.thestar.com.my/rss"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void findSources(); } }}
              />
            </Field>
            <Button type="button" variant="secondary" disabled={!canEdit || !url.trim() || busy === 'discover'} onClick={() => findSources()}>{busy === 'discover' ? 'Reading site…' : 'Find sources'}</Button>
          </div>
          <p className="small muted">Veer links to each article and stores only the headline and a short excerpt. Confirm that the publisher allows this use before you turn on capture.</p>
          {!canEdit && <p className="small muted">Only analysts and above can add sources.</p>}

          {busy === 'discover' && <p className="small muted" role="status">Reading the website and checking common feed and sitemap addresses…</p>}

          {disc && (
            <div className="stack" style={{ marginTop: 12 }}>
              <p className="small muted">
                Checked {disc.website}. {disc.outlet_id ? <>This updates the existing outlet <strong>{disc.existing_name ?? disc.suggested_name}</strong>.</> : <>This adds a new outlet.</>}
              </p>
              {disc.sources.length > 0 ? (
                <>
                  <Field id="src-name" label="Outlet name">
                    <Input id="src-name" value={srcName} onChange={(e) => setSrcName(e.target.value)} />
                  </Field>
                  <div role="radiogroup" aria-label="Choose a source" className="stack">
                    {disc.sources.map((x: any) => {
                      const key = `${x.type}|${x.url}`;
                      return (
                        <label key={key} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
                          <input type="radio" name="src-choice" className="mt-1" checked={chosen === key} onChange={() => setChosen(key)} />
                          <div className="min-w-0">
                            <div className="font-medium">{TYPE_LABEL[x.type] ?? x.type} <span className="small muted">· {x.count} items readable now</span></div>
                            <div className="small muted break-all">{x.url}</div>
                            {x.sample?.length > 0 && (
                              <ul className="small muted" style={{ marginTop: 4, paddingLeft: 18, listStyle: 'disc' }}>
                                {x.sample.map((t: string, i: number) => <li key={i}>{t}</li>)}
                              </ul>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <div className="row">
                    <Button type="button" disabled={!canEdit || !chosen || busy === 'add'} onClick={addSource}>{busy === 'add' ? 'Adding…' : 'Add and start capture'}</Button>
                    <Button type="button" variant="secondary" onClick={() => { setDisc(null); setChosen(''); }}>Cancel</Button>
                  </div>
                </>
              ) : (
                <Empty>No feed, sitemap or article list was found at this address. Check the URL, or paste the outlet’s RSS or sitemap address directly.</Empty>
              )}
            </div>
          )}
        </Card>
      </div>

      <Card title="All outlets">
        <p className="small muted">The starter list contains names and websites only. Nothing is marked verified until someone confirms it and records how. Audience figures are optional and feed only the clearly labelled <em>estimated</em> measure in reports.</p>
        {outlets.error ? <ErrorBox message={outlets.error} /> : outlets.loading || !outlets.data ? <Loading /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Outlet</TableHead><TableHead>Channel</TableHead><TableHead>Languages</TableHead><TableHead>Details</TableHead><TableHead>Live source</TableHead><TableHead>Audience (est.)</TableHead>{canEdit && <TableHead />}</TableRow></TableHeader>
            <TableBody>{outlets.data.outlets.map((o: any) => {
              const src = data?.feeds?.find((f: any) => f.id === o.id);
              return (
                <TableRow key={o.id}>
                  <TableCell>{o.website ? <a href={o.website} target="_blank" rel="noopener noreferrer">{o.name}</a> : o.name}<div className="small muted">{o.article_count} articles · {o.contact_count} contacts</div></TableCell>
                  <TableCell><KindBadge k={o.kind} /></TableCell>
                  <TableCell className="small">{o.languages.map((l: string) => LANG_LABEL[l]).join(', ') || '—'}</TableCell>
                  <TableCell><Freshness f={o.freshness} at={o.info_verified_at} /><div className="small muted">{o.info_source}</div></TableCell>
                  <TableCell className="small">{src ? <><Badge tone={healthTone(src.health)}>{healthLabel(src)}</Badge> <span className="muted">{TYPE_LABEL[src.capture_type] ?? src.capture_type}</span></> : o.feed_url ? (o.feed_enabled ? 'Capturing' : 'Paused') : 'No source'}</TableCell>
                  <TableCell className="small">{o.audience_estimate ? <>{o.audience_estimate.toLocaleString('en-MY')}<div className="muted">{o.audience_source}</div></> : '—'}</TableCell>
                  {canEdit && <TableCell><div className="row">
                    <Button variant="secondary" onClick={() => startForOutlet(o)}>{o.feed_url ? 'Change source' : 'Add source'}</Button>
                    <Button variant="secondary" onClick={() => verify(o)}>Verify</Button>
                    <Button variant="secondary" onClick={() => setAudience(o)}>Audience</Button>
                  </div></TableCell>}
                </TableRow>
              );
            })}</TableBody>
          </Table>
        )}
      </Card>

      {canEdit && (
        <>
          <Card title="Add a clipping (print, broadcast, or anything without a feed)">
            <form className="stack" onSubmit={(e) => { e.preventDefault(); act(() => api('POST', '/articles', { ...clip, url: clip.url || undefined, published_at: clip.published_at ? new Date(clip.published_at).toISOString() : undefined, snippet: clip.snippet || undefined, author: clip.author || undefined }), (r) => r.status === 'duplicate' ? 'Already captured.' : 'Clipping added.'); setClip({ ...clip, title: '', url: '', snippet: '', author: '' }); }}>
              <div className="row">
                <Field id="co" label="Outlet name"><Input id="co" required list="outlet-names" value={clip.outlet_name} onChange={(e) => setClip({ ...clip, outlet_name: e.target.value })} /></Field>
                <datalist id="outlet-names">{outlets.data?.outlets.map((o: any) => <option key={o.id} value={o.name} />)}</datalist>
                <Field id="ck" label="Channel"><Select id="ck" value={clip.kind} onChange={(v) => setClip({ ...clip, kind: v })} options={['print', 'broadcast', 'online', 'blog', 'social', 'wire'].map((k) => ({ value: k, label: k }))} /></Field>
                <Field id="cst" label="Source type"><Select id="cst" value={clip.source_type} onChange={(v) => setClip({ ...clip, source_type: v })} options={SOURCE_TYPES.map((k) => ({ value: k, label: SOURCE_TYPE_LABEL[k] }))} /></Field>
                <Field id="cd" label="Date"><Input id="cd" type="datetime-local" value={clip.published_at} onChange={(e) => setClip({ ...clip, published_at: e.target.value })} /></Field>
              </div>
              <Field id="ct" label="Headline / segment title"><Input id="ct" required minLength={3} value={clip.title} onChange={(e) => setClip({ ...clip, title: e.target.value })} /></Field>
              <div className="row">
                <Field id="cu" label="URL (optional)"><Input id="cu" type="url" value={clip.url} onChange={(e) => setClip({ ...clip, url: e.target.value })} /></Field>
                <Field id="cs" label="Short excerpt (optional)"><Input id="cs" value={clip.snippet} onChange={(e) => setClip({ ...clip, snippet: e.target.value })} /></Field>
                <Field id="ca" label="Author (optional, for social/chat)"><Input id="ca" value={clip.author} onChange={(e) => setClip({ ...clip, author: e.target.value })} /></Field>
              </div>
              <Button>Add clipping</Button>
            </form>
          </Card>
          <Card title="Paste a social, chat or onion link" description="Saved as one Social, Chat or Dark web item with its text excerpt, author and post time. For social links we read only the public page. For .onion links we read the page through a public onion gateway. If the text cannot be read, paste the text as a clipping above.">
            <form className="stack" onSubmit={(e) => { e.preventDefault(); void saveSocialLink(); }}>
              <div className="row">
                <Field id="sp-url" label="Post link (social, Telegram or .onion)"><Input id="sp-url" type="url" required value={socialUrl} onChange={(e) => setSocialUrl(e.target.value)} placeholder="https://x.com/…, https://t.me/… or http://….onion/…" /></Field>
                <Button type="submit" disabled={!socialUrl.trim() || socialBusy}>{socialBusy ? 'Reading post…' : 'Save post'}</Button>
              </div>
              <p className="small muted">Supported now: X (Twitter), Facebook, Instagram, TikTok, YouTube, Reddit, LinkedIn, public Telegram (t.me) links (saved as Chat) and .onion links (saved as Dark web through a public onion gateway). Chat and dark web posts most often need a team account, so add those as clippings with the right source type.</p>
            </form>
          </Card>
          <Card title="Failed feeds dashboard" description="Which live sources failed, and the last error for each. Use Test now to retry a source.">
            {data && (data.summary.failing + data.summary.degraded > 0 ? (
              <Table>
                <TableHeader><TableRow><TableHead>Outlet</TableHead><TableHead>Health</TableHead><TableHead>Last error</TableHead>{canEdit && <TableHead />}</TableRow></TableHeader>
                <TableBody>{data.feeds.filter((f: any) => f.health === 'failing' || f.health === 'degraded').map((f: any) => (
                  <TableRow key={f.id}>
                    <TableCell>{f.name}<div className="small muted break-all">{f.feed_url}</div></TableCell>
                    <TableCell><Badge tone={healthTone(f.health)}>{healthLabel(f)}</Badge><div className="small muted">{f.feed_consecutive_failures} failed {f.feed_consecutive_failures === 1 ? 'try' : 'tries'} in a row · last attempt {fmtDate(f.feed_last_attempt_at)}</div></TableCell>
                    <TableCell className="small">{f.feed_last_error ?? '—'}</TableCell>
                    {canEdit && <TableCell><div className="row"><Button variant="secondary" size="sm" disabled={busy === 'test:' + f.id} onClick={() => testSource(f)}>{busy === 'test:' + f.id ? 'Testing…' : 'Test now'}</Button><Button variant="secondary" size="sm" onClick={() => act(() => api('PATCH', `/outlets/${f.id}`, { feed_enabled: false }), () => `${f.name} capture paused.`)}>Pause</Button></div></TableCell>}
                  </TableRow>
                ))}</TableBody>
              </Table>
            ) : <Empty>No failing or degraded feeds right now. All enabled sources last read OK, or there are no enabled sources yet.</Empty>)}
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
