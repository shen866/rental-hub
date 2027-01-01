import {
  ApiError,
  apartmentsControllerRemoval,
  apartmentsControllerRemoveMistake,
  getAccountAccessControllerChoicesQueryKey,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  ActionGrid,
  Button,
  Card,
  Drawer,
  Info,
  TextInput,
  useConfirmation,
  useSuccess,
  LoadingState,
} from '@rental-hub/ui';
import { useRead } from '../../auth/useRead';
import { apartmentHeaderClasses } from '../../components/business/styles';

/** 误录清理单独授权。切换公寓或影响变化后不得复用名称确认。 */
export function ApartmentData({
  id,
  close,
}: {
  id: string;
  close: () => void;
}) {
  const { scope, removed } = useScope();
  const client = useQueryClient();
  const navigate = useNavigate();
  const success = useSuccess();
  const ask = useConfirmation();
  const query = useRead(id, ['removal'], (r) =>
    apartmentsControllerRemoval(id, r),
  );
  const a = query.data;
  const [token, open] = useState('');
  const [name, set] = useState('');
  const [code, setCode] = useState('');
  const [agree, check] = useState(false);
  const valid =
    !!a &&
    a.token === token &&
    code === (a.code ?? id) &&
    name === a.name &&
    agree &&
    !query.error &&
    !query.isFetching;
  const remove = useMutation({
    mutationFn: async () => {
      if (
        !a ||
        !valid ||
        !(await ask(name + ' · ' + id + ' 的经营数据将永久清除，无法撤销。', {
          danger: true,
          title: '永久删除误录公寓',
          action: '确认永久删除',
        }))
      )
        return false;
      await apartmentsControllerRemoveMistake(
        id,
        { name, acknowledged: agree, token },
        (await scope.enter(id)).request,
      );
      return true;
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        check(false);
        set('');
        setCode('');
        await query.refetch();
      }
    },
    onSuccess: async (done) => {
      if (!done) return;
      client.removeQueries({
        queryKey: getAccountAccessControllerChoicesQueryKey(),
      });
      success('已永久删除误录公寓');
      await navigate('/apartments', { replace: true });
      removed(id);
    },
  });
  const back = () => {
    set('');
    setCode('');
    check(false);
    open('');
    remove.reset();
  };
  return (
    <Drawer
      title={token ? '删除误录公寓' : '公寓高级设置'}
      grouped
      onBack={token ? back : close}
      onClose={close}
      busy={remove.isPending}
      footer={
        token && (
          <Button
            tone="danger"
            disabled={!valid || remove.isPending}
            onClick={() => remove.mutate()}
          >
            永久删除公寓
          </Button>
        )
      }
    >
      {!a || query.error ? (
        query.error ? (
          <Notice error={query.error} retry={() => void query.refetch()} />
        ) : (
          <LoadingState>核对公寓数据…</LoadingState>
        )
      ) : !token ? (
        <>
          <section className={apartmentHeaderClasses}>
            <h2>{a.name}</h2>
            <p>
              {a.code ?? id} · {a.rooms} 间房 · 在履 {a.occupied} 份 · 拿房合同{' '}
              {a.contracts} 份
            </p>
          </section>
          <p>
            仅公寓所有者可永久删除误录公寓。正常结束经营请在拿房合同中办理退出。
          </p>
          <ActionGrid
            items={[
              {
                id: 'remove',
                icon: 'Trash',
                danger: true,
                label: '误录删除',
                onClick: () => open(a.token),
              },
            ]}
          />
        </>
      ) : (
        <>
          <Card stack>
            <h3 className="tw:text-error-fg">永久删除 · {a.name}</h3>
            <Info label="公寓编号">{a.code ?? id}</Info>
            {a.code && <small>{id}</small>}
            <Info label="房间 / 拿房合同">
              {a.rooms} 间 / {a.contracts} 份
            </Info>
            <Info label="租约 / 预订">
              {a.leases} 份 / {a.bookings} 笔
            </Info>
            <Info label="账单 / 收付款">
              {a.bills} 笔 / {a.payments} 笔
            </Info>
            <Info label="押金 / 退出记录">
              {a.deposits} 笔 / {a.exits} 条
            </Info>
            <Info label="工单 / 抄表">
              {a.orders} 条 / {a.readings} 条
            </Info>
          </Card>
          <p>
            以上经营数据将永久清除，无法撤销。保留房东、租客和账号资料，其他公寓不受影响。
          </p>
          {token !== a.token ? (
            <Notice message="范围已变化，请返回重新核对。" retry={back} />
          ) : (
            <Card stack>
              <TextInput
                label="输入公寓编号确认"
                autoComplete="off"
                value={code}
                onChange={(ev) => setCode(ev.target.value)}
              />
              <TextInput
                label="输入完整公寓名称确认"
                autoComplete="off"
                value={name}
                onChange={(ev) => set(ev.target.value)}
              />
              <TextInput
                type="checkbox"
                label="我已核对公寓编号和永久删除范围"
                checked={agree}
                onChange={(ev) => check(ev.target.checked)}
              />
            </Card>
          )}
          <OperationError error={remove.error} />
        </>
      )}
    </Drawer>
  );
}
