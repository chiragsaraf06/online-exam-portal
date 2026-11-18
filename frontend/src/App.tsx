import { lazy, Suspense } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { Icon } from './ui/Icon';
import { ThemeSwitch } from './ui/ThemeSwitch';
import Login from './pages/Login';
import Register from './pages/Register';

const StudentDashboard = lazy(() => import('./pages/StudentDashboard'));
const ExamPage = lazy(() => import('./pages/ExamPage'));
const ResultPage = lazy(() => import('./pages/ResultPage'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const QuestionBank = lazy(() => import('./pages/QuestionBank'));
const ExamEditor = lazy(() => import('./pages/ExamEditor'));
const AdminResults = lazy(() => import('./pages/AdminResults'));

function Guard({ role, children }: { role: 'ADMIN' | 'STUDENT'; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-state">Loading your portal…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/student'} replace />;
  return children;
}

function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return <div className="app-shell">
    <header className="site-header"><div className="header-inner">
      <Link className="brand" to={user?.role === 'ADMIN' ? '/admin' : '/student'}><span className="brand-mark">OE</span><span className="brand-copy">Online Exam <strong>Portal</strong></span></Link>
      {user && <nav className="main-nav" aria-label="Main navigation">{user.role === 'ADMIN' ? <>
        <NavLink to="/admin" end className={({ isActive }) => isActive || pathname.startsWith('/admin/exams/') ? 'active' : ''}><Icon name="dashboard" />Dashboard</NavLink>
        <NavLink to="/admin/questions"><Icon name="questions" />Question bank</NavLink>
        <NavLink to="/admin/results"><Icon name="results" />Results</NavLink>
      </> : <>
        <NavLink to="/student" end className={({ isActive }) => isActive || pathname.startsWith('/student/exams/') || pathname.startsWith('/student/attempts/') ? 'active' : ''}><Icon name="exams" />Exams</NavLink>
        <NavLink to="/student/results"><Icon name="results" />My results</NavLink>
      </>}</nav>}
      {user && <div className="account-area">
        <span className="role-pill">{user.role === 'ADMIN' ? 'Admin' : 'Student'}</span>
        <div className="account-identity"><span className="account-avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span><span className="account-name">{user.name}</span></div>
        <ThemeSwitch />
        <button className="logout-button" type="button" onClick={async () => { try { await logout(); } finally { navigate('/login'); } }}><Icon name="logout" size={18} /><span>Log out</span></button>
      </div>}
    </div></header>
    <main className="main-content"><Suspense fallback={<div className="page-state">Loading page…</div>}>{children}</Suspense></main>
    <footer className="site-footer"><span>Online Exam Portal</span><span>Focused assessment, clear results.</span></footer>
  </div>;
}

export default function App() {
  const { user, loading } = useAuth();
  return <Routes>
    <Route path="/login" element={user ? <Navigate to={user.role === 'ADMIN' ? '/admin' : '/student'} replace /> : <Login />} />
    <Route path="/register" element={user ? <Navigate to="/student" replace /> : <Register />} />
    <Route path="/student" element={<Guard role="STUDENT"><Shell><StudentDashboard /></Shell></Guard>} />
    <Route path="/student/results" element={<Guard role="STUDENT"><Shell><StudentDashboard resultsOnly /></Shell></Guard>} />
    <Route path="/student/exams/:id" element={<Guard role="STUDENT"><Shell><ExamPage /></Shell></Guard>} />
    <Route path="/student/attempts/:id" element={<Guard role="STUDENT"><Shell><ExamPage /></Shell></Guard>} />
    <Route path="/student/results/:id" element={<Guard role="STUDENT"><Shell><ResultPage /></Shell></Guard>} />
    <Route path="/admin" element={<Guard role="ADMIN"><Shell><AdminDashboard /></Shell></Guard>} />
    <Route path="/admin/questions" element={<Guard role="ADMIN"><Shell><QuestionBank /></Shell></Guard>} />
    <Route path="/admin/exams/:id" element={<Guard role="ADMIN"><Shell><ExamEditor /></Shell></Guard>} />
    <Route path="/admin/results" element={<Guard role="ADMIN"><Shell><AdminResults /></Shell></Guard>} />
    <Route path="*" element={loading ? <div className="page-state">Loading…</div> : <Navigate to={user?.role === 'ADMIN' ? '/admin' : user ? '/student' : '/login'} replace />} />
  </Routes>;
}
