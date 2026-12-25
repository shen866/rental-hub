import { createContext, useContext } from 'react';
export type Panel =
  | 'team'
  | 'fees'
  | 'directory'
  | 'scope'
  | 'create'
  | 'join'
  | 'password'
  | 'bind';
export const Entry = createContext<((panel: Panel) => void) | null>(null);

export function useEntry() {
  const open = useContext(Entry);
  if (!open) throw new Error('功能入口需要 ManagementShell 提供导航');
  return open;
}
