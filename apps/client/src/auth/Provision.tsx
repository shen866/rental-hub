import {
  apartmentGroupsControllerReplace,
  ApiError,
  getApartmentGroupsControllerListQueryKey,
  useAccountAccessControllerProvision,
  useAccountAccessControllerSelf,
  useApartmentGroupsControllerList,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Notice, TaskDrawer } from '../components/business';
import {
  DrawerFooter,
  Button,
  Card,
  FieldStack,
  FormStack,
  Grid,
  TextInput,
} from '../components/ui';
import { adminDrawerClasses } from '../styles/drawerLayouts';

export type EntryProps = {
  onClose: () => void;
  enter: (id: string, name: string) => void;
};

/** 同一份建寓资料重试时复用请求号，创建成功后只重试加载公寓组合。 */
export default function Provision({ onClose, enter }: EntryProps) {
  const last = useRef<{ key: string; id: string } | undefined>(undefined);
  const self = useAccountAccessControllerSelf({
    query: { refetchOnWindowFocus: false },
  });
  const groups = useApartmentGroupsControllerList();
  const client = useQueryClient();
  const [ids, choose] = useState<string[]>([]);
  const assign = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const result = await groups.refetch({ throwOnError: true });
      for (const key of ids) {
        const group = result.data?.data.find((g) => g.id === key);
        if (!group) throw new Error('组合已变更');
        const apartmentIds = group.apartments.map((a) => a.apartmentId);
        if (!apartmentIds.includes(id))
          await apartmentGroupsControllerReplace(key, {
            version: group.version,
            apartmentIds: [...apartmentIds, id],
          });
      }
      return { id, name };
    },
    onSettled: () =>
      client.invalidateQueries({
        queryKey: getApartmentGroupsControllerListQueryKey(),
      }),
    onSuccess: ({ id, name }) => enter(id, name),
  });
  const create = useAccountAccessControllerProvision({
    mutation: {
      onSuccess: ({ data }, { data: input }) =>
        ids.length
          ? assign.mutate({ id: data.apartmentId, name: input.name })
          : enter(data.apartmentId, input.name),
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
  const created = create.data?.data;
  const resume = () => enter(created.apartmentId, create.variables.data.name);
  return (
    <TaskDrawer
      busy={assign.isPending}
      title="新建公寓"
      className={adminDrawerClasses}
      grouped
      progress={{
        steps: [
          { id: 'apartment', label: '公寓信息' },
          { id: 'rooms', label: '房间初始化' },
        ],
        current: 0,
      }}
      onClose={created ? resume : onClose}
    >
      {created ? (
        <Card stack>
          <h3>公寓已创建</h3>
          {assign.error ? (
            <>
              <p>部分组合未加入，请重试。已加入的组合会保留。</p>
              <DrawerFooter>
                <Button onClick={() => assign.mutate(assign.variables)}>
                  重试加入组合
                </Button>
                <Button appearance="link" onClick={resume}>
                  跳过未完成的组合
                </Button>
              </DrawerFooter>
            </>
          ) : (
            <small>正在准备房间初始化…</small>
          )}
        </Card>
      ) : (
        <>
          {self.error ? (
            <Notice
              error={self.error}
              busy={self.isFetching}
              retry={() => void self.refetch()}
            />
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
                <FormStack className="" onSubmit={submit}>
                  <FieldStack disabled={create.isPending}>
                    <Card stack>
                      <h3>基本信息</h3>
                      <TextInput
                        label="公寓名称"
                        name="name"
                        required
                        pattern=".*\S.*"
                        maxLength={100}
                      />
                      <TextInput
                        label="详细地址"
                        name="address"
                        required
                        pattern=".*\S.*"
                        maxLength={200}
                      />
                    </Card>
                    <Card stack>
                      <h3>默认水电单价（选填）</h3>
                      <Grid columns={2}>
                        {[
                          ['water', '水费（元/吨）'],
                          ['power', '电费（元/度）'],
                        ].map(([name, title]) => (
                          <TextInput
                            decimal
                            key={name}
                            label={title}
                            name={name}
                            min="0.01"
                            max="99999999.99"
                            inputMode="decimal"
                          />
                        ))}
                      </Grid>
                      <small>新签租约自动带入，可单独调整。</small>
                    </Card>
                    <Card stack>
                      <h3>加入组合（可多选）</h3>
                      {groups.error && (
                        <Notice
                          error={groups.error}
                          busy={groups.isFetching}
                          retry={() => void groups.refetch()}
                        />
                      )}
                      {groups.data?.data.map((g) => (
                        <TextInput
                          key={g.id}
                          label={g.name}
                          type="checkbox"
                          checked={ids.includes(g.id)}
                          onChange={(e) =>
                            choose(
                              e.target.checked
                                ? [...ids, g.id]
                                : ids.filter((i) => i !== g.id),
                            )
                          }
                        />
                      ))}
                      <small>不选组合时，仍可从全部公寓查看。</small>
                    </Card>
                    {create.isError && (
                      <p role="alert">
                        {create.error instanceof ApiError &&
                        create.error.status < 500
                          ? create.error.message
                          : '创建结果未确认，请保留原资料重试。'}
                      </p>
                    )}
                    <DrawerFooter>
                      <Button type="submit">下一步 · 初始化房间</Button>
                    </DrawerFooter>
                  </FieldStack>
                </FormStack>
              )}
            </>
          )}
        </>
      )}{' '}
    </TaskDrawer>
  );
}
