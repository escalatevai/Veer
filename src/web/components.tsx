import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight, BarChart3, Bell, CheckCircle2, Command, FileText, FolderKanban, LayoutDashboard, ListChecks, Loader2, LogOut, Moon,
  Flame, Newspaper, Radar, Radio, Rss, Search, Settings, Sparkles, Sun, Target, Users, type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { api, fmtDay, LANG_LABEL, KIND_LABEL, SOURCE_TYPE_LABEL } from './api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card as UiCard } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select as UiSelect, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// ───────────── Session ─────────────
export interface Me {
  user: { id: string; name: string; email: string };
  role: 'viewer' | 'analyst' | 'manager' | 'owner';
  workspace: { id: string; name: string; require_approval_to_share: boolean; webhook_configured: boolean; ai_enabled: boolean; ai_daily_limit: number; retention_days: number | null };
}
const RANK = { viewer: 0, analyst: 1, manager: 2, owner: 3 } as const;
export const MeContext = createContext<{ me: Me; reload: () => void } | null>(null);
export const useMe = () => useContext(MeContext)!;
export const useCan = (min: keyof typeof RANK) => RANK[useMe().me.role] >= RANK[min];

// ───────────── Data hook ─────────────
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const run = useCallback(() => {
    setLoading(true);
    fn().then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message)).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(run, [run]);
  return { data, error, loading, reload: run };
}

