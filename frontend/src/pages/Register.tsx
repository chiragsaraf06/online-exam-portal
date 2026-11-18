import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { message } from '../api/client';
import { ThemeSwitch } from '../ui/ThemeSwitch';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    try { await register(name, email, password); navigate('/student'); }
    catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <main className="auth-layout">
    <section className="auth-intro"><div className="intro-inner"><span className="eyebrow light">GET STARTED</span><h1>Ready for your next exam?</h1><p>Create your student account, explore upcoming exams and see your results in one place.</p></div></section>
    <section className="auth-panel"><div className="auth-theme"><ThemeSwitch /></div><div className="auth-card"><div className="mobile-brand"><span className="brand-mark">OE</span> Online Exam Portal</div>
      <span className="eyebrow">STUDENT REGISTRATION</span><h2>Create account</h2><p className="muted">A few details and you're ready to begin.</p>
      <form onSubmit={submit} className="form-stack">
        <label>Full name<input value={name} onChange={e => setName(e.target.value)} required minLength={2} maxLength={120} autoComplete="name" placeholder="Your full name" /></label>
        <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" placeholder="you@example.edu" /></label>
        <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={10} maxLength={128} autoComplete="new-password" placeholder="At least 10 characters" /></label>
        {error && <div className="alert error" role="alert">{error}</div>}
        <button className="button primary wide" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form><p className="auth-switch">Already registered? <Link to="/login">Sign in</Link></p>
    </div></section>
  </main>;
}
