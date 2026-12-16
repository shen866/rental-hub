import { createContext, type ReactNode } from 'react';

export const PageIdentity = createContext<
  | {
      label?: ReactNode;
      inspect?: () => void;
      back: ReactNode;
      menu?: ReactNode;
    }
  | undefined
>(undefined);
