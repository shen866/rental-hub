import { createContext, type ReactNode } from 'react';

export const PageIdentity = createContext<
  | {
      label?: ReactNode;
      inspect?: () => void;
      back: ReactNode;
      centered: boolean;
      menu?: ReactNode;
    }
  | undefined
>(undefined);
