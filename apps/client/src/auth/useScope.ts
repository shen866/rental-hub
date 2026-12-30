import { createContext, useContext } from 'react';
import { useOutletContext } from 'react-router-dom';
import type {
  createOperatingSession,
  ResolveOperatingScopeDto,
} from '@rental-hub/api-client';

export type Selection = Pick<ResolveOperatingScopeDto, 'type' | 'id'> & {
  name: string;
};

export type Scope = Awaited<
  ReturnType<ReturnType<typeof createOperatingSession>['select']>
>;
export const TaskScope = createContext<Scope | null>(null);
/** 操作权限取自当前视图的目标公寓，不合并不同公寓的角色。 */
export function useScope() {
  const context = useOutletContext<{
    scope: Scope;
    selection: Selection;
    refresh: () => void;
    removed: (id: string) => void;
    rename: (id: string, name: string) => void;
  }>();
  const scope = useContext(TaskScope) ?? context.scope;
  function can(id: string, permission: string) {
    const grants = scope.apartments.find(
      (a) => a.apartmentId === id,
    )?.permissions;
    return Boolean(grants?.includes('*') || grants?.includes(permission));
  }
  /** 独立任务可只传公寓 ID，同名公寓附加编号以便核对。 */
  function label(
    id: string,
    name = scope.apartments.find((a) => a.apartmentId === id)?.name ?? id,
  ) {
    return scope.apartments.some((a) => a.name === name && a.apartmentId !== id)
      ? name + ' · ' + id.slice(-6)
      : name;
  }
  return { ...context, scope, can, label };
}
