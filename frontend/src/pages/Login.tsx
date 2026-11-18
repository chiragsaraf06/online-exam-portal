import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { message } from '../api/client';
import { ThemeSwitch } from '../ui/ThemeSwitch';
import { DecorativeVisual } from '../ui/DecorativeVisual';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    try { const user = await login(email, password); navigate(user.role === 'ADMIN' ? '/admin' : '/student'); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <main className="auth-layout">
    <section className="auth-intro"><DecorativeVisual /><div className="intro-inner">
      <span className="eyebrow light">ONLINE EXAM PORTAL</span><h1>A clear path from preparation to results.</h1>
      <p>One simple space for exams, questions and progress. Sign in to continue where you left off.</p>
      <div className="intro-decoration"><span>01</span><span>Prepare</span><span className="line" /><span>02</span><span>Attempt</span><span className="line" /><span>03</span><span>Review</span></div>
    </div></section>
    <section className="auth-panel"><div className="auth-theme"><ThemeSwitch /></div><div className="auth-card">
      <div className="mobile-brand"><span className="brand-mark">OE</span> Online Exam Portal</div>
      <span className="eyebrow">WELCOME BACK</span><h2>Sign in</h2><p className="muted">Use your college portal account to continue.</p>
      <form onSubmit={submit} className="form-stack">
        <label>Email address<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@example.edu" /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={10} placeholder="Enter your password" /></label>
        {error && <div className="alert error" role="alert">{error}</div>}
        <button className="button primary wide" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form><p className="auth-switch">New student? <Link to="/register">Create an account</Link></p>
    </div></section>
  </main>;
}
