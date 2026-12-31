import '@rental-hub/frontend/clientErrors';
import { clearAccountState, watchAccount } from '@rental-hub/frontend/session';
import { destinationFor } from '@rental-hub/frontend/adminRoutes';
import { bindAccount } from '@rental-hub/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './global.css';

const token = localStorage.getItem('token');
bindAccount(token, login);
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, networkMode: 'always' } },
});
const base = import.meta.env.BASE_URL;
const root = base.replace(/admin\/$/, '');
function login() {
  clearAccountState();
  const target =
    destinationFor(location.pathname.slice(base.length - 1)) ?? 'home';
  location.replace(root + 'login?admin=' + target);
}

function logout() {
  if (token !== localStorage.getItem('token')) return location.reload();
  bindAccount(null);
  client.clear();
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  clearAccountState();
  location.replace(root + 'login');
}
watchAccount();
if (!token) login();
else
  createRoot(document.getElementById('root')).render(
    <QueryClientProvider client={client}>
      <BrowserRouter basename={base}>
        <App root={root} logout={logout} />
      </BrowserRouter>
    </QueryClientProvider>,
  );
