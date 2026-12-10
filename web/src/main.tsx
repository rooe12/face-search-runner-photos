import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { AdminPage } from './admin/AdminPage';
import { ToastProvider } from './components/ToastProvider';

const isAdminRoute = window.location.pathname.startsWith('/admin');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>{isAdminRoute ? <AdminPage /> : <App />}</ToastProvider>
  </StrictMode>
);
