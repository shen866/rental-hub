import { createContext, type ReactNode } from 'react';

export const PageIdentity = createContext<
  | {
      label?: ReactNode;
      inspect?: () => void;
      back: ReactNode;
      home?: ReactNode;
      menu?: ReactNode;
    }
  | undefined
>(undefined);
