import { FormChoice } from '../../components/ui/FormPanels';
import { Confirm } from '../../components/ui/Overlay';
import { AmountInput, TextInput } from '../../components/ui/Inputs';
import { Button } from '../../components/ui/Controls';
import { useState, type ReactNode, type FormEvent } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  useIsMutating,
} from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import type { PaymentMethod, Posting } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/business/ActionError';
import Notice from '../../components/ui/Notice';
import CashRecovery from '../bills/CashRecovery';

export { today } from '../../lib/today';
export const read = (form: FormData, key: string) =>
  (form.get(key) as string | null)?.trim() ?? '';
export function receipt(form: FormData, requestId: string) {
  return {
    requestId,
    amount: Number(read(form, 'amount')),
    method: read(form, 'method') as PaymentMethod,
  };
}
/** 单据页面只从已授权范围选取操作对象。切换时卸载全部旧表单。 */
export function ApartmentPage({
  children,
}: {
  children: (id: string) => ReactNode;
}) {
  const { scope, label } = useScope();
  const [params, set] = useSearchParams();
  const busy = useIsMutating() > 0;
  const id = params.get('apt') ?? scope.apartments[0]?.apartmentId;
  const member = scope.apartments.find((a) => a.apartmentId === id);
  if (!scope.apartments.length)
    return <Notice message="当前范围没有可操作的公寓" />;
  return (
    <div className="stack">
      <div className="controlField">
        办理公寓
        <FormChoice
          fieldTitle="办理公寓"
          value={member ? id : ''}
          disabled={busy}
          onChange={(e) => set({ apt: e.target.value }, { replace: true })}
        >
          {!member && (
            <option value="" disabled>
              请重新选择公寓
            </option>
          )}
          {scope.apartments.map((a) => (
            <option value={a.apartmentId} key={a.apartmentId}>
              {label(a.apartmentId, a.name)}
            </option>
          ))}
        </FormChoice>
      </div>
      {member ? (
        <div key={id} className="stack">
          <CashRecovery member={member} />
          {children(id)}
        </div>
      ) : (
        <Notice message="原公寓不在当前范围，请重新选择" />
      )}
    </div>
  );
}
/** 每个读取都绑定当前会员并继承取消信号。 */
export function useRead<T extends { data: unknown }>(
  id: string,
  key: unknown[],
  load: (request: RequestInit) => Promise<T>,
  enabled = true,
) {
  const { scope } = useScope();
  return useQuery({
    queryKey: [...scope.queryKey, id, ...key],
    enabled,
    queryFn: async ({ signal }) => {
      const target = await scope.enter(id);
      const { data } = await load({ ...target.request, signal });
      if (data == null) throw Error('单据不存在');
      return data as Exclude<T['data'], void | null>;
    },
  });
}
export function Pager({
  page,
  total,
  set,
  size = 20,
}: {
  page: number;
  total: number;
  set: (page: number) => void;
  size?: number;
}) {
  if (!total && page === 1) return <Notice message="暂无记录" />;
  if (total <= size && page === 1) return null;
  return (
    <div className="line">
      <Button
        variant="link"
        disabled={page === 1}
        onClick={() => set(page - 1)}
      >
        上一页
      </Button>
      <small>
        第 {page} 页 · 共 {total} 条
      </small>
      <Button
        variant="link"
        disabled={page * size >= total}
        onClick={() => set(page + 1)}
      >
        下一页
      </Button>
    </div>
  );
}
/** 表单锁定本次输入和请求号，提交不明确时交给原交易核对。 */
export function Action({
  id,
  title,
  children,
  run,
  posting,
  confirm,
  done,
  disabled = false,
}: {
  id: string;
  title: string;
  children?: ReactNode;
  run: (form: FormData, request: RequestInit, key: string) => Promise<unknown>;
  posting?: [Posting['operation'], string, number?];
  confirm?: string;
  done?: () => void;
  disabled?: boolean;
}) {
  const { scope } = useScope();
  const client = useQueryClient();
  const busy = useIsMutating() > 0;
  const [pending, ask] = useState<FormData>();
  const [version, reset] = useState(0);
  const write = useMutation({
    mutationFn: async (form: FormData) => {
      const target = await scope.enter(id);
      const intent =
        posting &&
        target.cash.posting({
          operation: posting[0],
          targetId: posting[1],
          amount: posting[2] ?? Number(read(form, 'amount')),
          method: (read(form, 'method') || undefined) as Posting['method'],
        });
      return (
        (await run(
          form,
          intent?.request ?? target.request,
          intent?.requestId ?? crypto.randomUUID(),
        )) !== false
      );
    },
    onSuccess: async (submitted) => {
      if (!submitted) return;
      await client.invalidateQueries({ queryKey: scope.queryKey });
      reset((v) => v + 1);
      done?.();
    },
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || disabled) return;
    const data = new FormData(e.currentTarget);
    if (confirm) ask(data);
    else write.mutate(data);
  }
  return (
    <>
      {pending && confirm && (
        <Confirm
          title={title}
          subject={confirm}
          action="确认执行"
          busy={busy || disabled}
          onClose={() => ask(undefined)}
          onConfirm={() => {
            ask(undefined);
            write.mutate(pending);
          }}
        >
          {null}
        </Confirm>
      )}
      <form
        className="stack"
        onSubmit={submit}
        onChange={() => {
          if (!busy) write.reset();
        }}
      >
        <fieldset key={version} disabled={busy || disabled} className="stack">
          {children}
          <Button type="submit" variant={confirm ? 'danger' : 'primary'}>
            {title}
          </Button>
        </fieldset>
        {write.isSuccess && write.data && (
          <small role="status">{title}成功</small>
        )}
        <ActionError error={write.error} />
      </form>
    </>
  );
}
export function Amount({
  name = 'amount',
  label = '金额（元）',
  value,
  max,
  min = 0.01,
}: {
  name?: string;
  label?: string;
  value?: number;
  max?: number;
  min?: number;
}) {
  return (
    <label>
      {label}
      <AmountInput
        type="number"
        name={name}
        step=".01"
        required
        min={min}
        max={max}
        defaultValue={value}
      />
    </label>
  );
}
export function Reason() {
  return (
    <label>
      办理原因
      <TextInput name="reason" required pattern=".*\S.*" maxLength={500} />
    </label>
  );
}
