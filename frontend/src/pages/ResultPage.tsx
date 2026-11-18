import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, message, type Result } from '../api/client';

export default function ResultPage() {
  const { id = '' } = useParams();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { let active = true; api<Result>(`/student/results/${id}`).then(v => { if (active) setResult(v); }).catch(e => { if (active) setError(message(e)); }); return () => { active = false; }; }, [id]);
  const scoreRatio = result?.score != null && Number(result.totalMarks) > 0
    ? Math.max(0, Math.min(100, (Number(result.score) / Number(result.totalMarks)) * 100)) : null;
  const percentage = scoreRatio === null ? '—' : `${scoreRatio.toFixed(1)}%`;
  return <div className="page-wrap narrow"><Link className="back-link" to="/student/results">← All results</Link>
    {error && <div className="alert error" role="alert">{error}</div>}
    {!result && !error && <div className="page-state">Loading result…</div>}
    {result && <div className="result-card panel"><span className="eyebrow">EXAM RESULT</span><h1>{result.examTitle}</h1>
      {result.status === 'SUBMITTED' ? <>
        <span className={`badge large ${result.passed ? 'success' : 'danger'}`}>{result.passed ? 'Passed' : 'Not passed'}</span>
        <div className="result-score"><strong>{result.score}</strong><span>/ {result.totalMarks} marks</span></div>
        <div className="result-percent">{percentage} of total marks</div>
        {scoreRatio !== null && <div className={`result-meter ${result.passed ? 'passed' : 'not-passed'}`} role="meter" aria-label="Score percentage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(scoreRatio)}><span style={{ width: `${scoreRatio}%` }} /></div>}
        <div className="result-summary"><div><span>Submission</span><strong>{result.submitReason === 'EXPIRED' ? 'Time expired' : 'Submitted by you'}</strong></div><div><span>Submitted at</span><strong>{result.submittedAt ? new Date(result.submittedAt).toLocaleString() : '—'}</strong></div></div>
        <p>{result.submitReason === 'EXPIRED' ? 'Your saved answers were submitted automatically when the time limit ended.' : 'Your answers were submitted successfully.'}</p>
      </> : <p>This attempt is still in progress. <Link to={`/student/attempts/${id}`}>Return to exam</Link></p>}
      <Link className="button primary" to="/student">Back to dashboard</Link>
    </div>}
  </div>;
}
