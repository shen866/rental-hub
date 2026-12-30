import { useEffect, useState, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FeedbackProvider } from '../../src/components/ui/FeedbackProvider/FeedbackProvider';
import { DemoScope } from '../components/DemoScope';

/** 给业务场景的能力演示提供隔离的路由、查询和反馈环境。 */
export function PatternPreview({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { enabled: false, retry: false } },
      }),
  );
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FeedbackProvider>
          <Routes>
            <Route element={<DemoScope />}>
              <Route path="*" element={<div>{children}</div>} />
            </Route>
          </Routes>
        </FeedbackProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
