import './lib/clientErrors';
import { FeedbackProvider } from './components/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { bindAccount } from '@rental-hub/api-client';
import App from './App';
import Setup from './auth/Setup';
import './global.css';

const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, networkMode: 'always' },
    mutations: { retry: false, networkMode: 'always' },
  },
});
bindAccount(localStorage.getItem('token'));
window.addEventListener('storage', (event) => {
  if (event.key === null || event.key === 'token') location.reload();
});
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={client}>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <FeedbackProvider>
        <Setup>
          <App />
        </Setup>
      </FeedbackProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);
