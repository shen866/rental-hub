import type { QueryClient } from '@tanstack/react-query';

export function refreshBusinessQueries(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) =>
      typeof query.queryKey[0] === 'string' &&
      query.queryKey[0].startsWith('/api/v1/staff/'),
  });
}
