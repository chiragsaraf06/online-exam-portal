import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, message, type Exam, type Page } from '../api/client';
import { useAuth } from '../auth';
import { Card } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';
import { Icon } from '../ui/Icon';
import { ConfirmDialog } from '../ui/ConfirmDialog';

type Stats = { exams: string; students: string; submissions: string; average_score: string | null };
type FormData = { title: string; description: string; durationMinutes: string; totalMarks: string; passingMarks: string; startsAt: string; endsAt: string };
type PendingAction = { kind: 'delete' | 'unpublish'; exam: Exam } | null;
const blank: FormData = { title: '', description: '', durationMinutes: '30', totalMarks: '100', passingMarks: '40', startsAt: '', endsAt: '' };
const datetime = (value: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

export default function AdminDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [form, setForm] = useState<FormData>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'DRAFT' | 'PUBLISHED'>('ALL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [s, e] = await Promise.all([api<Stats>('/admin/stats'), api<Page<Exam>>(`/admin/exams?page=${page}`)]);
      setStats(s); setExams(e.items); setHasMore(e.hasMore);
    } finally { setLoading(false); }
  }, [page]);
  useEffect(() => { refresh().catch(e => setError(message(e))); }, [refresh]);
  const shown = exams.filter(e => (filter === 'ALL' || e.status === filter) && `${e.title} ${e.description}`.toLowerCase().includes(search.trim().toLowerCase()));
  function update<K extends keyof FormData>(key: K, value: FormData[K]) { setForm(prev => ({ ...prev, [key]: value })); }

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const body = { title: form.title, description: form.description, durationMinutes: Number(form.durationMinutes), totalMarks: Number(form.totalMarks), passingMarks: Number(form.passingMarks), startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null, endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null };
    try {
      if (editing) { await api(`/admin/exams/${editing}`, { method: 'PUT', body: JSON.stringify(body) }); setNotice('Exam updated.'); setEditing(null); setForm(blank); await refresh(); }
      else { const result = await api<{ id: string }>('/admin/exams', { method: 'POST', body: JSON.stringify(body) }); navigate(`/admin/exams/${result.id}`); }
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  function edit(exam: Exam) {
    setEditing(exam.id); setForm({ title: exam.title, description: exam.description, durationMinutes: String(exam.duration_minutes), totalMarks: exam.total_marks, passingMarks: exam.passing_marks, startsAt: datetime(exam.starts_at), endsAt: datetime(exam.ends_at) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function publish(exam: Exam) {
    setActionBusy(exam.id); setError(''); setNotice('');
    try { await api(`/admin/exams/${exam.id}/publish`, { method: 'POST' }); await refresh(); setNotice(`“${exam.title}” published. It is visible according to its schedule.`); }
    catch (e) { setError(message(e)); } finally { setActionBusy(null); }
  }
  async function confirmAction(typedTitle: string) {
    if (!pending) return;
    const { exam, kind } = pending;
    setActionBusy(exam.id); setError(''); setNotice('');
    try {
      await api(`/admin/exams/${exam.id}${kind === 'delete' ? '' : '/unpublish'}`, { method: kind === 'delete' ? 'DELETE' : 'POST', ...(kind === 'delete' ? { body: JSON.stringify({ confirmTitle: typedTitle }) } : {}) });
      await refresh();
      setNotice(kind === 'delete' ? `“${exam.title}” and its associated attempt history were deleted.` : `“${exam.title}” unpublished. New students can no longer start it.`);
      setPending(null);
    } catch (e) { setError(message(e)); setPending(null); void refresh().catch(() => {}); } finally { setActionBusy(null); }
  }
  const metrics = [
    { label: 'Total exams', value: stats?.exams ?? '—', icon: 'exams' as const, note: 'Created assessments' },
    { label: 'Students', value: stats?.students ?? '—', icon: 'dashboard' as const, note: 'Registered learners' },
    { label: 'Submissions', value: stats?.submissions ?? '—', icon: 'check' as const, note: 'Completed attempts' },
    { label: 'Average score', value: stats?.average_score ?? '—', icon: 'results' as const, note: 'Across submissions' },
  ];

  return <div className="page-wrap premium-page admin-dashboard-page">
    <section className="dashboard-hero"><div><span className="eyebrow">ADMIN WORKSPACE</span><h1>Good to see you, {user?.name.split(' ')[0] || 'Admin'}.</h1><p>Manage assessments, prepare questions, and track results from one place.</p></div><Link className="button subtle" to="/admin/results"><Icon name="results" size={16} />View results</Link></section>
    {error && <div className="alert error" role="alert">{error}</div>}{notice && <div className="alert success" role="status">{notice}</div>}
    <div className="metric-grid">{metrics.map(metric => <Card className="metric-card" key={metric.label}><div className="metric-card-top"><span>{metric.label}</span><span className="metric-icon"><Icon name={metric.icon} size={18} /></span></div><strong>{metric.value}</strong><small>{metric.note}</small></Card>)}</div>
    <div className="admin-grid premium-admin-grid"><section className="panel form-panel" id="exam-form"><div className="panel-heading"><div><span className="eyebrow">EXAM SETUP</span><h2>{editing ? 'Edit exam' : 'Create an exam'}</h2></div>{editing && <button className="text-button" type="button" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}</div>
      <p className="panel-intro">Set the details first, then attach questions and publish when ready.</p>
      <form className="form-stack" onSubmit={save}><label>Exam title<input value={form.title} onChange={e => update('title', e.target.value)} required minLength={3} maxLength={200} placeholder="e.g. Introduction to Biology" /></label>
        <label>Description / instructions<textarea value={form.description} onChange={e => update('description', e.target.value)} rows={3} maxLength={5000} placeholder="What students should know before starting" /></label>
        <div className="form-row"><label>Duration (minutes)<input type="number" min="1" max="360" value={form.durationMinutes} onChange={e => update('durationMinutes', e.target.value)} required /></label><label>Total marks<input type="number" min="0.01" step="0.01" value={form.totalMarks} onChange={e => update('totalMarks', e.target.value)} required /></label></div>
        <div className="form-row"><label>Passing marks<input type="number" min="0" step="0.01" value={form.passingMarks} onChange={e => update('passingMarks', e.target.value)} required /></label><span className="field-hint">Cannot exceed total marks.</span></div>
        <div className="form-row"><label>Opens (optional)<input type="datetime-local" value={form.startsAt} onChange={e => update('startsAt', e.target.value)} /></label><label>Closes (optional)<input type="datetime-local" value={form.endsAt} onChange={e => update('endsAt', e.target.value)} /></label></div>
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create exam'}</button></form>
    </section><section className="panel list-panel"><div className="panel-heading premium-list-heading"><div><span className="eyebrow">MANAGE</span><h2>Your exams</h2></div><span className="count-chip">{exams.length} on page</span></div>
      <div className="list-toolbar"><label className="search-field"><span className="sr-only">Search exams on this page</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search this page…" /></label><label className="filter-field"><span className="sr-only">Filter exam status</span><select value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option value="ALL">All statuses</option><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option></select></label></div>
      {loading ? <div className="skeleton-list" aria-label="Loading exams"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div> : shown.length ? <div className="exam-list">{shown.map(e => <article className="list-item premium-list-item" key={e.id}><div className="list-item-top"><h3>{e.title}</h3><span className={`badge ${e.status === 'PUBLISHED' ? 'success' : 'neutral'}`}>{e.status === 'PUBLISHED' ? 'Published' : 'Draft'}</span></div><p>{e.question_count} questions <span aria-hidden="true">·</span> {e.duration_minutes} min <span aria-hidden="true">·</span> {e.total_marks} marks <span aria-hidden="true">·</span> {e.attempt_count ?? 0} attempts</p><div className="inline-actions"><Link to={`/admin/exams/${e.id}`}>Questions & stats</Link><button className={e.status === 'PUBLISHED' ? 'unpublish-action' : 'publish-action'} disabled={actionBusy === e.id} onClick={() => e.status === 'PUBLISHED' ? setPending({ kind: 'unpublish', exam: e }) : void publish(e)}>{actionBusy === e.id ? 'Updating…' : e.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}</button><button onClick={() => edit(e)}>Edit</button><button className="danger-link" onClick={() => setPending({ kind: 'delete', exam: e })}>Delete</button></div></article>)}</div> : <div className="empty-state">{exams.length ? 'No exams match this page’s search or filter.' : 'No exams yet. Create your first assessment to get started.'}</div>}
      <div className="pagination"><button className="button subtle" disabled={page === 1 || loading} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page}</span><button className="button subtle" disabled={!hasMore || loading} onClick={() => setPage(p => p + 1)}>Next</button></div>
    </section></div>
    <ConfirmDialog open={pending !== null} title={pending?.kind === 'delete' ? `Permanently delete “${pending.exam.title}”?` : 'Unpublish this exam?'} description={pending?.kind === 'delete' ? `This permanently deletes the exam record, its question assignments, ${pending.exam.attempt_count ?? 0} student attempts, their submitted answers, and their results. Shared Question Bank questions and student accounts remain. This cannot be undone.` : `“${pending?.exam.title || ''}” will disappear from student exam listings. Existing attempts and results remain available.`} confirmLabel={pending?.kind === 'delete' ? 'Delete exam and history' : 'Unpublish exam'} destructive={pending?.kind === 'delete'} requireText={pending?.kind === 'delete' && (pending.exam.attempt_count ?? 0) > 0 ? pending.exam.title : undefined} busy={actionBusy !== null} onClose={() => setPending(null)} onConfirm={typedTitle => void confirmAction(typedTitle)} />
  </div>;
}
