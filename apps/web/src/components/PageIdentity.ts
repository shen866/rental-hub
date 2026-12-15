import { createContext, type ReactNode } from 'react';

export const PageIdentity = createContext<
  { label: ReactNode; inspect: () => void; action: ReactNode } | undefined
>(undefined);