// ───────────── Brand & layout primitives ─────────────
export function BrandMark({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#14b8a6_0%,#0f766e_60%,#134e4a_100%)] text-white shadow-sm', className)}>
      <Radar className="h-[18px] w-[18px]" strokeWidth={2.2} />
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <h1 className="m-0 text-2xl font-semibold leading-tight tracking-tight text-foreground md:text-[28px]">{title}</h1>
        {description && <div className="max-w-2xl text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ───────────── Primitives ─────────────
export const ErrorBox = ({ message, onRetry }: { message?: string | null; onRetry?: () => void }) =>
  message ? (
    <Alert variant="destructive" className="my-s3 flex flex-wrap items-center justify-between gap-3 rounded-xl border-danger/40 bg-danger/5 text-danger">
      <AlertDescription>{message}</AlertDescription>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}
    </Alert>
  ) : null;

/** Skeleton loading: calm placeholder blocks instead of a bare spinner. */
export const Loading = () => (
  <div className="space-y-3" role="status" aria-label="Loading">
    <div className="skeleton h-5 w-40" />
    <div className="skeleton h-24 w-full" />
    <div className="skeleton h-24 w-full" />
    <span className="sr-only">Loading…</span>
  </div>
);

export const Spinner = () => (
  <span className="inline-flex items-center gap-2 text-sm text-muted-foreground" role="status">
    <Loader2 className="h-4 w-4 animate-spin" /> Loading…
  </span>
);

export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export function Card({ title, description, children, actions, className }: {
  title?: ReactNode; description?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string;
}) {
  return (
    <UiCard className={cn('mb-4 gap-0 rounded-xl border-border bg-surface p-5 shadow-card', className)}>
      {(title || description || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            {title && <h3 className="m-0 text-[15px] font-semibold tracking-tight text-foreground">{title}</h3>}
            {description && <p className="m-0 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </UiCard>
  );
}

export const Badge = ({ children, tone = '' }: { children: ReactNode; tone?: string }) => <span className={`badge ${tone}`}>{children}</span>;

export const SeverityBadge = ({ s }: { s: string }) => <Badge tone={s}>{s}</Badge>;
export const LangBadge = ({ l }: { l: string }) => <Badge>{LANG_LABEL[l] ?? l}</Badge>;
export const KindBadge = ({ k }: { k: string }) => <Badge>{KIND_LABEL[k] ?? k}</Badge>;
export const SourceTypeBadge = ({ t }: { t?: string | null }) => <Badge tone="info">{SOURCE_TYPE_LABEL[t ?? 'news'] ?? t ?? 'news'}</Badge>;

/** Verification freshness, always shown with its date so "verified" is never an unqualified claim. */
export function Freshness({ f, at }: { f: string; at?: string | null }) {
  const tone = f === 'current' ? 'ok' : f === 'aging' ? 'warn' : f === 'stale' ? 'bad' : '';
  const text = f === 'unverified' ? 'Never verified' : `${f === 'current' ? 'Verified' : f === 'aging' ? 'Verified, ageing' : 'Stale'} ${fmtDay(at)}`;
  return <Badge tone={tone}>{text}</Badge>;
}

export function Field({ label, children, id }: { label: string; children: ReactNode; id: string }) {
  return (
    <div className="field">
      <Label htmlFor={id} className="mb-s1 block text-[0.8125rem] font-normal text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

/** Informational or warning banner, built on the shadcn Alert. */
export function Notice({ children, role }: { children: ReactNode; role?: string }) {
  return (
    <Alert role={role} className="my-s3 rounded-xl border border-l-4 border-border border-l-warn bg-surface">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

/** Native-style select built on the shadcn Select. Empty string maps to a sentinel because Radix reserves it. */
export function Select({ id, value, onChange, options, 'aria-label': ariaLabel, className }: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  'aria-label'?: string;
  className?: string;
}) {
  const NONE = '__none__';
  const enc = (v: string) => (v === '' ? NONE : v);
  const dec = (v: string) => (v === NONE ? '' : v);
  return (
    <UiSelect value={enc(value)} onValueChange={(v) => onChange(dec(v))}>
      <SelectTrigger id={id} aria-label={ariaLabel} className={className ?? 'w-full'}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => <SelectItem key={o.value} value={enc(o.value)}>{o.label}</SelectItem>)}
      </SelectContent>
    </UiSelect>
  );
}

export function Stat({ value, label, tone, icon: Icon, hint }: {
  value: ReactNode; label: string; tone?: string; icon?: LucideIcon; hint?: ReactNode;
}) {
  return (
    <div className="card m-0 flex flex-col justify-between gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="text-xs font-medium tracking-wide text-muted-foreground">{label}</div>
        {Icon && (
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-[18px] w-[18px]" />
          </div>
        )}
      </div>
      <div>
        <div className="num text-[28px] font-semibold leading-none tracking-tight tabular-nums" style={tone ? { color: `var(--color-${tone})` } : undefined}>{value}</div>
        {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );
}

export function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="stack">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="row between small"><span>{r.label}</span><strong className="tabular-nums">{r.value}</strong></div>
          <div className="bar mt-1" aria-hidden="true"><span style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

export async function confirmThen(msg: string, fn: () => Promise<unknown>, onErr: (m: string) => void, done?: () => void) {
  if (!window.confirm(msg)) return;
  try { await fn(); done?.(); } catch (e) { onErr((e as Error).message); }
}

// ───────────── Realtime ─────────────
export interface RtEvent { type: string; [k: string]: unknown }
/** Subscribe to server-pushed events (alerts, new coverage...). Falls back silently if the socket is down. */
export function useEvent(types: string[], fn: () => void) {
  useEffect(() => {
    const h = (e: Event) => { if (types.includes((e as CustomEvent<RtEvent>).detail.type)) fn(); };
    window.addEventListener('veer:event', h);
    return () => window.removeEventListener('veer:event', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fn]);
}

function useRealtime(onToast: (t: { id: number; sev: string; text: string }) => void) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    let ws: WebSocket | null = null; let stop = false; let retry = 1000; let hb: number; let timer: number;
    const connect = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/realtime`);
      ws.onopen = () => { setLive(true); retry = 1000; hb = window.setInterval(() => ws?.readyState === 1 && ws.send('ping'), 30000); };
      ws.onmessage = (m) => {
        if (m.data === 'pong') return;
        try {
          const ev = JSON.parse(m.data) as RtEvent;
          window.dispatchEvent(new CustomEvent('veer:event', { detail: ev }));
          if (ev.type === 'alert.created') onToast({ id: Date.now(), sev: String(ev.severity), text: String(ev.title) });
        } catch { /* ignore malformed */ }
      };
      ws.onclose = () => { setLive(false); window.clearInterval(hb); if (!stop) { timer = window.setTimeout(connect, retry); retry = Math.min(retry * 2, 30000); } };
    };
    connect();
    return () => { stop = true; window.clearTimeout(timer); window.clearInterval(hb); ws?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return live;
}

// ───────────── Navigation & shell ─────────────
interface NavItem { to: string; label: string; icon: LucideIcon; min?: keyof typeof RANK; hint: string }
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, hint: 'Workspace overview' },
      { to: '/briefing', label: 'Daily briefing', icon: Newspaper, hint: '24-hour coverage summary and AI draft' },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/emerging', label: 'Emerging', icon: Flame, hint: 'Stories gaining speed in the last 24 hours' },
      { to: '/insights', label: 'Insights', icon: BarChart3, hint: 'Coverage trends, share of voice and sentiment' },
      { to: '/search', label: 'Search', icon: Search, hint: 'Find coverage in BM, EN and 中文' },
      { to: '/alerts', label: 'Alerts', icon: Bell, hint: 'Crisis rules and open alerts' },
      { to: '/ai', label: 'AI review', icon: Sparkles, min: 'analyst', hint: 'Accept or reject AI suggestions' },
    ],
  },
  {
    label: 'Work',
    items: [
      { to: '/tasks', label: 'Tasks', icon: ListChecks, hint: 'Tasks assigned to you across campaigns' },
      { to: '/campaigns', label: 'Campaigns', icon: FolderKanban, hint: 'Shared folders, tasks and approvals' },
      { to: '/reports', label: 'Reports', icon: FileText, hint: 'Client-ready coverage reports' },
      { to: '/amec', label: 'AMEC', icon: Target, hint: 'AMEC evaluation framework: outputs, outtakes, outcomes, impact' },
      { to: '/approvals', label: 'Approvals', icon: CheckCircle2, hint: 'Review statements and reports in order' },
    ],
  },
  {
    label: 'Data',
    items: [
      { to: '/sources', label: 'Sources', icon: Rss, hint: 'Live sources, health and clippings' },
      { to: '/contacts', label: 'Contacts', icon: Users, min: 'analyst', hint: 'Media contacts with provenance' },
    ],
  },
  { label: 'Admin', items: [{ to: '/setup', label: 'Setup', icon: Settings, hint: 'Entities, team, workspace and audit' }] },
];

const allNav = () => NAV_GROUPS.flatMap((g) => g.items);

function pageTitle(pathname: string): string {
  const match = allNav().filter((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to))).sort((a, b) => b.to.length - a.to.length)[0];
  return match?.label ?? 'Workspace';
}

function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { me } = useMe();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const items = allNav().filter((n) => !n.min || RANK[me.role] >= RANK[n.min]);
  const filtered = items.filter((n) => `${n.label} ${n.hint}`.toLowerCase().includes(q.trim().toLowerCase()));
  const go = (to: string) => { onOpenChange(false); setQ(''); nav(to); };
  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setQ(''); }}>
      <DialogContent className="gap-0 overflow-hidden border-border p-0 shadow-pop sm:max-w-[560px]" showCloseButton={false}>
        <DialogTitle className="sr-only">Go to page</DialogTitle>
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages and actions…" aria-label="Search pages" className="h-12 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent" />
          <kbd className="hidden rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted-foreground sm:block">ESC</kbd>
        </div>
        <div className="max-h-[340px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">No page matches “{q}”.</p>
          ) : filtered.map((n) => (
            <button key={n.to} type="button" onClick={() => go(n.to)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground"><n.icon className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">{n.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{n.hint}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-border bg-surface-2/60 px-4 py-2.5 text-[11px] text-muted-foreground">
          <span>{items.length} destinations</span>
          <span className="flex items-center gap-1"><Command className="h-3 w-3" /> K to open</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Layout() {
  const { me } = useMe();
  const location = useLocation();
  const [toasts, setToasts] = useState<{ id: number; sev: string; text: string }[]>([]);
  const live = useRealtime((t) => { setToasts((x) => [...x.slice(-3), t]); window.setTimeout(() => setToasts((x) => x.filter((y) => y.id !== t.id)), 12000); });
  const [cmdOpen, setCmdOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('veer:theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'dark';
  });
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    localStorage.setItem('veer:theme', theme);
  }, [theme]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdOpen((v) => !v); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const initials = me.user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || 'V';
  const title = pageTitle(location.pathname);

  return (
    <div className="layout flex min-h-screen bg-background text-foreground">
      <a className="skip" href="#main">Skip to content</a>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.sev}`} role="status"><strong>New {t.sev} alert</strong><br />{t.text}</div>)}
      </div>

      <aside className="app-sidebar sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col border-r border-border bg-surface/85 px-4 py-5 backdrop-blur md:flex">
        <div className="flex items-center gap-2.5 px-1">
          <BrandMark />
          <div className="leading-tight">
            <div className="text-[15px] font-semibold tracking-tight">Veer</div>
            <div className="text-[11px] text-muted-foreground">Media intelligence</div>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-border bg-surface-2/60 px-3 py-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">{me.workspace.name.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[13px] font-medium">{me.workspace.name}</div>
            <div className="text-[11px] capitalize text-muted-foreground">{me.role} workspace</div>
          </div>
        </div>

        <nav aria-label="Main" className="mt-5 flex-1 space-y-5 overflow-y-auto pr-1">
          {NAV_GROUPS.map((g) => {
            const items = g.items.filter((n) => !n.min || RANK[me.role] >= RANK[n.min]);
            if (!items.length) return null;
            return (
              <div key={g.label}>
                <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/80">{g.label}</div>
                <div className="space-y-0.5">
                  {items.map((n) => (
                    <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cn('nav-link', isActive && 'active')}>
                      <n.icon className="h-4 w-4 shrink-0" />
                      {n.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex items-center gap-2 px-1 text-[11px] text-muted-foreground" title="Alerts and new coverage appear without refreshing">
            <Radio className={cn('h-3.5 w-3.5', live ? 'text-ok' : 'text-warn')} />
            {live ? 'Live updates on' : 'Reconnecting…'}
          </div>
          <div className="px-1 text-[11px] leading-relaxed text-muted-foreground">
            Capture every 5 minutes · Veer enterprise workspace
          </div>
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-surface px-2.5 py-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#14b8a6,#0f766e)] text-xs font-semibold text-white">{initials}</span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-medium">{me.user.name}</div>
              <div className="truncate text-[11px] text-muted-foreground">{me.user.email}</div>
            </div>
            <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground" onClick={async () => { await api('POST', '/auth/logout'); window.location.href = '/'; }}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-topbar sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/80 px-4 backdrop-blur md:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="h-8 w-8 rounded-lg md:hidden" />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[13px] font-medium text-foreground">{title}</div>
              <div className="hidden truncate text-[11px] text-muted-foreground sm:block">{me.workspace.name}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setCmdOpen(true)} className="flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-foreground">
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Jump to…</span>
              <kbd className="hidden rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[10px] sm:inline-flex sm:items-center sm:gap-0.5"><Command className="h-2.5 w-2.5" />K</kbd>
            </button>
            <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title="Toggle theme" className="h-9 w-9 text-muted-foreground hover:text-foreground" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </header>

        <nav aria-label="Main mobile" className="app-mobile-nav flex items-center gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2 md:hidden">
          {allNav().filter((n) => !n.min || RANK[me.role] >= RANK[n.min]).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cn('flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium no-underline', isActive ? 'bg-primary/10 text-primary' : 'text-muted-foreground')}>
              <n.icon className="h-3.5 w-3.5" />{n.label}
            </NavLink>
          ))}
        </nav>

        <main id="main" className="main"><Outlet /></main>
      </div>
      <CommandPalette open={cmdOpen} onOpenChange={setCmdOpen} />
    </div>
  );
}

