import { Button } from '../components/ui/Controls';
import { FieldPair } from '../components/ui/Layout';
import { TextInput, AmountInput } from '../components/ui/Inputs';
import { useRef, type FormEvent } from 'react';
import {
  ApiError,
  useAccountAccessControllerProvision,
  useAccountAccessControllerSelf,
} from '@rental-hub/api-client';
import Drawer from '../components/ui/Drawer';
import Notice from '../components/ui/Notice';

export type EntryProps = {
  onClose: () => void;
  enter: (id: string, name: string) => void;
};

/** 同一份建寓资料重试时复用请求号，创建成功后只重试加载经营范围。 */
export default function Provision({ onClose, enter }: EntryProps) {
  const last = useRef<{ key: string; id: string } | undefined>(undefined);
  const self = useAccountAccessControllerSelf({
    query: { refetchOnWindowFocus: false },
  });
  const create = useAccountAccessControllerProvision({
    mutation: {
      onSuccess: ({ data }, { data: input }) =>
        enter(data.apartmentId, input.name),
    },
  });
  const quota = self.data?.data;
  const limit =
    quota && quota.apartments >= 0 && quota.owned >= quota.apartments;
  /** 金额保留到分，未填写时由公寓设置决定。 */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quota || limit || create.isPending) return;
    const fields = new FormData(event.currentTarget);
    const input = {
      name: (fields.get('name') as string).trim(),
      address: (fields.get('address') as string).trim(),
      defaultPowerUnitPrice: Number(fields.get('power')) || undefined,
      defaultWaterUnitPrice: Number(fields.get('water')) || undefined,
    };
    const key = JSON.stringify(input);
    if (last.current?.key !== key)
      last.current = { key, id: crypto.randomUUID() };
    create.mutate({ data: { ...input, requestId: last.current.id } });
  }
  return (
    <Drawer title="新建公寓" onClose={onClose}>
      {self.error ? (
        <Notice error={self.error} retry={() => void self.refetch()} />
      ) : !quota ? (
        <Notice message="正在查询创建额度…" />
      ) : (
        <>
          <small>
            已创建 {quota.owned} 栋 ·{' '}
            {quota.apartments < 0
              ? '不限数量'
              : '上限 ' + quota.apartments + ' 栋'}
          </small>
          {limit ? (
            <Notice message="已达公寓创建上限，可联系管理员调整额度。" />
          ) : (
            <form onSubmit={submit}>
              <fieldset className="stack" disabled={create.isPending}>
                <label>
                  公寓名称
                  <TextInput
                    name="name"
                    required
                    pattern=".*\S.*"
                    maxLength={100}
                  />
                </label>
                <label>
                  详细地址
                  <TextInput
                    name="address"
                    required
                    pattern=".*\S.*"
                    maxLength={200}
                  />
                </label>
                <h3>默认单价（选填）</h3>
                <FieldPair>
                  {[
                    ['water', '水费（元/吨）'],
                    ['power', '电费（元/度）'],
                  ].map(([name, title]) => (
                    <label key={name}>
                      {title}
                      <AmountInput
                        name={name}
                        type="number"
                        min="0.01"
                        max="99999999.99"
                        step="0.01"
                        inputMode="decimal"
                      />
                    </label>
                  ))}
                </FieldPair>
                {create.isError && (
                  <p role="alert">
                    {create.error instanceof ApiError &&
                    create.error.status < 500
                      ? create.error.message
                      : '创建结果未确认，请保留原资料重试。'}
                  </p>
                )}
                <Button type="submit">创建并进入</Button>
              </fieldset>
            </form>
          )}
        </>
      )}
    </Drawer>
  );
}
