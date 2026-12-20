import { createContext } from 'react';
export type Panel =
  | 'directory'
  | 'scope'
  | 'user'
  | 'create'
  | 'join'
  | 'groups'
  | 'password'
  | 'bind';
export const Entry = createContext<(panel: Panel) => void>(() => {});
