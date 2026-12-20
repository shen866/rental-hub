import { useOutletContext } from 'react-router-dom';
import type { createOperatingSession } from '@rental-hub/api-client';
import type { Selection } from './ScopePicker';

type Scope = Awaited<
  ReturnType<ReturnType<typeof createOperatingSession>['select']>
>;
export function useScope() {
  return useOutletContext<{
    scope: Scope;
    selection: Selection;
    refresh: () => void;
  }>();
}
