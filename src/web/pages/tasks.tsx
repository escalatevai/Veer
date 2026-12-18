import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, ListChecks } from 'lucide-react';
import { api, fmtDay } from '../api';
import { Badge, Card, Empty, ErrorBox, Field, Loading, Notice, PageHeader, Select, Stat, useCan, useLoad, useMe } from '../components';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const STATUS_LABEL: Record<string, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };
const STATUS_OPTIONS = [
  { value: 'todo', label: 'To do' },
  { value: 'doing', label: 'Doing' },
  { value: 'done', label: 'Done' },
];
const EMPTY_FORM = (meId: string) => ({ title: '', description: '', campaign_id: '', assignee_id: meId, due_at: '' });

export function Tasks() {
  const { me } = useMe();
  const canEdit = useCan('analyst');
  const [tab, setTab] = useState<'mine' | 'all'>('mine');
  const [status, setStatus] = useState<'open' | 'todo' | 'doing' | 'done'>('open');
  const [text, setText] = useState('');
  const list = useLoad(() => api('GET', `/tasks${tab === 'mine' ? '?assignee=me' : ''}`), [tab]);
  const camps = useLoad(() => api('GET', '/campaigns'), []);
  const members = useLoad(() => api('GET', '/workspace/members'), []);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [f, setF] = useState(() => EMPTY_FORM(me.user.id));

  const setStatusOf = async (id: string, s: string) => {
    if (busyId) return;
    setBusyId(id);
    try { await api('PATCH', `/tasks/${id}`, { status: s }); setErr(null); list.reload(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusyId(null); }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      await api('POST', '/tasks', {
        title: f.title,
        description: f.description || null,
        campaign_id: f.campaign_id || null,
        assignee_id: f.assignee_id || null,
        due_at: f.due_at ? new Date(`${f.due_at}T23:59:00+08:00`).toISOString() : null,
      });
      const assignee = members.data?.members?.find((m: any) => m.id === f.assignee_id)?.name;
      setF(EMPTY_FORM(me.user.id));
      setStatus('open');
      setInfo(!f.assignee_id ? 'Task added as unassigned.' : f.assignee_id === me.user.id ? 'Task added to your list.' : `Task added and assigned to ${assignee ?? 'a teammate'}. Switch to All tasks to see it.`);
      setErr(null);
      list.reload();
    } catch (x) { setErr((x as Error).message); }
    finally { setCreating(false); }
  };

  if (list.loading && !list.data) return <Loading />;
  if (list.error || !list.data) return <ErrorBox message={list.error ?? 'Could not load tasks'} />;

  const now = Date.now();
  const all = (list.data.tasks ?? []) as any[];
  const visible = all.filter((t) => {
    const q = text.trim().toLowerCase();
    if (q && !`${t.title} ${t.description ?? ''} ${t.campaign_name ?? ''}`.toLowerCase().includes(q)) return false;
    if (status === 'done') return t.status === 'done';
    if (status === 'open') return t.status !== 'done';
    return t.status === status;
  });
  const open = all.filter((t) => t.status !== 'done');
  const dueAt = (t: any) => (t.due_at ? new Date(t.due_at).getTime() : NaN);
  const isOverdue = (t: any) => t.status !== 'done' && dueAt(t) < now;
  const overdue = open.filter(isOverdue);
  const dueSoon = open.filter((t) => { const d = dueAt(t); return d >= now && d - now < 48 * 3600_000; });

  return (
    <>
      <PageHeader
        title="Tasks"
        description="Everything assigned to you and your team, across every campaign. Update the status as work moves."
      />
      <ErrorBox message={err} />
      {info && <Notice role="status">{info}</Notice>}

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Stat value={open.length} label={tab === 'mine' ? 'My open tasks' : 'Open tasks'} icon={ListChecks} hint="Not done yet" />
        <Stat value={overdue.length} label="Overdue" icon={AlertTriangle} tone={overdue.length ? 'danger' : undefined} hint="Past the due date" />
        <Stat value={dueSoon.length} label="Due in 48 hours" icon={Clock} hint="Coming up next" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input aria-label="Filter tasks by text" placeholder="Filter by title or details…" value={text} onChange={(e) => setText(e.target.value)} className="w-full sm:w-64" />
        <div className="flex flex-wrap items-center justify-between gap-3 flex-1">
        <div className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-card">
          {([['mine', 'Assigned to me'], ['all', 'All tasks']] as const).map(([t, label]) => (
            <Button key={t} size="sm" variant={tab === t ? 'default' : 'ghost'} className="h-8 rounded-lg px-3" aria-pressed={tab === t} onClick={() => { setTab(t); setInfo(null); }}>
              {label}
            </Button>
          ))}
        </div>
        <div className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-card">
          {(['open', 'todo', 'doing', 'done'] as const).map((s) => (
            <Button key={s} size="sm" variant={status === s ? 'default' : 'ghost'} className="h-8 rounded-lg px-3" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'open' ? 'Open' : STATUS_LABEL[s]}
            </Button>
          ))}
        </div>
        </div>
      </div>

      <Card>
        {visible.length === 0 ? (
          <Empty>
            <CheckCircle2 className="h-5 w-5 opacity-60" />
            {tab === 'mine'
              ? status === 'done' ? 'No completed tasks assigned to you yet.' : 'Nothing assigned to you here. Switch to All tasks to see the team queue.'
              : 'No tasks in this view.'}
          </Empty>
        ) : visible.map((t) => {
          const late = isOverdue(t);
          return (
            <div key={t.id} className="story">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`title text-[15px] ${t.status === 'done' ? 'text-muted-foreground line-through' : ''}`}>{t.title}</span>
                    <Badge tone={t.status === 'done' ? 'ok' : t.status === 'doing' ? 'warn' : ''}>{STATUS_LABEL[t.status] ?? t.status}</Badge>
                    {late && <Badge tone="bad">Overdue</Badge>}
                    {t.alert_id && <Badge tone="ai">From alert</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>Assigned to {t.assignee_id === me.user.id ? 'you' : t.assignee_name ?? 'nobody yet'}</span>
                    {t.campaign_id && <><span>·</span><Link to={`/campaigns/${t.campaign_id}`} className="font-medium">{t.campaign_name ?? 'Campaign'}</Link></>}
                    {t.due_at && <><span>·</span><span className={late ? 'font-medium text-danger' : ''}>Due {fmtDay(t.due_at)}</span></>}
                  </div>
                  {t.description && <p className="mb-0 mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{t.description}</p>}
                </div>
                {canEdit && (
                  <div className="flex shrink-0 items-center gap-2">
                    {t.status !== 'done' && (
                      <Button size="sm" variant="secondary" className="h-8" disabled={busyId === t.id} onClick={() => setStatusOf(t.id, 'done')}>Mark done</Button>
                    )}
                    <Select aria-label={`Status of ${t.title}`} className="h-8 w-[110px]" value={t.status} onChange={(v) => setStatusOf(t.id, v)} options={STATUS_OPTIONS} />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </Card>

      {canEdit && (
        <Card title="New task" description="Assign work to a teammate, with an optional campaign and due date.">
          <form className="stack" onSubmit={create}>
            <Field id="ntt" label="Title"><Input id="ntt" required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field id="ntd" label="Details (optional)"><Textarea id="ntd" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <div className="row">
              <Field id="nta" label="Assignee">
                <Select id="nta" value={f.assignee_id} onChange={(v) => setF({ ...f, assignee_id: v })} options={[{ value: '', label: 'Unassigned' }, ...(members.data?.members ?? []).map((m: any) => ({ value: m.id, label: m.id === me.user.id ? `${m.name} (me)` : m.name }))]} />
              </Field>
              <Field id="ntc" label="Campaign (optional)">
                <Select id="ntc" value={f.campaign_id} onChange={(v) => setF({ ...f, campaign_id: v })} options={[{ value: '', label: 'None' }, ...(camps.data?.campaigns ?? []).map((c: any) => ({ value: c.id, label: c.name }))]} />
              </Field>
              <Field id="ntu" label="Due (optional)"><Input id="ntu" type="date" value={f.due_at} onChange={(e) => setF({ ...f, due_at: e.target.value })} /></Field>
            </div>
            <div><Button variant="secondary" disabled={creating}>{creating ? 'Adding…' : 'Add task'}</Button></div>
          </form>
        </Card>
      )}
    </>
  );
}
