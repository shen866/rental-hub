import {
  workspaceControllerAsk,
  workspaceControllerRenameAssistantSession,
  workspaceControllerDeleteAssistantSession,
  workspaceControllerAssistantHistory,
  workspaceControllerSummary,
  workspaceControllerRooms,
  workspaceControllerLeases,
  workspaceControllerStatements,
} from './generated/workspace/workspace';
import { accountAccessControllerEnter } from './generated/account-access/account-access';
import { operatingScopeControllerResolve } from './generated/operating-scope/operating-scope';
import type {
  OperatingApartmentDto,
  ResolveOperatingScopeDto,
} from './generated/models';
import { cashOperations } from './cash-recovery';
export { pendingCash, type Posting } from './cash-recovery';
import { ApiError, scopeBinding } from './custom-instance';

/** 每个视图独立持有一个会话。切换或关闭后，旧凭证和在途响应同时失效。 */
export function createOperatingSession() {
  let generation = 0;
  const close = () => {
    generation++;
  };

  /** 按选择时的账号解析，筛选条件做快照，避免界面后续修改污染缓存键。 */
  async function select(selection: ResolveOperatingScopeDto) {
    const current = ++generation;
    const active = () => generation === current;
    const binding = scopeBinding(active);
    const request = binding.request();
    const input = structuredClone(selection);
    const { data } = await operatingScopeControllerResolve(input, request);
    binding.assertCurrent();
    const targets = new Map(data.apartments.map((a) => [a.apartmentId, a]));
    const partition = JSON.stringify([
      data.accountId,
      data.sessionVersion,
      input.type,
      input.id,
      data.groupVersion,
      input.permission,
      input.apartmentIds?.toSorted(),
      data.apartments.map((a) => [
        a.apartmentId,
        a.membershipId,
        a.memberVersion,
        a.accessVersion,
        a.permissions,
      ]),
    ]);
    const pending = new Map<string, Promise<ReturnType<typeof bindTarget>>>();

    /** 仅为实际访问的公寓换取凭证。同一视图内并发进入同一公寓只发一次请求。 */
    async function enter(apartmentId: string) {
      binding.assertCurrent();
      const member = targets.get(apartmentId);
      if (!member) throw new ApiError(403, '公寓不在当前公寓组合', null);
      let result = pending.get(apartmentId);
      if (result === undefined) {
        result = accountAccessControllerEnter({ apartmentId }, request).then(
          ({ data: session }) => {
            if (
              session.apartmentId !== member.apartmentId ||
              session.membershipId !== member.membershipId ||
              JSON.stringify(session.permissions.toSorted()) !==
                JSON.stringify(member.permissions)
            )
              throw new ApiError(409, '公寓授权已变化，请刷新公寓组合', null);
            return bindTarget(
              member,
              session.apartmentToken,
              partition,
              binding,
            );
          },
        );
        pending.set(apartmentId, result);
        result.catch(() => pending.delete(apartmentId));
      }
      return result;
    }

    return {
      apartments: structuredClone(data.apartments),
      enter,
      workspace: {
        assistantHistory: scopedQuery(
          workspaceControllerAssistantHistory,
          input,
          request,
        ),
        renameAssistantSession: scopedQuery(
          workspaceControllerRenameAssistantSession,
          input,
          request,
        ),
        deleteAssistantSession: scopedQuery(
          workspaceControllerDeleteAssistantSession,
          input,
          request,
        ),
        ask: scopedQuery(workspaceControllerAsk, input, request),
        summary: scopedQuery(workspaceControllerSummary, input, request),
        rooms: scopedQuery(workspaceControllerRooms, input, request),
        leases: scopedQuery(workspaceControllerLeases, input, request),
        statements: scopedQuery(workspaceControllerStatements, input, request),
      },
      queryKey: ['operating', partition] as const,
    };
  }
  return { select, close };
}

/** 为 orval 查询同时生成请求选项和带公寓的缓存键，写入直接复用 request。 */
function bindTarget(
  member: OperatingApartmentDto,
  token: string,
  partition: string,
  binding: ReturnType<typeof scopeBinding>,
) {
  const { apartmentId, membershipId, accessVersion, memberVersion } = member;
  const options = (receipt?: string) =>
    binding.request(
      {
        apartmentId,
        membershipId,
        token,
        accessVersion,
        memberVersion,
      },
      receipt,
    );
  const request = options();
  const cash = cashOperations(membershipId, options, binding.assertCurrent);
  function queryOptions(key: readonly unknown[]) {
    binding.assertCurrent();
    return {
      request,
      query: { queryKey: ['operating', partition, apartmentId, ...key] },
    };
  }
  return { apartmentId, request, queryOptions, cash };
}

/** 只传递当前选择的公寓组合，操作权限由各数据接口决定。切换期间的旧响应由绑定请求拦截。 */
function scopedQuery<
  Q extends Pick<ResolveOperatingScopeDto, 'type' | 'id' | 'apartmentIds'>,
  R,
>(
  read: (query: Q, options?: RequestInit) => Promise<R>,
  { type, id, apartmentIds }: ResolveOperatingScopeDto,
  request: RequestInit,
) {
  return (filters: Omit<Q, 'type' | 'id'>, signal?: AbortSignal) => {
    // 页面筛选只能缩小会话已限定的公寓范围。
    const selected = filters.apartmentIds?.filter(
      (apt) => !apartmentIds || apartmentIds.includes(apt),
    );
    return read(
      { ...filters, type, id, apartmentIds: selected ?? apartmentIds } as Q,
      { ...request, signal },
    );
  };
}
