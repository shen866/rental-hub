import { createContext } from 'react';
export type Panel =
  'directory' | 'scope' | 'create' | 'join' | 'groups' | 'password' | 'bind';
export const Entry = createContext<(panel: Panel) => void>(() => {});
