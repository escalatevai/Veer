import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, BarChart3, Bell, CalendarDays, CheckCircle2, Download, FileText, Globe, Heart, Home, Info, ListChecks,
  Newspaper, Radar, Search as SearchIcon, ShieldAlert, Sparkles,
} from 'lucide-react';
import { api, fmtDate, qs, LANG_LABEL, KIND_LABEL, SOURCE_TYPE_LABEL } from '../api';
import { Badge, Card, Empty, ErrorBox, Field, KindBadge, LangBadge, Loading, Notice, PageHeader, Select, SeverityBadge, SourceTypeBadge, useCan, useEvent, useLoad, useMe } from '../components';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

// ───────────── Sign in / first-run ─────────────
// Sample rows shown only in the sign-in illustration. The card is labelled as sample data.
const PREVIEW_MENTIONS = [
  { tone: 'positive', title: 'New economic corridor sparks investor confidence', outlet: 'Demo Daily (sample)', day: '26 May' },
  { tone: 'neutral', title: 'Ministry clarifies timeline for infrastructure project', outlet: 'Demo Business (sample)', day: '25 May' },
  { tone: 'negative', title: 'NGO raises concerns over environmental impact', outlet: 'Demo Wire (sample)', day: '24 May' },
];

const inputClass = 'h-11 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10';

