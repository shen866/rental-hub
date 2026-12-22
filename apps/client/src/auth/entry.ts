import { createContext } from 'react';
export type Panel =
  'team' | 'directory' | 'scope' | 'create' | 'join' | 'password' | 'bind';
export const Entry = createContext<(panel: Panel) => void>(() => {});
