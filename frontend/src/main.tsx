import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth';
import App from './App';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/space-grotesk';
import './shadcn.css';
import './index.css';
import './theme.css';

try { document.documentElement.dataset.theme = localStorage.getItem('portal-theme') === 'light' ? 'light' : 'dark'; }
catch { document.documentElement.dataset.theme = 'dark'; }

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter></StrictMode>,
);
