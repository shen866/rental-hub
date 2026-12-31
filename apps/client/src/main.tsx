import { watchAccount } from '@rental-hub/frontend/session';
import '@rental-hub/frontend/clientErrors';
import { FeedbackProvider } from '@rental-hub/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { bindClientAccount } from './auth/session';
import App from './App';
import Setup from './auth/Setup';
import './global.css';

const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, networkMode: 'always' },
    mutations: { retry: false, networkMode: 'always' },
  },
});
bindClientAccount(localStorage.getItem('token'));
watchAccount();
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
