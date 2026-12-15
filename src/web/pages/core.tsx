import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, CheckCircle2, FileText, Inbox, ListChecks, Newspaper, Search as SearchIcon } from 'lucide-react';
import { api, fmtDate, qs, LANG_LABEL, KIND_LABEL } from '../api';
import { Badge, BrandMark, Card, Empty, ErrorBox, Field, KindBadge, LangBadge, Loading, Notice, PageHeader, Select, SeverityBadge, Stat, useCan, useEvent, useLoad, useMe } from '../components';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

// ───────────── Sign in / first-run ─────────────
export function Login({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [f, setF] = useState({ email: '', password: '', name: '', workspace: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api('POST', mode === 'login' ? '/auth/login' : '/auth/signup', mode === 'login' ? { email: f.email, password: f.password } : f); onDone(); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4 md:p-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_420px_at_12%_8%,rgba(20,184,166,.16),transparent_60%),radial-gradient(700px_420px_at_92%_92%,rgba(15,118,110,.10),transparent_60%)]" />
      <div className="relative grid w-full max-w-[960px] overflow-hidden rounded-2xl border border-border bg-surface shadow-pop md:grid-cols-[1.05fr_1fr]">
        <div className="hidden flex-col justify-between bg-[linear-gradient(150deg,#0f766e_0%,#115e59_45%,#0b3b3a_100%)] p-9 text-white md:flex">
          <div className="flex items-center gap-2.5">
            <BrandMark className="bg-white/15 shadow-none ring-1 ring-white/20" />
            <span className="text-[15px] font-semibold tracking-tight">Veer</span>
          </div>
          <div className="space-y-4">
            <h2 className="m-0 text-[26px] font-semibold leading-[1.25] tracking-tight text-white">Media intelligence,<br />calm and in one place.</h2>
            <p className="m-0 max-w-[32ch] text-sm leading-relaxed text-white/75">Track coverage in Bahasa Malaysia, English and 中文. Spot crises early. Send reports clients trust.</p>
            <ul className="m-0 list-none space-y-2.5 p-0 pt-2 text-sm text-white/85">
              <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-teal-200" /> Search every language in one query</li>
              <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-teal-200" /> Alerts that separate spikes from noise</li>
              <li className="flex items-center gap-2.5"><CheckCircle2 className="h-4 w-4 shrink-0 text-teal-200" /> Reports marked measured, tagged or estimated</li>
            </ul>
          </div>
          <p className="m-0 text-xs text-white/55">Built for PR and comms teams in Malaysia.</p>
        </div>
        <div className="flex flex-col justify-center p-7 sm:p-10">
          <div className="mb-7 flex items-center gap-2.5 md:hidden">
            <BrandMark />
            <span className="text-[15px] font-semibold tracking-tight">Veer</span>
          </div>
          <h1 className="m-0 text-[22px] font-semibold tracking-tight">{mode === 'login' ? 'Welcome back' : 'Create your workspace'}</h1>
          <p className="mb-6 mt-1.5 text-sm text-muted-foreground">{mode === 'login' ? 'Sign in to your Veer workspace.' : 'The first account becomes the workspace owner.'}</p>
          <form className="stack" onSubmit={submit}>
            {mode === 'signup' && <>
              <Field id="n" label="Your name"><Input id="n" required value={f.name} onChange={set('name')} autoComplete="name" /></Field>
              <Field id="w" label="Workspace (your team or agency)"><Input id="w" required value={f.workspace} onChange={set('workspace')} /></Field>
            </>}
            <Field id="e" label="Email"><Input id="e" type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></Field>
            <Field id="p" label={mode === 'signup' ? 'Password (10+ characters)' : 'Password'}>
              <Input id="p" type="password" required minLength={mode === 'signup' ? 10 : 1} value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            </Field>
            <ErrorBox message={err} />
            <Button type="submit" disabled={busy} className="h-10 w-full">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create workspace'}</Button>
            <Button type="button" variant="link" className="h-auto w-full py-0 text-xs font-normal text-muted-foreground" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErr(null); }}>
              {mode === 'login' ? 'First time here? Create the first workspace' : 'I already have an account'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ───────────── Dashboard ─────────────
export function Dashboard() {
  const { me } = useMe();
  const { data, error, loading, reload } = useLoad(() => api('GET', '/dashboard'), []);
  const alerts = useLoad(() => api('GET', '/alerts?status=open&limit=5'), []);
  useEvent(['alert.created', 'alert.updated', 'articles.new', 'capture.done'], () => { reload(); alerts.reload(); });
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? 'Could not load the dashboard'} />;
  const d = data;
  const feedsOk = d.capture.feeds_enabled > 0 && d.capture.feeds_failing === 0 && d.capture.feeds_without_recent_success === 0;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = me.user.name.split(/\s+/)[0];
  const today = new Date().toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <>
      <PageHeader
        title={`${greeting}, ${firstName}`}
        description={`${today} · Here is what is happening across your coverage.`}
        actions={<>
          <Button asChild><Link to="/search"><SearchIcon className="h-4 w-4" /> Search coverage</Link></Button>
          <Button asChild variant="secondary"><Link to="/reports"><FileText className="h-4 w-4" /> Reports</Link></Button>
        </>}
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat value={d.last_24h.stories} label="Unique stories · last 24h" icon={Newspaper} hint="Deduplicated across outlets" />
        <Stat value={d.open_alerts} label="Open alerts" icon={BellRing} tone={d.open_critical_alerts ? 'danger' : undefined} hint={d.open_critical_alerts ? `${d.open_critical_alerts} critical` : 'Nothing critical'} />
        <Stat value={d.my_open_tasks} label="My open tasks" icon={ListChecks} hint="Assigned to you" />
        <Stat value={d.approvals_waiting_on_me} label="Approvals waiting on me" icon={Inbox} hint="Needs your decision" />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card
            title="Open alerts"
            description="Unresolved signals from your alert rules."
            actions={<Button asChild variant="ghost" size="sm" className="h-8 px-2.5 text-primary"><Link to="/alerts">View all <ArrowRight className="h-3.5 w-3.5" /></Link></Button>}
          >
            {alerts.data?.alerts.length ? alerts.data.alerts.map((a: any) => (
              <div key={a.id} className="story flex items-start gap-3">
                <SeverityBadge s={a.severity} />
                <div className="min-w-0 flex-1">
                  <div className="title truncate">{a.title}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{fmtDate(a.triggered_at)} · {a.rule_name}</div>
                </div>
                <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </div>
            )) : <Empty><BellRing className="h-5 w-5 opacity-60" /> No open alerts. All quiet for now.</Empty>}
          </Card>
        </div>
        <div>
          <Card title="Capture health" description="Are your feeds arriving cleanly?">
            {d.capture.feeds_enabled === 0 ? (
              <Notice>No feeds are enabled, so nothing is captured automatically. Add feed URLs in <Link to="/sources">Sources</Link> or add clippings by hand.</Notice>
            ) : (
              <div className="space-y-3">
                <Badge tone={feedsOk ? 'ok' : 'warn'}>{feedsOk ? 'All feeds healthy' : 'Attention needed'}</Badge>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-border bg-surface-2/60 px-2 py-2.5"><div className="text-lg font-semibold tabular-nums">{d.capture.feeds_enabled}</div><div className="text-[11px] text-muted-foreground">Enabled</div></div>
                  <div className="rounded-lg border border-border bg-surface-2/60 px-2 py-2.5"><div className="text-lg font-semibold tabular-nums">{d.capture.feeds_failing}</div><div className="text-[11px] text-muted-foreground">Failing</div></div>
                  <div className="rounded-lg border border-border bg-surface-2/60 px-2 py-2.5"><div className="text-lg font-semibold tabular-nums">{d.capture.feeds_without_recent_success}</div><div className="text-[11px] text-muted-foreground">Quiet 6h+</div></div>
                </div>
                <div className="text-xs text-muted-foreground">Last run {fmtDate(d.capture.last_run_finished_at)}</div>
              </div>
            )}
          </Card>
          <Card title="Quick actions">
            <div className="grid gap-1.5">
              {([
                ['/briefing', 'Open daily briefing', Newspaper],
                ['/tasks', 'Open my tasks', ListChecks],
                ['/approvals', 'Review approvals', CheckCircle2],
                ['/campaigns', 'Open campaigns', FileText],
                ['/search', 'Search coverage', SearchIcon],
              ] as const).map(([to, label, Icon]) => (
                <Link key={to} to={to} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-foreground no-underline transition-colors hover:bg-surface-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
                  <span className="flex-1">{label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </Link>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

// ───────────── Search ─────────────
const LANGS = ['ms', 'en', 'zh'];
const KINDS = ['online', 'wire', 'print', 'broadcast', 'blog', 'social'];

export function Search() {
  const canWrite = useCan('analyst');
  const [q, setQ] = useState('');
  const [langs, setLangs] = useState<string[]>([]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [grouped, setGrouped] = useState(true);
  const [campaign, setCampaign] = useState('');
  const [submitted, setSubmitted] = useState({ q: '', langs: [] as string[], kinds: [] as string[], from: '', to: '', grouped: true, campaign: '' });
  const [offset, setOffset] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  const saved = useLoad(() => api('GET', '/saved-searches'), []);
  const camps = useLoad(() => api('GET', '/campaigns'), []);
  const res = useLoad(
    () => api('GET', '/articles' + qs({ q: submitted.q, lang: submitted.langs, kind: submitted.kinds, from: submitted.from && `${submitted.from}T00:00:00+08:00`, to: submitted.to && `${submitted.to}T23:59:59+08:00`, grouped: submitted.grouped ? '1' : '0', campaign: submitted.campaign, limit: 25, offset })),
    [JSON.stringify(submitted), offset],
  );
  const toggle = (arr: string[], v: string, set: (x: string[]) => void) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const run = (e?: React.FormEvent) => { e?.preventDefault(); setOffset(0); setSubmitted({ q, langs, kinds, from, to, grouped, campaign }); };
  const apply = (s: any) => { setQ(s.query); setLangs(s.filters.languages ?? []); setKinds(s.filters.kinds ?? []); setOffset(0); setSubmitted({ q: s.query, langs: s.filters.languages ?? [], kinds: s.filters.kinds ?? [], from, to, grouped, campaign }); };

  const save = async () => {
    const name = window.prompt('Name this saved search'); if (!name) return;
    try { await api('POST', '/saved-searches', { name, query: q, filters: { languages: langs, kinds } }); saved.reload(); setMsg('Saved.'); } catch (e) { setMsg((e as Error).message); }
  };
  const tag = async (id: string, sentiment: string) => { try { await api('PATCH', `/articles/${id}/sentiment`, { sentiment: sentiment || null }); res.reload(); } catch (e) { setMsg((e as Error).message); } };
  const addTo = async (id: string, cid: string) => { if (!cid) return; try { await api('PUT', `/campaigns/${cid}/items/${id}`, { state: 'included' }); setMsg('Added to campaign.'); } catch (e) { setMsg((e as Error).message); } };

  const rows = res.data?.rows ?? [];
  return (
    <>
      <PageHeader title="Search coverage" description="One query syntax across Bahasa Malaysia, English and 中文. Use OR for alternatives, quotes for exact phrases and -word to exclude." />
      <form className="card stack" onSubmit={run} role="search">
        <div className="row">
          <div className="field" style={{ flex: '3 1 320px' }}>
            <Label htmlFor="q" className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Query (works in Bahasa Malaysia, English and 中文)</Label>
            <Input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder='e.g. petronas OR 国油 -boikot   |   "harga minyak"' />
          </div>
          <Button style={{ alignSelf: 'end' }}>Search</Button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          Words are ANDed. Use <code>OR</code> for alternatives (put each language's name for a brand on one line), <code>"quotes"</code> for an exact phrase, <code>-word</code> to exclude. Chinese needs 2+ characters; Traditional and Simplified match each other for common characters.
        </p>
        <div className="row">
          <div><Label className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Language</Label><div className="flex flex-wrap gap-s2">{LANGS.map((l) => <Button size="sm" variant={langs.includes(l) ? 'default' : 'outline'} className="rounded-full" type="button" key={l} aria-pressed={langs.includes(l)} onClick={() => toggle(langs, l, setLangs)}>{LANG_LABEL[l]}</Button>)}</div></div>
          <div><Label className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Channel</Label><div className="flex flex-wrap gap-s2">{KINDS.map((k) => <Button size="sm" variant={kinds.includes(k) ? 'default' : 'outline'} className="rounded-full" type="button" key={k} aria-pressed={kinds.includes(k)} onClick={() => toggle(kinds, k, setKinds)}>{KIND_LABEL[k]}</Button>)}</div></div>
        </div>
        <div className="row">
          <Field id="from" label="From (Malaysia Time)"><Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field id="to" label="To"><Input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field id="camp" label="In campaign">
            <Select id="camp" value={campaign} onChange={setCampaign} options={[{ value: '', label: 'Any' }, ...(camps.data?.campaigns ?? []).map((c: any) => ({ value: c.id, label: c.name }))]} />
          </Field>
          <div className="field flex items-center gap-2 self-end"><Checkbox id="grp" checked={grouped} onCheckedChange={(v) => setGrouped(!!v)} /><Label htmlFor="grp" className="text-sm font-normal">Group duplicate stories</Label></div>
        </div>
      </form>

      {saved.data?.searches?.length ? (
        <div className="row" style={{ marginBottom: 16 }}><span className="muted small">Saved:</span>
          {saved.data.searches.map((s: any) => <Button size="sm" variant="outline" className="rounded-full" key={s.id} onClick={() => apply(s)}>{s.name}</Button>)}
        </div>
      ) : null}

      <ErrorBox message={res.error ?? msg} />
      {res.data?.warnings?.map((w: string) => <Notice key={w}>{w}</Notice>)}
      <Card
        title={res.data ? `${res.data.total} ${grouped ? 'stories' : 'articles'}` : 'Results'}
        actions={<span className="row">
          {canWrite && submitted.q && <Button variant="secondary" onClick={save}>Save search</Button>}
          <Button asChild variant="secondary"><a href={`/api/articles/export.csv${qs({ q: submitted.q, lang: submitted.langs, kind: submitted.kinds })}`}>Export CSV</a></Button>
        </span>}
      >
        {res.loading ? <Loading /> : rows.length === 0 ? <Empty>No coverage matches. Results only include what has been captured; check <Link to="/sources">capture status</Link> before concluding there is none.</Empty> : rows.map((r: any) => (
          <div className="story" key={r.id}>
            <div className="title">{r.url && !r.url.includes('demo.invalid') ? <a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : r.title}</div>
            <div className="row small">
              <span>{r.outlet_name}</span><KindBadge k={r.kind} /><LangBadge l={r.language} />
              {r.origin === 'demo' && <Badge tone="demo">Sample data</Badge>}
              {r.origin !== 'feed' && r.origin !== 'demo' && <Badge>Added manually</Badge>}
              {grouped && r.articles_n > 1 && <Badge tone="ok">{r.articles_n} copies · {r.outlets_n} outlets</Badge>}
              <span className="muted">{fmtDate(r.ts)}{!r.published_at && ' (capture time; no publish date)'}</span>
            </div>
            {r.snippet && <div className="small muted">{r.snippet}</div>}
            {r.ai_title_en && <div className="small muted"><Badge tone="ai">AI translation</Badge> {r.ai_title_en}</div>}
            {r.ai_sentiment && !r.sentiment && (
              <div className="row small"><Badge tone="ai">AI suggests: {r.ai_sentiment}{r.ai_sentiment_conf != null && ` (self-rated ${Math.round(r.ai_sentiment_conf * 100)}%)`}</Badge>
                {canWrite && <Button variant="link" className="h-auto p-0" onClick={async () => { try { await api('POST', `/ai/articles/${r.id}/accept-sentiment`); res.reload(); } catch (e) { setMsg((e as Error).message); } }}>Accept as my tag</Button>}</div>
            )}
            {canWrite && (
              <div className="row small" style={{ marginTop: 4 }}>
                <Label className="text-[0.85rem] font-normal text-muted-foreground">Sentiment (analyst)</Label>
                <Select aria-label="Analyst sentiment" className="w-auto" value={r.sentiment ?? ''} onChange={(v) => tag(r.id, v)} options={[{ value: '', label: 'Untagged' }, { value: 'positive', label: 'Positive' }, { value: 'neutral', label: 'Neutral' }, { value: 'negative', label: 'Negative' }, { value: 'mixed', label: 'Mixed' }]} />
                <Select aria-label="Add to campaign" className="w-auto" value="" onChange={(v) => addTo(r.id, v)} options={[{ value: '', label: 'Add to campaign…' }, ...(camps.data?.campaigns ?? []).map((c: any) => ({ value: c.id, label: c.name }))]} />
              </div>
            )}
          </div>
        ))}
        {res.data && res.data.total > 25 && (
          <div className="row between" style={{ marginTop: 12 }}>
            <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 25))}>Previous</Button>
            <span className="muted small">{offset + 1}–{Math.min(offset + 25, res.data.total)} of {res.data.total}</span>
            <Button variant="secondary" disabled={offset + 25 >= res.data.total} onClick={() => setOffset(offset + 25)}>Next</Button>
          </div>
        )}
      </Card>
    </>
  );
}

// ───────────── Alerts ─────────────
export function Alerts() {
  const canAck = useCan('analyst');
  const canRules = useCan('manager');
  const [status, setStatus] = useState('open');
  const list = useLoad(() => api('GET', '/alerts' + qs({ status, limit: 100 })), [status]);
  const rules = useLoad(() => api('GET', '/alerts/rules'), []);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', type: 'spike', query: '', severity: 'high', window_minutes: 60, multiplier: 3, min_stories: 5, notify_webhook: false });
  const [testRes, setTestRes] = useState<any>(null);
  const [busyRule, setBusyRule] = useState<string | null>(null);
  useEvent(['alert.created', 'alert.updated'], () => list.reload());

  const act = async (fn: () => Promise<unknown>) => { try { await fn(); setErr(null); list.reload(); rules.reload(); } catch (e) { setErr((e as Error).message); } };
  const ruleAct = async (id: string, fn: () => Promise<unknown>) => {
    if (busyRule) return;
    setBusyRule(id);
    try { await fn(); setErr(null); rules.reload(); } catch (e) { setErr((e as Error).message); } finally { setBusyRule(null); }
  };
  const params = () => form.type === 'spike' ? { window_minutes: +form.window_minutes, multiplier: +form.multiplier, min_stories: +form.min_stories } : {};

  return (
    <>
      <PageHeader title="Alerts" description="Crisis signals from your rules, with an audit trail for every decision." />
      <ErrorBox message={err ?? list.error ?? rules.error} />
      <div className="mb-4 inline-flex rounded-xl border border-border bg-surface p-1 shadow-card">
        {['open', 'acknowledged', 'resolved'].map((s) => <Button size="sm" variant={status === s ? 'default' : 'ghost'} className="h-8 rounded-lg px-3 capitalize" key={s} aria-pressed={status === s} onClick={() => setStatus(s)}>{s}</Button>)}
      </div>
      <Card>
        {list.loading ? <Loading /> : !list.data?.alerts?.length ? <Empty>No {status} alerts.</Empty> : list.data.alerts.map((a: any) => (
          <div className="story" key={a.id}>
            <div className="row"><SeverityBadge s={a.severity} /><span className="title">{a.title}</span></div>
            <div className="small muted">{fmtDate(a.triggered_at)} · rule “{a.rule_name}” ({a.rule_snapshot.type}: <code>{a.rule_snapshot.query}</code>)</div>
            {a.detail.reason && <div className="small">{a.detail.reason}</div>}
            {a.detail.sample?.map((s: any) => <div key={s.group_id} className="small muted">• {s.outlet_name}: {s.title}</div>)}
            {a.detail.outlet && <div className="small muted">{a.detail.outlet}{a.detail.url && !a.detail.url.includes('demo.invalid') && <> · <a href={a.detail.url} target="_blank" rel="noopener noreferrer">open</a></>}</div>}
            {a.webhook_status && <div className="small muted">Webhook: {a.webhook_status}</div>}
            {a.status !== 'open' && <div className="small muted">{a.status} by {a.resolved_by_name ?? a.acknowledged_by_name}{a.resolution_note && `: ${a.resolution_note}`}</div>}
            {canAck && a.status !== 'resolved' && (
              <div className="row" style={{ marginTop: 4 }}>
                {a.status === 'open' && <Button variant="secondary" onClick={() => act(() => api('POST', `/alerts/${a.id}/ack`))}>Acknowledge</Button>}
                <Button variant="secondary" onClick={() => { const note = window.prompt('What was done, or why is this a false alarm?'); if (note) act(() => api('POST', `/alerts/${a.id}/resolve`, { note })); }}>Resolve</Button>
                <Button variant="secondary" onClick={() => { const title = window.prompt('Task title', `Respond: ${a.title}`.slice(0, 120)); if (title) act(() => api('POST', '/tasks', { title, alert_id: a.id })); }}>Create task</Button>
              </div>
            )}
          </div>
        ))}
      </Card>

      <h2>Rules</h2>
      <Card>
        {rules.data?.rules?.length ? (
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Query</TableHead><TableHead>Severity</TableHead><TableHead>Thresholds</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{rules.data.rules.map((r: any) => (
              <TableRow key={r.id}>
                <TableCell>{r.name} {r.enabled ? <Badge tone="ok">active</Badge> : <Badge tone="warn">paused</Badge>}</TableCell><TableCell>{r.type}</TableCell><TableCell><code>{r.query}</code></TableCell><TableCell><SeverityBadge s={r.severity} /></TableCell>
                <TableCell className="small">{r.effective_params ? `≥${r.effective_params.min_stories} stories & ≥${r.effective_params.multiplier}× normal per ${r.effective_params.window_minutes} min (baseline ${r.effective_params.baseline_days}d, cooldown ${r.effective_params.cooldown_minutes} min)` : 'every new story'}</TableCell>
                <TableCell>
                  {canRules && (
                    <div className="flex items-center justify-end gap-2">
                      <Button size="sm" variant="secondary" className="h-8" disabled={busyRule === r.id} aria-label={r.enabled ? `Pause ${r.name}` : `Resume ${r.name}`} onClick={() => ruleAct(r.id, () => api('POST', `/alerts/rules/${r.id}/enabled`, { enabled: !r.enabled }))}>
                        {r.enabled ? 'Pause' : 'Resume'}
                      </Button>
                      <Button size="sm" variant="destructive" className="h-8" disabled={busyRule === r.id} aria-label={`Delete ${r.name}`} onClick={() => window.confirm('Delete this rule?') && ruleAct(r.id, () => api('DELETE', `/alerts/rules/${r.id}`))}>Delete</Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>))}</TableBody>
          </Table>
        ) : <Empty>No rules yet. Add a spike rule for sudden volume, or a keyword rule for priority topics (e.g. boikot, 3R terms).</Empty>}
      </Card>

      {canRules && (
        <Card title="New rule">
          <form className="stack" onSubmit={(e) => { e.preventDefault(); act(async () => { await api('POST', '/alerts/rules', { name: form.name, type: form.type, query: form.query, severity: form.severity, notify_webhook: form.notify_webhook, params: params() }); setForm({ ...form, name: '', query: '' }); setTestRes(null); }); }}>
            <div className="row">
              <Field id="rn" label="Name"><Input id="rn" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field id="rt" label="Type"><Select id="rt" value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={[{ value: 'spike', label: 'Mention spike' }, { value: 'keyword', label: 'Priority keyword (every new story)' }]} /></Field>
              <Field id="rs" label="Severity"><Select id="rs" value={form.severity} onChange={(v) => setForm({ ...form, severity: v })} options={['low', 'medium', 'high', 'critical'].map((s) => ({ value: s, label: s }))} /></Field>
            </div>
            <Field id="rq" label="Query (same syntax as search; include every language's term)"><Input id="rq" required value={form.query} onChange={(e) => setForm({ ...form, query: e.target.value })} placeholder="boikot OR boycott OR 抵制" /></Field>
            {form.type === 'spike' && (
              <div className="row">
                <Field id="rw" label="Window (minutes)"><Input id="rw" type="number" min={15} value={form.window_minutes} onChange={(e) => setForm({ ...form, window_minutes: +e.target.value })} /></Field>
                <Field id="rm" label="× normal volume"><Input id="rm" type="number" min={1.5} step={0.5} value={form.multiplier} onChange={(e) => setForm({ ...form, multiplier: +e.target.value })} /></Field>
                <Field id="rf" label="Minimum stories"><Input id="rf" type="number" min={2} value={form.min_stories} onChange={(e) => setForm({ ...form, min_stories: +e.target.value })} /></Field>
              </div>
            )}
            <div className="flex items-center gap-2"><Checkbox id="nw" checked={form.notify_webhook} onCheckedChange={(v) => setForm({ ...form, notify_webhook: !!v })} /><Label htmlFor="nw" className="text-sm font-normal">Also send to the workspace webhook (set in Setup)</Label></div>
            <div className="row">
              {form.type === 'spike' && <Button variant="secondary" type="button" onClick={async () => { try { setTestRes(await api('POST', '/alerts/rules/test', { query: form.query, params: params() })); setErr(null); } catch (e) { setErr((e as Error).message); } }}>Test against current data</Button>}
              <Button>Create rule</Button>
            </div>
            {testRes && <Notice>{testRes.verdict.triggered ? 'Would fire now: ' : 'Would not fire now: '}{testRes.verdict.reason}. Baseline: {testRes.baseline_stories} stories in {testRes.params.baseline_days} days.</Notice>}
          </form>
        </Card>
      )}
    </>
  );
}
