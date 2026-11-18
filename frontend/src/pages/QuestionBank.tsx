import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, message, type Page, type Question } from '../api/client';
import { Skeleton } from '../components/ui/skeleton';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';

const emptyOptions = ['', '', '', ''];
export default function QuestionBank() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [options, setOptions] = useState<string[]>(emptyOptions);
  const [correct, setCorrect] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Question | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useCallback(async () => { setLoading(true); try { const data = await api<Page<Question>>(`/admin/questions?page=${page}`); setQuestions(data.items); setHasMore(data.hasMore); } finally { setLoading(false); } }, [page]);
  useEffect(() => { refresh().catch(e => setError(message(e))); }, [refresh]);
  const shown = questions.filter(q => `${q.prompt} ${q.options.map(o => o.label).join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()));
  function reset() { setPrompt(''); setOptions(emptyOptions); setCorrect(0); setEditing(null); }
  function edit(q: Question) { setEditing(q.id); setPrompt(q.prompt); setOptions(q.options.map(o => o.label)); setCorrect(q.options.findIndex(o => o.isCorrect)); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const body = JSON.stringify({ prompt, options, correctOptionIndex: correct });
      await api(editing ? `/admin/questions/${editing}` : '/admin/questions', { method: editing ? 'PUT' : 'POST', body });
      setNotice(editing ? 'Question updated.' : 'Question added to the bank.'); reset(); await refresh();
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function remove() {
    if (!pendingDelete) return;
    setBusy(true); setError('');
    try { await api(`/admin/questions/${pendingDelete.id}`, { method: 'DELETE' }); await refresh(); setNotice('Question deleted.'); setPendingDelete(null); }
    catch (e) { setError(message(e)); setPendingDelete(null); } finally { setBusy(false); }
  }
  return <div className="page-wrap premium-page question-bank-page">
    <div className="page-heading"><div><span className="eyebrow">ADMIN WORKSPACE / CONTENT</span><h1>Question bank</h1><p>Create reusable multiple choice questions and assign them to draft exams.</p></div><span className="count-chip">{questions.length} on page</span></div>
    {error && <div className="alert error" role="alert">{error}</div>}{notice && <div className="alert success" role="status">{notice}</div>}
    <div className="admin-grid premium-admin-grid"><section className="panel form-panel"><div className="panel-heading"><div><span className="eyebrow">QUESTION EDITOR</span><h2>{editing ? 'Edit question' : 'Add a question'}</h2></div>{editing && <button className="text-button" type="button" onClick={reset}>Cancel</button>}</div>
      <p className="panel-intro">Choose the correct answer before saving. Students never see the answer key.</p>
      <form className="form-stack" onSubmit={save}><label>Question prompt<textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={4} required minLength={5} maxLength={5000} placeholder="Write a clear question" /></label>
        <div className="field-title">Answer options <span className="muted">Select the correct one</span></div>
        {options.map((value, i) => <div className="option-edit" key={i}><input type="radio" name="correct" checked={correct === i} onChange={() => setCorrect(i)} aria-label={`Option ${i + 1} is correct`} /><input value={value} onChange={e => setOptions(old => old.map((v, n) => n === i ? e.target.value : v))} required maxLength={1000} placeholder={`Option ${String.fromCharCode(65 + i)}`} />{options.length > 2 && <button className="icon-button" type="button" aria-label={`Remove option ${i + 1}`} onClick={() => { setOptions(old => old.filter((_, n) => n !== i)); setCorrect(c => c === i ? 0 : c > i ? c - 1 : c); }}>×</button>}</div>)}
        {options.length < 10 && <button className="text-button align-left" type="button" onClick={() => setOptions(old => [...old, ''])}>+ Add option</button>}
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save question' : 'Add to bank'}</button>
      </form></section><section className="panel list-panel"><div className="panel-heading premium-list-heading"><div><span className="eyebrow">LIBRARY</span><h2>All questions</h2></div></div>
        <div className="list-toolbar"><label className="search-field"><span className="sr-only">Search questions on this page</span><Icon name="questions" size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search this page…" /></label></div>
        {loading ? <div className="skeleton-list" aria-label="Loading questions"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div> : shown.length ? <div className="exam-list">{shown.map((q, i) => <article className="list-item premium-list-item" key={q.id}><div className="question-card-heading"><span className="question-index">{String((page - 1) * 20 + i + 1).padStart(2, '0')}</span><h3>{q.prompt}</h3></div><ol className="option-preview">{q.options.map(o => <li className={o.isCorrect ? 'correct' : ''} key={o.id}>{o.label}{o.isCorrect && <span className="correct-indicator"><Icon name="check" size={13} /> Correct</span>}</li>)}</ol><div className="inline-actions"><button onClick={() => edit(q)}>Edit</button><button className="danger-link" onClick={() => setPendingDelete(q)}>Delete</button></div></article>)}</div> : <div className="empty-state">{questions.length ? 'No questions match this page’s search.' : 'Your question bank is empty. Add your first question to get started.'}</div>}
        <div className="pagination"><button className="button subtle" disabled={page === 1 || loading} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page}</span><button className="button subtle" disabled={!hasMore || loading} onClick={() => setPage(p => p + 1)}>Next</button></div>
      </section></div>
    <ConfirmDialog open={pendingDelete !== null} title="Delete this question?" description="This permanently removes the question from the bank. Questions assigned to exams must be removed from those exams first." confirmLabel="Delete question" destructive busy={busy} onClose={() => setPendingDelete(null)} onConfirm={() => void remove()} />
  </div>;
}