export function Login({ onDone }: { onDone: () => void }) {
  const [showPw, setShowPw] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [f, setF] = useState({ email: '', password: '', name: '', workspace: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const pick = (next: 'login' | 'signup') => {
    setMode(next); setErr(null);
    window.setTimeout(() => emailRef.current?.focus(), 0);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api('POST', mode === 'login' ? '/auth/login' : '/auth/signup', mode === 'login' ? { email: f.email, password: f.password } : f); onDone(); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const stats = [
    { label: 'Languages', big: '3', note: 'Bahasa Malaysia, English and 中文' },
    { label: 'Evidence classes', big: '3', note: 'Measured, analyst-tagged, estimated' },
    { label: 'Evaluation', big: 'AMEC', note: 'Integrated Evaluation Framework' },
    { label: 'Advertising value', big: 'None', note: 'No AVEs, per the Barcelona Principles' },
  ];
  return (
    <div className="min-h-screen bg-white text-neutral-950">
      <div className="mx-auto max-w-[1320px] px-6 pb-12 pt-8 md:px-12 md:pt-12 lg:pt-16">
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:gap-10">
          {/* Hero and sign-in */}
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-neutral-700 sm:text-xs">Malaysian PR intelligence platform</div>
            <h1 className="m-0 mt-4 text-[40px] font-extrabold leading-[1.04] tracking-[-0.035em] text-neutral-950 sm:text-[52px] lg:text-[54px] xl:text-[60px]">
              Smarter PR.
              <span className="block"><span className="text-[#e01b2f]">Stronger</span> Reputation.</span>
            </h1>
            <p className="mb-0 mt-5 max-w-[46ch] text-[17px] leading-relaxed text-neutral-600 sm:text-lg">
              Track, analyse and act on Malaysian media intelligence that drives real PR impact.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-700">
                <Globe className="h-4 w-4" /> Bahasa Malaysia
              </span>
              <div className="flex items-center gap-2" aria-label="Languages covered: English, Bahasa Malaysia and Chinese">
                <span className="rounded-lg bg-neutral-950 px-3.5 py-1.5 text-xs font-semibold text-white">EN</span>
                <span className="rounded-lg border border-neutral-300 px-3.5 py-1.5 text-xs font-semibold text-neutral-700">BM</span>
                <span className="rounded-lg border border-neutral-300 px-3.5 py-1.5 text-xs font-semibold text-neutral-700">中文</span>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <button type="button" onClick={() => pick('login')} className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#e01b2f] px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#c41527] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e01b2f]">
                Sign in <ArrowRight className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => pick('signup')} className="inline-flex h-12 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-6 text-sm font-semibold text-neutral-900 transition-colors hover:border-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900">
                Create workspace <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {/* Sign-in card */}
            <div id="signin" className="mt-8 max-w-[460px] rounded-2xl border border-neutral-200 bg-white p-5 shadow-[0_16px_44px_-24px_rgba(16,24,40,.35)] sm:p-6">
              <h2 className="m-0 text-lg font-bold tracking-tight text-neutral-950">{mode === 'login' ? 'Sign in to Veer' : 'Create your workspace'}</h2>
              <p className="mb-4 mt-1 text-[13px] text-neutral-500">{mode === 'login' ? 'Welcome back. Enter your details to continue.' : 'The first account becomes the workspace owner.'}</p>
              <form className="space-y-3.5" onSubmit={submit}>
                {mode === 'signup' && <>
                  <div>
                    <label htmlFor="n" className="mb-1.5 block text-[13px] font-medium text-neutral-700">Your name</label>
                    <input id="n" required value={f.name} onChange={set('name')} autoComplete="name" className={inputClass} />
                  </div>
                  <div>
                    <label htmlFor="w" className="mb-1.5 block text-[13px] font-medium text-neutral-700">Workspace (your team or agency)</label>
                    <input id="w" required value={f.workspace} onChange={set('workspace')} className={inputClass} />
                  </div>
                </>}
                <div>
                  <label htmlFor="e" className="mb-1.5 block text-[13px] font-medium text-neutral-700">Email</label>
                  <input id="e" ref={emailRef} type="email" required value={f.email} onChange={set('email')} autoComplete="email" className={inputClass} />
                </div>
                <div>
                  <label htmlFor="p" className="mb-1.5 block text-[13px] font-medium text-neutral-700">{mode === 'signup' ? 'Password (10+ characters)' : 'Password'}</label>
                  <div className="relative">
                    <input id="p" type={showPw ? 'text' : 'password'} required minLength={mode === 'signup' ? 10 : 1} value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className={inputClass + ' pr-16'} />
                    <button type="button" aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw} onClick={() => setShowPw((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground">{showPw ? 'Hide' : 'Show'}</button>
                  </div>
                </div>
                {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-800">{err}</div>}
                <button type="submit" disabled={busy} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#e01b2f] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#c41527] disabled:cursor-not-allowed disabled:opacity-60">
                  {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create workspace'} <ArrowRight className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => pick(mode === 'login' ? 'signup' : 'login')} className="block w-full text-center text-xs text-neutral-500 underline-offset-2 hover:text-neutral-900 hover:underline">
                  {mode === 'login' ? 'First time here? Create the first workspace' : 'I already have an account'}
                </button>
              </form>
            </div>
          </div>

          {/* Product illustration card */}
          <div className="min-w-0 lg:sticky lg:top-10">
            <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-[0_28px_70px_-32px_rgba(16,24,40,.35)] sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-950 text-white"><Radar className="h-4 w-4" strokeWidth={2.2} /></span>
                    <span className="text-[24px] font-extrabold leading-none tracking-[-0.04em] text-neutral-950">Veer<span className="text-[#e01b2f]">.</span></span>
                  </div>
                  <div className="mt-1.5 pl-0.5 text-[9.5px] font-semibold uppercase tracking-[0.24em] text-neutral-500">Media intelligence</div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700"><CalendarDays className="h-3.5 w-3.5" /> Last 7 days</span>
              </div>

              <div className="mt-7 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Sentiment overview <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="mt-3 flex h-11 overflow-hidden rounded-lg text-sm font-semibold text-white" role="img" aria-label="Sample sentiment overview: 38% positive, 34% neutral, 28% negative">
                <div className="flex w-[38%] items-center justify-center bg-[#e01b2f]">38%</div>
                <div className="flex w-[34%] items-center justify-center bg-[#b3b3b3]">34%</div>
                <div className="flex w-[28%] items-center justify-center bg-[#2f2f2f]">28%</div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-neutral-600">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#e01b2f]" /> Positive</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#b3b3b3]" /> Neutral</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#2f2f2f]" /> Negative</span>
              </div>

              <div className="my-6 border-t border-neutral-200" />

              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Top mentions <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="mt-3 divide-y divide-neutral-100">
                {PREVIEW_MENTIONS.map((m) => (
                  <div key={m.title} className="flex items-start gap-3 py-3.5 first:pt-1 last:pb-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-neutral-950 text-base font-extrabold text-white">P</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium leading-snug text-neutral-900">{m.title}</div>
                      <div className="mt-1 text-xs text-neutral-500">{m.outlet} · {m.day}</div>
                    </div>
                    <span className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${m.tone === 'positive' ? 'bg-emerald-50 text-emerald-800' : m.tone === 'neutral' ? 'bg-neutral-100 text-neutral-600' : 'bg-red-50 text-red-700'}`}>
                      {m.tone === 'positive' ? 'Positive' : m.tone === 'neutral' ? 'Neutral' : 'Negative'}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mb-0 mt-5 text-[11px] text-neutral-400">Illustration only. Sample data, not live coverage.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1320px] px-6 pt-6 md:px-12">
        <p className="m-0 text-center text-[11px] leading-relaxed text-neutral-500">Enterprise controls: PBKDF2 password hashing, hashed sessions, login throttling, append-only audit trail, scoped API keys, and role-based access. Contact data follows Malaysia PDPA 2010; your organisation stays responsible for lawful basis and retention.</p>
      </div>

      {/* Capability strip (no made-up usage figures) */}
      <div className="border-t border-neutral-200 bg-[#f7f7f8]">
        <div className="mx-auto grid max-w-[1320px] grid-cols-2 gap-x-6 gap-y-8 px-6 py-9 md:px-12 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-500">{s.label}</div>
              <div className="mt-2 text-[34px] font-extrabold leading-none tracking-[-0.03em] text-neutral-950">{s.big}</div>
              <div className="mt-2 text-xs leading-relaxed text-neutral-500">{s.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ───────────── Dashboard ─────────────
const MYT_DAY = (offsetDays = 0) => new Date(Date.now() + 8 * 3600_000 - offsetDays * 86400_000).toISOString().slice(0, 10);

function Sparkline({ values }: { values: number[] }) {
  const w = 240, h = 68, padX = 3, padY = 6;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [padX + (i * (w - 2 * padX)) / Math.max(1, values.length - 1), h - padY - (v / max) * (h - 2 * padY)] as const);
  const line = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${padX},${h - padY} ${line} ${w - padX},${h - padY}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[68px] w-full" role="img" aria-label={`Stories per day for the last 7 days: ${values.join(', ')}`} preserveAspectRatio="none">
      <polygon points={area} style={{ fill: 'color-mix(in oklab, var(--color-primary) 14%, transparent)' }} />
      <polyline points={line} fill="none" style={{ stroke: 'var(--color-primary)' }} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function SentimentDonut({ positive, neutral, negative }: { positive: number; neutral: number; negative: number }) {
  const total = positive + neutral + negative;
  const posPct = total ? Math.round((positive / total) * 100) : 0;
  const pDeg = total ? (positive / total) * 360 : 0;
  const nDeg = total ? (neutral / total) * 360 : 0;
  const bg = total
    ? `conic-gradient(var(--color-ok) 0deg ${pDeg}deg, var(--color-muted-foreground) ${pDeg}deg ${pDeg + nDeg}deg, var(--color-danger) ${pDeg + nDeg}deg 360deg)`
    : 'var(--color-surface-2)';
  return (
    <div className="relative h-[148px] w-[148px] shrink-0 rounded-full" style={{ background: bg }} role="img" aria-label={total ? `Sentiment split: ${positive} positive, ${neutral} neutral, ${negative} negative` : 'No analyst sentiment tags yet'}>
      <div className="absolute inset-[19px] flex flex-col items-center justify-center rounded-full bg-surface">
        <div className="text-[27px] font-bold leading-none tracking-tight tabular-nums">{total ? `${posPct}%` : '—'}</div>
        <div className="mt-1 text-[11px] font-medium text-muted-foreground">{total ? 'Positive' : 'No tags'}</div>
      </div>
    </div>
  );
}

const DASH_TABS = [
  { to: '/', label: 'Overview', icon: Home, end: true },
  { to: '/search', label: 'Mentions', icon: SearchIcon },
  { to: '/insights', label: 'Analytics', icon: BarChart3 },
  { to: '/alerts', label: 'Risk intel', icon: ShieldAlert },
  { to: '/reports', label: 'Reports', icon: FileText },
];

function EmergingPreview() {
  const { data, reload } = useLoad(() => api('GET', '/intel?limit=3'), []);
  useEvent(['articles.new', 'capture.done'], () => reload());
  const stories: any[] = data?.emerging ?? [];
  return (
    <section className="mt-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Emerging stories">
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"><Radar className="h-4 w-4 text-primary" /> Emerging stories</h2>
        <Link to="/emerging" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground no-underline hover:text-foreground">Open Emerging <ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
      {!data ? <div className="mt-3"><Loading /></div> : stories.length === 0 ? (
        <p className="mb-0 mt-3 text-sm text-muted-foreground">No stories are gaining speed right now. Capture runs every 5 minutes.</p>
      ) : (
        <div className="mt-3 divide-y divide-border">
          {stories.map((s: any) => (
            <div key={s.group_id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-bold text-primary tabular-nums">{s.momentum}</span>
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{s.title}</div>
                <div className="mt-1 text-xs text-muted-foreground">Momentum {s.momentum}/100 · {s.outlets_24h} outlets · {s.articles_24h} articles in 24h</div>
              </div>
              <Badge tone={s.risk === 'low' ? 'ok' : s.risk === 'medium' ? 'warn' : 'bad'}>{s.risk} risk</Badge>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function Dashboard() {
  const { me } = useMe();
  const { data, error, loading, reload } = useLoad(() => api('GET', '/dashboard'), []);
  useEvent(['alert.created', 'alert.updated', 'articles.new', 'capture.done', 'task.created', 'approval.updated'], () => reload());
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? 'Could not load the dashboard'} onRetry={reload} />;
  const d = data;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = me.user.name.split(/\s+/)[0];
  const today = new Date().toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });

  // Seven Malaysia Time days of measured stories for the sparkline.
  const byDay = new Map<string, number>((d.timeline_7d ?? []).map((r: any) => [r.day, r.stories]));
  const series = Array.from({ length: 7 }, (_, i) => byDay.get(MYT_DAY(6 - i)) ?? 0);
  const weekTotal = series.reduce((a, b) => a + b, 0);

  const curStories = d.last_24h?.stories ?? 0;
  const prevStories = d.prev_24h?.stories ?? 0;
  const deltaPct = prevStories > 0 ? Math.round(((curStories - prevStories) / prevStories) * 100) : null;

  const s = d.sentiment_7d ?? { articles: 0, tagged: 0, positive: 0, neutral: 0, negative: 0, mixed: 0 };
  const sentBase = s.positive + s.neutral + s.negative;
  const sentRows = [
    { label: 'Positive', count: s.positive, dot: 'var(--color-ok)', pct: sentBase ? Math.round((s.positive / sentBase) * 100) : 0 },
    { label: 'Neutral', count: s.neutral, dot: 'var(--color-muted-foreground)', pct: sentBase ? Math.round((s.neutral / sentBase) * 100) : 0 },
    { label: 'Negative', count: s.negative, dot: 'var(--color-danger)', pct: sentBase ? Math.round((s.negative / sentBase) * 100) : 0 },
  ];

  const sev = d.open_by_severity ?? { critical: 0, high: 0, medium: 0, low: 0 };
  const riskRows = [
    { label: 'High risk', count: sev.critical + sev.high, dot: 'var(--color-danger)' },
    { label: 'Medium risk', count: sev.medium, dot: 'var(--color-warn)' },
    { label: 'Low risk', count: sev.low, dot: 'var(--color-muted-foreground)' },
  ];

  const feeds = d.capture ?? { feeds_enabled: 0, feeds_failing: 0, feeds_without_recent_success: 0, last_run_finished_at: null };
  const feedsOk = feeds.feeds_enabled > 0 && feeds.feeds_failing === 0 && feeds.feeds_without_recent_success === 0;
  const topAlerts: any[] = d.top_alerts ?? [];
  const latest: any[] = d.latest_stories ?? [];
  const toneFor = (sentiment: string) => sentiment === 'positive' ? 'ok' : sentiment === 'negative' ? 'bad' : sentiment === 'mixed' ? 'warn' : '';

  return (
    <div className="relative pb-24">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="m-0 text-[30px] font-bold leading-tight tracking-[-0.025em] text-foreground md:text-[34px]">{greeting}, {firstName}</h1>
          <p className="mb-0 mt-1.5 text-sm text-muted-foreground">Here is what is happening with your monitored landscape today.</p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <Link to="/tasks" className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-muted-foreground no-underline transition-colors hover:text-foreground">
              <ListChecks className="h-3.5 w-3.5" /> My open tasks <strong className="font-semibold text-foreground tabular-nums">{d.my_open_tasks}</strong>
            </Link>
            <Link to="/approvals" className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-muted-foreground no-underline transition-colors hover:text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5" /> Approvals waiting on me <strong className="font-semibold text-foreground tabular-nums">{d.approvals_waiting_on_me}</strong>
            </Link>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground shadow-card">
          <CalendarDays className="h-4 w-4 text-muted-foreground" /> Today · {today}
        </span>
      </div>

      <nav aria-label="Dashboard sections" className="mb-6 mt-5 flex items-center gap-1 overflow-x-auto border-b border-border">
        {DASH_TABS.map((t, i) => (
          <Link
            key={t.to}
            to={t.to}
            className={i === 0
              ? 'inline-flex shrink-0 items-center gap-2 border-b-2 border-primary px-3 pb-2.5 pt-1 text-[13px] font-medium text-primary no-underline'
              : 'inline-flex shrink-0 items-center gap-2 border-b-2 border-transparent px-3 pb-2.5 pt-1 text-[13px] font-medium text-muted-foreground no-underline transition-colors hover:text-foreground'}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </Link>
        ))}
      </nav>

      <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Attention summary
        <span title="Measured from captured coverage. Sentiment is tagged by analysts. Risk flags are open alerts." aria-hidden="true"><Info className="h-3.5 w-3.5" /></span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Media mentions */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Media mentions">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            <Newspaper className="h-4 w-4 text-primary" /> Media mentions
          </div>
          <div className="mt-3 text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums">{curStories}</div>
          <div className="mt-2 text-xs text-muted-foreground">
            {deltaPct !== null ? (
              <span className={deltaPct >= 0 ? 'font-semibold text-ok' : 'font-semibold text-danger'}>{deltaPct >= 0 ? '↑' : '↓'} {Math.abs(deltaPct)}%</span>
            ) : (
              <span className="font-medium text-foreground/80">No prior 24h data</span>
            )}
            <span className="ml-2">vs previous 24 hours · {d.last_24h?.articles ?? 0} articles</span>
          </div>
          <div className="mt-4 flex-1">
            <Sparkline values={series} />
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground"><span>Last 7 days</span><span>{weekTotal} {weekTotal === 1 ? 'story' : 'stories'}</span></div>
          <Link to="/search" className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary no-underline hover:underline">View mentions <ArrowRight className="h-3.5 w-3.5" /></Link>
        </section>

        {/* Sentiment */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Sentiment">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            <Heart className="h-4 w-4 text-primary" /> Sentiment
          </div>
          <div className="my-4 flex justify-center">
            <SentimentDonut positive={s.positive} neutral={s.neutral} negative={s.negative} />
          </div>
          <div className="w-full space-y-1.5 text-xs">
            {sentRows.map((r) => (
              <div key={r.label} className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.dot }} />
                <span className="text-muted-foreground">{r.label}</span>
                <span className="ml-auto font-semibold tabular-nums">{r.count}</span>
                <span className="w-10 text-right tabular-nums text-muted-foreground">{sentBase ? `${r.pct}%` : '—'}</span>
              </div>
            ))}
          </div>
          <p className="mb-0 mt-3 text-[11px] leading-relaxed text-muted-foreground">
            {s.tagged > 0
              ? `Tagged by analysts on ${s.tagged} of ${s.articles} articles in the last 7 days. Sentiment is not set by software.${s.mixed > 0 ? ` Mixed: ${s.mixed}.` : ''}`
              : `No analyst sentiment tags in the last 7 days (${s.articles} ${s.articles === 1 ? 'article' : 'articles'} captured).`}
          </p>
          <Link to="/insights" className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[13px] font-medium text-primary no-underline hover:underline">View sentiment <ArrowRight className="h-3.5 w-3.5" /></Link>
        </section>

        {/* Risk flags */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Risk flags">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            <ShieldAlert className="h-4 w-4 text-danger" /> Risk flags
          </div>
          <div className="mt-3 text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums" style={d.open_alerts ? { color: 'var(--color-danger)' } : undefined}>{d.open_alerts}</div>
          <div className="mt-2 text-xs text-muted-foreground">
            {d.open_critical_alerts > 0 ? <span className="font-semibold text-danger">{d.open_critical_alerts} critical</span> : <span className="font-medium text-foreground/80">{d.open_alerts ? 'Open alerts' : 'No open alerts'}</span>}
            <span className="ml-2">unresolved signals</span>
          </div>
          <div className="mt-4 space-y-2 text-xs">
            {riskRows.map((r) => (
              <div key={r.label} className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: r.dot }} />
                <span className="text-muted-foreground">{r.label}</span>
                <span className="ml-auto font-semibold tabular-nums">{r.count}</span>
              </div>
            ))}
          </div>
          <Link to="/alerts" className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[13px] font-medium text-primary no-underline hover:underline">View risk intel <ArrowRight className="h-3.5 w-3.5" /></Link>
        </section>
      </div>

      {/* Top mentions */}
      <section className="mt-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Top mentions">
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Top mentions</h2>
          <Link to="/search" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground no-underline hover:text-foreground">View all mentions <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        {latest.length ? (
          <div className="mt-3 divide-y divide-border">
            {latest.map((a) => (
              <div key={a.id} className="flex items-start gap-3 py-3 first:pt-1">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-sm font-bold uppercase text-foreground">{a.outlet_name.slice(0, 1)}</span>
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
                    {a.url && !a.url.includes('demo.invalid') ? <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-foreground no-underline hover:text-primary hover:underline">{a.title}</a> : a.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>{a.outlet_name}</span><span>·</span><span>{fmtDate(a.ts)}</span>
                    {a.origin === 'demo' && <Badge tone="demo">Sample data</Badge>}
                  </div>
                </div>
                <div className="shrink-0 pt-0.5">
                  {a.sentiment ? <Badge tone={toneFor(a.sentiment)}>{a.sentiment.charAt(0).toUpperCase() + a.sentiment.slice(1)}</Badge> : <span className="text-[11px] text-muted-foreground">Not tagged</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-3"><Empty><Newspaper className="h-5 w-5 opacity-60" /> No coverage captured yet. Add feeds in <Link to="/sources">Sources</Link> or add a clipping by hand.</Empty></div>
        )}
        <Link to="/search" className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary no-underline hover:underline">View all mentions ({d.total_stories ?? 0}) <ArrowRight className="h-3.5 w-3.5" /></Link>
      </section>

      <EmergingPreview />

      {/* Risk intelligence */}
      <section className="mt-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Risk intelligence">
        <div className="flex items-center justify-between gap-3">
          <h2 className="m-0 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"><ShieldAlert className="h-4 w-4 text-danger" /> Risk intelligence</h2>
          <Link to="/alerts" className="text-xs font-medium text-muted-foreground no-underline hover:text-foreground">View all</Link>
        </div>
        {topAlerts.length ? (
          <div className="mt-3 space-y-3">
            {topAlerts.map((a) => (
              <Link key={a.id} to="/alerts" className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5 text-foreground no-underline transition-colors hover:border-primary/40">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-danger/30 bg-danger/10 text-danger"><AlertTriangle className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium leading-snug">{a.title}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{a.rule_name}{a.detail?.reason ? ` · ${a.detail.reason}` : ''} · {fmtDate(a.triggered_at)}</div>
                </div>
                <SeverityBadge s={a.severity} />
              </Link>
            ))}
          </div>
        ) : (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5 text-sm text-muted-foreground">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ok/30 bg-ok/10 text-ok"><ShieldAlert className="h-4 w-4" /></span>
            No open alerts. Nothing needs action now.
          </div>
        )}
        {!feedsOk && (
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-warn/30 bg-warn/5 px-3.5 py-2.5 text-xs text-warn">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {feeds.feeds_enabled === 0
              ? 'No live sources are enabled, so nothing is captured automatically.'
              : `Source health: ${feeds.feeds_enabled} live · ${feeds.feeds_failing} failing · ${feeds.feeds_without_recent_success} stale.`}
            <Link to="/sources" className="font-medium underline">Open Sources</Link>
          </div>
        )}
        {feedsOk && <p className="mb-0 mt-3 text-[11px] text-muted-foreground">Capture: {feeds.feeds_enabled} sources live, all healthy. Last run {fmtDate(feeds.last_run_finished_at)}.</p>}
      </section>

      {/* Quick actions */}
      <section className="mt-4 rounded-2xl border border-border bg-surface p-5 shadow-card" aria-label="Quick actions">
        <h2 className="m-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Quick actions</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {([
            ['/reports', 'Create report', FileText],
            ['/alerts', 'Set alert', Bell],
            ['/search', 'Search', SearchIcon],
            ['/tasks', 'My tasks', ListChecks],
            ['/insights', 'Insights', BarChart3],
          ] as const).map(([to, label, Icon]) => (
            <Link key={to} to={to} className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-2/40 px-3 py-2.5 text-[13px] font-medium text-foreground no-underline transition-colors hover:border-primary/40 hover:bg-surface-2">
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" /> <span className="truncate">{label}</span>
            </Link>
          ))}
          <a href="/api/articles/export.csv" className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-2/40 px-3 py-2.5 text-[13px] font-medium text-foreground no-underline transition-colors hover:border-primary/40 hover:bg-surface-2">
            <Download className="h-4 w-4 shrink-0 text-muted-foreground" /> <span className="truncate">Export CSV</span>
          </a>
        </div>
      </section>

      {/* Floating briefing button, like the assistant button in the reference */}
      <Link to="/briefing" aria-label="Open daily briefing" title="Daily briefing" className="fixed bottom-6 right-6 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-teal-600 text-white shadow-[0_10px_30px_-6px_rgba(20,184,166,.85)] ring-4 ring-teal-400/20 transition-transform hover:scale-105">
        <Sparkles className="h-6 w-6" />
      </Link>
    </div>
  );
}

// ───────────── Search ─────────────
const LANGS = ['ms', 'en', 'zh'];
const KINDS = ['online', 'wire', 'print', 'broadcast', 'blog', 'social'];
const SOURCE_TYPES = ['news', 'social', 'chat', 'forum', 'darkweb'];

export function Search() {
  const canWrite = useCan('analyst');
  const [q, setQ] = useState('');
  const [langs, setLangs] = useState<string[]>([]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [sourceTypes, setSourceTypes] = useState<string[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [grouped, setGrouped] = useState(true);
  const [campaign, setCampaign] = useState('');
  const [submitted, setSubmitted] = useState({ q: '', langs: [] as string[], kinds: [] as string[], sourceTypes: [] as string[], from: '', to: '', grouped: true, campaign: '' });
  const [offset, setOffset] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  const saved = useLoad(() => api('GET', '/saved-searches'), []);
  const camps = useLoad(() => api('GET', '/campaigns'), []);
  const res = useLoad(
    () => api('GET', '/articles' + qs({ q: submitted.q, lang: submitted.langs, kind: submitted.kinds, source_type: submitted.sourceTypes, from: submitted.from && `${submitted.from}T00:00:00+08:00`, to: submitted.to && `${submitted.to}T23:59:59+08:00`, grouped: submitted.grouped ? '1' : '0', campaign: submitted.campaign, limit: 25, offset })),
    [JSON.stringify(submitted), offset],
  );
  const toggle = (arr: string[], v: string, set: (x: string[]) => void) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const run = (e?: React.FormEvent) => { e?.preventDefault(); setOffset(0); setSubmitted({ q, langs, kinds, sourceTypes, from, to, grouped, campaign }); };
  const clearAll = () => { setQ(''); setLangs([]); setKinds([]); setSourceTypes([]); setFrom(''); setTo(''); setCampaign(''); setGrouped(true); setOffset(0); setSubmitted({ q: '', langs: [], kinds: [], sourceTypes: [], from: '', to: '', grouped: true, campaign: '' }); };
  const apply = (s: any) => { setQ(s.query); setLangs(s.filters.languages ?? []); setKinds(s.filters.kinds ?? []); setSourceTypes(s.filters.source_types ?? []); setOffset(0); setSubmitted({ q: s.query, langs: s.filters.languages ?? [], kinds: s.filters.kinds ?? [], sourceTypes: s.filters.source_types ?? [], from, to, grouped, campaign }); };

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
          <Button type="button" variant="ghost" style={{ alignSelf: 'end' }} onClick={clearAll}>Clear</Button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          Words are ANDed. Use <code>OR</code> for alternatives (put each language's name for a brand on one line), <code>"quotes"</code> for an exact phrase, <code>-word</code> to exclude. Chinese needs 2+ characters; Traditional and Simplified match each other for common characters.
        </p>
        <div className="row">
          <div><Label className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Language</Label><div className="flex flex-wrap gap-s2">{LANGS.map((l) => <Button size="sm" variant={langs.includes(l) ? 'default' : 'outline'} className="rounded-full" type="button" key={l} aria-pressed={langs.includes(l)} onClick={() => toggle(langs, l, setLangs)}>{LANG_LABEL[l]}</Button>)}</div></div>
          <div><Label className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Channel</Label><div className="flex flex-wrap gap-s2">{KINDS.map((k) => <Button size="sm" variant={kinds.includes(k) ? 'default' : 'outline'} className="rounded-full" type="button" key={k} aria-pressed={kinds.includes(k)} onClick={() => toggle(kinds, k, setKinds)}>{KIND_LABEL[k]}</Button>)}</div></div>
          <div><Label className="mb-s1 block text-[0.85rem] font-normal text-muted-foreground">Source type</Label><div className="flex flex-wrap gap-s2">{SOURCE_TYPES.map((k) => <Button size="sm" variant={sourceTypes.includes(k) ? 'default' : 'outline'} className="rounded-full" type="button" key={k} aria-pressed={sourceTypes.includes(k)} onClick={() => toggle(sourceTypes, k, setSourceTypes)}>{SOURCE_TYPE_LABEL[k]}</Button>)}</div></div>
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
              <span>{r.outlet_name}</span><KindBadge k={r.kind} /><SourceTypeBadge t={r.source_type} />{r.author && <span>by {r.author}</span>}<LangBadge l={r.language} />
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
  const [sevFilter, setSevFilter] = useState('');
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
      <PageHeader title="Alerts" description="Crisis signals from your rules, with an audit trail for every decision." actions={<Button asChild variant="secondary"><Link to="/setup">Notification settings</Link></Button>} />
      <ErrorBox message={err ?? list.error ?? rules.error} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-card">
          {['open', 'acknowledged', 'resolved'].map((s) => <Button size="sm" variant={status === s ? 'default' : 'ghost'} className="h-8 rounded-lg px-3 capitalize" key={s} aria-pressed={status === s} onClick={() => setStatus(s)}>{s}</Button>)}
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">Severity
          {['', 'critical', 'high', 'medium', 'low'].map((s) => <Button key={s || 'all'} size="sm" variant={sevFilter === s ? 'default' : 'outline'} className="h-7 rounded-full px-2.5 capitalize" aria-pressed={sevFilter === s} onClick={() => setSevFilter(s)}>{s || 'All'}</Button>)}
        </div>
      </div>
      <Card>
        {list.loading ? <Loading /> : !(list.data?.alerts ?? []).filter((a: any) => !sevFilter || a.severity === sevFilter).length ? <Empty>No {status} alerts{sevFilter ? ` with ${sevFilter} severity` : ''}.</Empty> : (list.data?.alerts ?? []).filter((a: any) => !sevFilter || a.severity === sevFilter).map((a: any) => (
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
