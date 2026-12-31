import { useState, type ReactNode } from 'react';
import {
  ApiError,
  getAccountAccessControllerSelfQueryKey,
} from '@rental-hub/api-client';
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import { FeedbackProvider } from '@rental-hub/ui';

/** 授权变化后重新挂载整个操作区，避免复用旧授权下的配置、查询和确认弹窗。 */
export function GrantScope({ children }: { children: ReactNode }) {
  const account = useQueryClient();
  const [client] = useState(() => {
    function onError(error: unknown) {
      if (error instanceof ApiError && error.status === 403)
        void account.invalidateQueries({
          queryKey: getAccountAccessControllerSelfQueryKey(),
          exact: true,
        });
    }
    return new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: {
        queries: { retry: false, networkMode: 'always', gcTime: 0 },
        mutations: { retry: false, networkMode: 'always', gcTime: 0 },
      },
    });
  });
  return (
    <QueryClientProvider client={client}>
      <FeedbackProvider>{children}</FeedbackProvider>
    </QueryClientProvider>
  );
}
