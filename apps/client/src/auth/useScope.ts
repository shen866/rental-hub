import { createContext, useContext, useMemo } from 'react';
import { apartmentNames } from '@rental-hub/frontend/apartmentNames';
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
  const display = useMemo(
    () => apartmentNames(scope.apartments),
    [scope.apartments],
  );
  function label(id: string, name?: string) {
    const apartmentName =
      name ?? scope.apartments.find((a) => a.apartmentId === id)?.name;
    return apartmentName
      ? display({ apartmentId: id, name: apartmentName })
      : '不可用公寓';
  }
  return { ...context, scope, can, label };
}
