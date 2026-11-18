import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, message, type Exam, type Question, type Result } from '../api/client';
import { Icon } from '../ui/Icon';
import { ConfirmDialog } from '../ui/ConfirmDialog';

type AttemptPayload = { attempt: { id: string; examId: string; examTitle: string; expiresAt: string; status: string }; questions: Question[] };

export default function ExamPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const isAttempt = location.pathname.includes('/attempts/');
  const [exam, setExam] = useState<Exam | null>(null);
  const [data, setData] = useState<AttemptPayload | null>(null);
  const [index, setIndex] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const submitting = useRef(false);
  const pendingSave = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    let active = true; setError('');
    if (isAttempt) {
      api<AttemptPayload>(`/student/attempts/${id}`).then(v => {
        if (!active) return;
        if (v.attempt.status === 'SUBMITTED') navigate(`/student/results/${id}`, { replace: true }); else setData(v);
      }).catch(e => { if (active) setError(message(e)); });
    } else api<Exam>(`/student/exams/${id}`).then(v => { if (active) setExam(v); }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [id, isAttempt, navigate]);

  const submit = useCallback(async () => {
    if (!data || submitting.current) return;
    submitting.current = true; setBusy(true); setError('');
    try {
      await pendingSave.current;
      await api<Result>(`/student/attempts/${data.attempt.id}/submit`, { method: 'POST' });
      navigate(`/student/results/${data.attempt.id}`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) navigate(`/student/results/${data.attempt.id}`, { replace: true });
      else setError(message(e));
      submitting.current = false; setBusy(false);
    }
  }, [data, navigate]);

  useEffect(() => {
    if (!data) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((new Date(data.attempt.expiresAt).getTime() - Date.now()) / 1000));
      setSeconds(left);
      if (left === 0) void submit();
    };
    tick(); const timer = window.setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [data, submit]);

  async function start() {
    if (!exam) return; setBusy(true); setError('');
    try { const value = await api<{ attemptId: string }>(`/student/exams/${exam.id}/start`, { method: 'POST' }); navigate(`/student/attempts/${value.attemptId}`); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function choose(question: Question, optionId: string) {
    if (!data || busy) return;
    const previous = question.selected_option_id;
    setData(old => old ? { ...old, questions: old.questions.map(q => q.id === question.id ? { ...q, selected_option_id: optionId } : q) } : old);
    const saving = pendingSave.current.catch(() => {}).then(() => api(`/student/attempts/${data.attempt.id}/answers`, { method: 'PUT', body: JSON.stringify({ questionId: question.id, optionId }) })).then(() => {});
    pendingSave.current = saving;
    try { await saving; }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) navigate(`/student/results/${data.attempt.id}`, { replace: true });
      else {
        setError(message(e));
        setData(old => old ? { ...old, questions: old.questions.map(q => q.id === question.id && q.selected_option_id === optionId ? { ...q, selected_option_id: previous } : q) } : old);
      }
    }
  }
  const question = data?.questions[index];
  const answeredCount = data?.questions.filter(q => q.selected_option_id).length ?? 0;
  const upcoming = exam?.starts_at && new Date(exam.starts_at).getTime() > Date.now();
  return <div className="page-wrap narrow exam-page">
    <Link className="back-link" to="/student">← Back to exams</Link>
    {error && <div className="alert error" role="alert">{error}</div>}
    {!isAttempt && exam && <><div className="page-heading"><div><span className="eyebrow">EXAM INSTRUCTIONS</span><h1>{exam.title}</h1><p>{exam.description || 'Read these instructions before starting.'}</p></div></div>
      <div className="panel instruction-panel"><h2>Before you begin</h2><div className="instruction-grid"><div><strong>{exam.duration_minutes} minutes</strong><span>Time limit</span></div><div><strong>{exam.question_count}</strong><span>MCQ questions</span></div><div><strong>{exam.total_marks}</strong><span>Total marks</span></div><div><strong>{exam.passing_marks}</strong><span>Passing marks</span></div></div>
        <ul><li>Your timer begins as soon as you start.</li><li>You can move between questions and change answers before submitting.</li><li>The exam submits automatically when time expires. The server enforces the deadline.</li><li>You can attempt this exam once. Your result appears after submission.</li></ul>
        <button className="button primary" onClick={start} disabled={busy || !!upcoming || exam.attempt_status === 'SUBMITTED'}>{busy ? 'Starting…' : upcoming ? 'Not open yet' : exam.attempt_status === 'SUBMITTED' ? 'Already completed' : 'Start exam →'}</button>
      </div></>}
    {isAttempt && data && question && <><div className="exam-header"><div><span className="eyebrow">IN PROGRESS</span><h1>{data.attempt.examTitle}</h1><p>Question {index + 1} of {data.questions.length}</p></div><div className={`timer ${seconds < 60 ? 'urgent' : ''}`} role="timer" aria-live="off" aria-label={`Time remaining: ${Math.floor(seconds / 60)} minutes and ${seconds % 60} seconds`}><Icon name="clock" size={17} />{Math.floor(seconds / 60).toString().padStart(2, '0')}:{(seconds % 60).toString().padStart(2, '0')}</div></div>
      <div className="completion-line"><span>Answer progress</span><strong>{answeredCount} / {data.questions.length}</strong></div>
      <div className="progress-track" role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={data.questions.length} aria-valuenow={answeredCount}><span style={{ width: `${(answeredCount / data.questions.length) * 100}%` }} /></div>
      <div className="exam-layout"><aside className="question-nav panel"><h3>Questions</h3><div className="question-buttons">{data.questions.map((q, i) => <button key={q.id} className={i === index ? 'active' : q.selected_option_id ? 'answered' : ''} onClick={() => setIndex(i)} aria-label={`Question ${i + 1}${q.selected_option_id ? ', answered' : ''}`}>{i + 1}</button>)}</div><p>{answeredCount} of {data.questions.length} answered</p></aside>
        <section className="panel question-panel"><span className="eyebrow">QUESTION {index + 1}</span><h2>{question.prompt}</h2><div className="option-list">{question.options.map((o, i) => <label className={`option ${question.selected_option_id === o.id ? 'selected' : ''}`} key={o.id}><input type="radio" name={question.id} checked={question.selected_option_id === o.id} onChange={() => void choose(question, o.id)} /><span className="option-letter">{String.fromCharCode(65 + i)}</span><span>{o.label}</span></label>)}</div>
          <div className="question-actions"><button className="button subtle" disabled={index === 0} onClick={() => setIndex(i => i - 1)}>← Previous</button><button className="button subtle" disabled={index === data.questions.length - 1} onClick={() => setIndex(i => i + 1)}>Next →</button></div>
        </section></div><div className="submit-bar"><span>Review your answers before submitting.</span><button className="button primary" disabled={busy} onClick={() => setConfirmSubmit(true)}>{busy ? 'Submitting…' : 'Submit exam'}</button></div>
    </>}
    {!error && !exam && !data && <div className="page-state">Loading exam…</div>}
    <ConfirmDialog open={confirmSubmit && !busy} title="Submit your exam?" description={`You have answered ${answeredCount} of ${data?.questions.length ?? 0} questions. You cannot change answers after submitting.`} confirmLabel="Submit exam" onClose={() => setConfirmSubmit(false)} onConfirm={() => { setConfirmSubmit(false); void submit(); }} />
  </div>;
}
