import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, message, type Exam, type Page } from '../api/client';
import { useAuth } from '../auth';
import { Card } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';
import { Icon } from '../ui/Icon';

type Row = { id: string; exam_id: string; exam_title: string; status: string; score: string | null; total_marks: string | null; passed: boolean | null; started_at: string; submitted_at: string | null };
const fmt = (date: string | null) => date ? new Date(date).toLocaleString() : 'Any time';

export default function StudentDashboard({ resultsOnly = false }: { resultsOnly?: boolean }) {
  const { user } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [results, setResults] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'AVAILABLE' | 'UPCOMING' | 'COMPLETED'>('ALL');
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    const endpoint = resultsOnly ? '/student/results' : '/student/exams';
    api<Page<Exam | Row>>(`${endpoint}?page=${page}`).then(data => {
      if (!active) return;
      if (resultsOnly) setResults(data.items as Row[]); else setExams(data.items as Exam[]);
      setHasMore(data.hasMore);
    }).catch(e => { if (active) setError(message(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, resultsOnly]);
  const now = Date.now();
  const stateOf = (exam: Exam) => exam.attempt_status === 'SUBMITTED' ? 'COMPLETED' : exam.attempt_status === 'IN_PROGRESS' ? 'IN_PROGRESS' : exam.starts_at && new Date(exam.starts_at).getTime() > now ? 'UPCOMING' : 'AVAILABLE';
  const shown = exams.filter(e => (filter === 'ALL' || stateOf(e) === filter) && `${e.title} ${e.description}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="page-wrap premium-page student-dashboard-page">
    <section className="dashboard-hero student-hero"><div><span className="eyebrow">STUDENT WORKSPACE</span><h1>{resultsOnly ? 'Your results, at a glance.' : `Ready when you are, ${user?.name.split(' ')[0] || 'Student'}.`}</h1><p>{resultsOnly ? 'Review previous attempts and keep track of your progress.' : 'Choose an assessment, follow the instructions, and focus on one question at a time.'}</p></div>{!resultsOnly && <Link className="button subtle" to="/student/results"><Icon name="results" size={16} />View my results</Link>}</section>
    {error && <div className="alert error" role="alert">{error}</div>}
    {resultsOnly ? <section className="panel results-panel"><div className="panel-heading"><div><span className="eyebrow">HISTORY</span><h2>Previous attempts</h2></div><span className="count-chip">{results.length} on page</span></div>
      {loading ? <div className="skeleton-list" aria-label="Loading results"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : results.length ? <div className="table-scroll"><table><thead><tr><th>Exam</th><th>Date</th><th>Status</th><th>Score</th><th></th></tr></thead><tbody>
        {results.map(r => <tr key={r.id}><td><strong>{r.exam_title}</strong></td><td>{fmt(r.started_at)}</td><td><span className={`badge ${r.status === 'SUBMITTED' ? r.passed ? 'success' : 'danger' : 'accent'}`}>{r.status === 'SUBMITTED' ? (r.passed ? 'Passed' : 'Not passed') : 'In progress'}</span></td><td>{r.score == null ? '—' : `${r.score} / ${r.total_marks}`}</td><td><Link to={r.status === 'SUBMITTED' ? `/student/results/${r.id}` : `/student/attempts/${r.id}`}>View →</Link></td></tr>)}</tbody></table></div> : <div className="empty-state">No exam attempts yet. Your results will appear here after you start an exam.</div>}
    </section> : <>
      <div className="metric-grid student-metrics"><Card className="metric-card"><div className="metric-card-top"><span>Published exams</span><span className="metric-icon"><Icon name="exams" size={18} /></span></div><strong>{loading ? '—' : exams.length}</strong><small>On this page</small></Card><Card className="metric-card"><div className="metric-card-top"><span>In progress</span><span className="metric-icon"><Icon name="clock" size={18} /></span></div><strong>{loading ? '—' : exams.filter(e => e.attempt_status === 'IN_PROGRESS').length}</strong><small>Ready to resume</small></Card><Card className="metric-card"><div className="metric-card-top"><span>Completed</span><span className="metric-icon"><Icon name="check" size={18} /></span></div><strong>{loading ? '—' : exams.filter(e => e.attempt_status === 'SUBMITTED').length}</strong><small>On this page</small></Card></div>
      <div className="section-heading"><div><span className="eyebrow">ASSESSMENTS</span><h2>Available & upcoming</h2></div></div>
      <div className="list-toolbar student-toolbar"><label className="search-field"><span className="sr-only">Search exams on this page</span><Icon name="exams" size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search this page…" /></label><label className="filter-field"><span className="sr-only">Filter exam state</span><select value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option value="ALL">All exams</option><option value="AVAILABLE">Available</option><option value="UPCOMING">Upcoming</option><option value="COMPLETED">Completed</option></select></label></div>
      {loading ? <div className="card-grid" aria-label="Loading exams"><Skeleton className="h-64" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div> : shown.length ? <div className="card-grid">{shown.map(e => {
        const state = stateOf(e);
        const label = state === 'IN_PROGRESS' ? 'In progress' : state === 'COMPLETED' ? 'Completed' : state === 'UPCOMING' ? 'Upcoming' : 'Available';
        const destination = e.attempt_status === 'SUBMITTED' && e.attempt_id ? `/student/results/${e.attempt_id}` : e.attempt_status === 'IN_PROGRESS' && e.attempt_id ? `/student/attempts/${e.attempt_id}` : `/student/exams/${e.id}`;
        return <article className={`exam-card premium-exam-card state-${state.toLowerCase()}`} key={e.id}><div className="card-top"><span className={`badge ${state === 'AVAILABLE' ? 'success' : state === 'UPCOMING' ? 'warning' : 'accent'}`}>{label}</span><span className="card-id">ASSESSMENT</span></div><h3>{e.title}</h3><p>{e.description || 'Read the instructions before you begin.'}</p><div className="exam-meta"><span><Icon name="clock" size={15} />{e.duration_minutes} min</span><span><Icon name="results" size={15} />{e.total_marks} marks</span><span><Icon name="questions" size={15} />{e.question_count} questions</span></div><div className="exam-schedule"><Icon name="calendar" size={15} /><span>{state === 'UPCOMING' ? `Opens ${fmt(e.starts_at)}` : e.ends_at ? `Closes ${fmt(e.ends_at)}` : 'No closing date'}</span></div><div className="card-foot"><span>{state === 'UPCOMING' ? 'Plan ahead' : state === 'COMPLETED' ? 'Result ready' : state === 'IN_PROGRESS' ? 'Continue your attempt' : 'Ready to begin'}</span><Link className="button primary small" to={destination}>{state === 'COMPLETED' ? 'View result' : state === 'IN_PROGRESS' ? 'Resume' : 'View exam'}<Icon name="arrow" size={14} /></Link></div></article>;
      })}</div> : <div className="empty-state panel">{exams.length ? 'No exams match this page’s search or filter.' : 'No published exams are available yet.'}</div>}
    </>}
    <div className="pagination"><button className="button subtle" disabled={page === 1 || loading} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page}</span><button className="button subtle" disabled={!hasMore || loading} onClick={() => setPage(p => p + 1)}>Next</button></div>
  </div>;
}
