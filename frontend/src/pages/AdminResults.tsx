import { useEffect, useState } from 'react';
import { api, message, type Page } from '../api/client';
import { Skeleton } from '../components/ui/skeleton';
import { Icon } from '../ui/Icon';

type Attempt = { id: string; exam_id: string; exam_title: string; student_name: string; student_email: string; status: string; score: string | null; total_marks: string | null; passed: boolean | null; started_at: string; submitted_at: string | null };
export default function AdminResults() {
  const [items, setItems] = useState<Attempt[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'NEWEST' | 'OLDEST' | 'SCORE'>('NEWEST');
  useEffect(() => { let active = true; setLoading(true); setError('');
    api<Page<Attempt>>(`/admin/attempts?page=${page}`).then(data => { if (active) { setItems(data.items); setHasMore(data.hasMore); } }).catch(e => { if (active) setError(message(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page]);
  const shown = items.filter(a => `${a.student_name} ${a.student_email} ${a.exam_title}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => sort === 'SCORE' ? Number(b.score ?? -1) - Number(a.score ?? -1) : sort === 'OLDEST' ? new Date(a.started_at).getTime() - new Date(b.started_at).getTime() : new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
  return <div className="page-wrap premium-page"><div className="page-heading"><div><span className="eyebrow">ADMIN WORKSPACE / REPORTING</span><h1>Student results</h1><p>Review assessment attempts and outcomes across the portal.</p></div><span className="count-chip">{items.length} on page</span></div>
    {error && <div className="alert error" role="alert">{error}</div>}
    <section className="panel results-panel"><div className="panel-heading"><div><span className="eyebrow">ATTEMPTS</span><h2>All attempts</h2></div></div>
      <div className="list-toolbar results-toolbar"><label className="search-field"><span className="sr-only">Search attempts on this page</span><Icon name="results" size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search this page…" /></label><label className="filter-field"><span className="sr-only">Sort attempts on this page</span><select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="NEWEST">Newest first</option><option value="OLDEST">Oldest first</option><option value="SCORE">Highest score</option></select></label></div>
      {loading ? <div className="skeleton-list" aria-label="Loading results"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : shown.length ? <div className="table-scroll"><table><thead><tr><th>Student</th><th>Exam</th><th>Started</th><th>Status</th><th>Score</th></tr></thead><tbody>
        {shown.map(a => <tr key={a.id}><td><strong>{a.student_name}</strong><small>{a.student_email}</small></td><td>{a.exam_title}</td><td>{new Date(a.started_at).toLocaleString()}</td><td><span className={`badge ${a.status === 'SUBMITTED' ? a.passed ? 'success' : 'danger' : 'accent'}`}>{a.status === 'SUBMITTED' ? a.passed ? 'Passed' : 'Not passed' : 'In progress'}</span></td><td>{a.score == null ? '—' : `${a.score} / ${a.total_marks}`}</td></tr>)}</tbody></table></div> : <div className="empty-state">{items.length ? 'No attempts match this page’s search.' : 'No student attempts yet.'}</div>}
      <div className="pagination"><button className="button subtle" disabled={page === 1 || loading} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page}</span><button className="button subtle" disabled={!hasMore || loading} onClick={() => setPage(p => p + 1)}>Next</button></div>
    </section>
  </div>;
}
