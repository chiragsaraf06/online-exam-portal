import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, message, type Exam, type Page, type Question } from '../api/client';
import { ConfirmDialog } from '../ui/ConfirmDialog';

type Stats = { attempts: number; submissions: number; passed: number; average_score: string | null };
export default function ExamEditor() {
  const { id = '' } = useParams();
  const [exam, setExam] = useState<Exam | null>(null);
  const [assigned, setAssigned] = useState<Question[]>([]);
  const [bank, setBank] = useState<Question[]>([]);
  const [bankPage, setBankPage] = useState(1);
  const [bankHasMore, setBankHasMore] = useState(false);
  const [questionId, setQuestionId] = useState('');
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ kind: 'remove'; question: Question } | { kind: 'publish' } | null>(null);
  const refresh = useCallback(async () => {
    const [e, q, b, s] = await Promise.all([
      api<Exam>(`/admin/exams/${id}`), api<Question[]>(`/admin/exams/${id}/questions`),
      api<Page<Question>>(`/admin/questions?limit=50&page=${bankPage}`), api<Stats>(`/admin/exams/${id}/stats`),
    ]);
    setExam(e); setAssigned(q); setBank(b.items); setBankHasMore(b.hasMore); setStats(s);
  }, [id, bankPage]);
  useEffect(() => { refresh().catch(e => setError(message(e))); }, [refresh]);
  async function assign() {
    if (!questionId) return; setBusy(true); setError(''); setNotice('');
    try { await api(`/admin/exams/${id}/questions`, { method: 'POST', body: JSON.stringify({ questionId }) }); setQuestionId(''); await refresh(); setNotice('Question assigned.'); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function remove(question: Question) {
    setBusy(true); setError(''); try { await api(`/admin/exams/${id}/questions/${question.id}`, { method: 'DELETE' }); await refresh(); setPending(null); }
    catch (e) { setError(message(e)); setPending(null); } finally { setBusy(false); }
  }
  async function publish() {
    setBusy(true); setError(''); try { await api(`/admin/exams/${id}/publish`, { method: 'POST' }); await refresh(); setNotice('Exam published.'); setPending(null); }
    catch (e) { setError(message(e)); setPending(null); } finally { setBusy(false); }
  }
  return <div className="page-wrap"><Link className="back-link" to="/admin">← All exams</Link>
    {error && <div className="alert error" role="alert">{error}</div>}{notice && <div className="alert success">{notice}</div>}
    {!exam ? !error && <div className="page-state">Loading exam…</div> : <>
      <div className="page-heading"><div><span className="eyebrow">EXAM SETUP</span><h1>{exam.title}</h1><p>{exam.description || 'No description added.'}</p></div><span className={`badge large ${exam.status === 'PUBLISHED' ? 'success' : 'neutral'}`}>{exam.status === 'PUBLISHED' ? 'Published' : 'Draft'}</span></div>
      <div className="summary-strip four"><div><strong>{assigned.length}</strong><span>Questions</span></div><div><strong>{stats?.attempts ?? 0}</strong><span>Attempts</span></div><div><strong>{stats?.submissions ?? 0}</strong><span>Submissions</span></div><div><strong>{stats?.average_score ?? '—'}</strong><span>Average marks</span></div></div>
      <div className="admin-grid"><section className="panel form-panel"><div className="panel-heading"><h2>Assign questions</h2></div>
        {exam.status === 'DRAFT' ? <><p className="muted">Select a question from your bank. Students see them in the order added.</p><label>Question bank<select value={questionId} onChange={e => setQuestionId(e.target.value)}><option value="">Choose a question</option>{bank.filter(q => !assigned.some(a => a.id === q.id)).map(q => <option value={q.id} key={q.id}>{q.prompt}</option>)}</select></label><div className="pagination"><button className="button subtle" disabled={bankPage === 1} onClick={() => { setQuestionId(''); setBankPage(p => p - 1); }}>Previous</button><span>Bank page {bankPage}</span><button className="button subtle" disabled={!bankHasMore} onClick={() => { setQuestionId(''); setBankPage(p => p + 1); }}>Next</button></div><button className="button primary" disabled={!questionId || busy} onClick={() => void assign()}>Add to exam</button><p className="field-hint"><Link to="/admin/questions">Create or edit questions →</Link></p><hr /><button className="button dark" disabled={!assigned.length || busy} onClick={() => setPending({ kind: 'publish' })}>Publish exam</button></> : <p className="muted">This exam is published. Questions are locked to protect submitted results.</p>}
      </section><section className="panel list-panel"><div className="panel-heading"><h2>Exam questions</h2></div>
        {assigned.length ? <div className="exam-list">{assigned.map((q, i) => <article className="list-item" key={q.id}><span className="eyebrow">QUESTION {i + 1}</span><h3>{q.prompt}</h3><ol className="option-preview">{q.options.map(o => <li key={o.id} className={o.isCorrect ? 'correct' : ''}>{o.label}{o.isCorrect && <span> · Correct</span>}</li>)}</ol>{exam.status === 'DRAFT' && <div className="inline-actions"><button className="danger-link" onClick={() => setPending({ kind: 'remove', question: q })}>Remove from exam</button></div>}</article>)}</div> : <div className="empty-state">No questions assigned yet.</div>}
      </section></div>
    </>}
    <ConfirmDialog open={pending !== null} title={pending?.kind === 'publish' ? 'Publish this exam?' : 'Remove this question?'} description={pending?.kind === 'publish' ? 'Students will see this exam according to its opening and closing schedule. Check its questions and answers before publishing.' : 'This question will be unassigned from the exam. It will remain in your question bank.'} confirmLabel={pending?.kind === 'publish' ? 'Publish exam' : 'Remove question'} destructive={pending?.kind === 'remove'} busy={busy} onClose={() => setPending(null)} onConfirm={() => { if (pending?.kind === 'publish') void publish(); else if (pending?.kind === 'remove') void remove(pending.question); }} />
  </div>;
}
