import { useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Button, Choice, Flex } from '../../components/ui';
import { OrderPicker } from './OrderPicker';
import { Orders } from './Orders';

/** 在组合内按栋读取列表，所有写入仍绑定工单所属公寓。 */
export default function WorkOrders({
  id,
  roomId,
  compact,
}: {
  compact?: boolean;
  id?: string;
  roomId?: string;
}) {
  const { scope, can, label } = useScope();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(
    () =>
      !compact &&
      !!id &&
      can(id, 'work_order:manage') &&
      params.get('item') === 'new',
  );
  function open(next: boolean) {
    setCreating(next);
    if (!next && params.get('item') === 'new') {
      params.delete('item');
      setParams(params, { replace: true });
    }
  }
  const [view, set] = useState<'OPEN' | 'CLOSED' | 'LOG'>('OPEN');
  const [apt, filter] = useState(id ?? '');
  const members = scope.apartments.filter(
    (a) =>
      can(a.apartmentId, 'work_order:view') && (!apt || a.apartmentId === apt),
  );
  return (
    <>
      <Flex align="center" justify="space-between" wrap gap="sm">
        {(!compact || view !== 'OPEN') &&
          (['OPEN', 'CLOSED', 'LOG'] as const).map((k) => (
            <Button
              key={k}
              appearance="link"
              aria-pressed={k === view}
              onClick={() => set(k)}
            >
              {{ OPEN: '待处理', CLOSED: '已验收', LOG: '工单历史' }[k]}
            </Button>
          ))}
        {!roomId &&
          scope.apartments.some((a) =>
            can(a.apartmentId, 'work_order:manage'),
          ) && (
            <Button
              appearance={compact ? 'soft' : 'primary'}
              icon={compact ? 'Add' : undefined}
              className={compact ? 'tw:flex-1' : undefined}
              onClick={() => open(true)}
            >
              {compact ? '创建工单' : '新建报修'}
            </Button>
          )}
        {compact && view === 'OPEN' && (
          <Button
            appearance="soft"
            className="tw:flex-1"
            onClick={() => set('LOG')}
          >
            工单历史
          </Button>
        )}
      </Flex>
      {!roomId && !compact && (
        <Choice
          label="工单公寓"
          value={apt}
          onChange={filter}
          options={[
            { value: '', label: '全部公寓' },
            ...scope.apartments.map((a) => ({
              value: a.apartmentId,
              label: label(a.apartmentId, a.name),
            })),
          ]}
        />
      )}
      {creating && (
        <OrderPicker
          close={() => open(false)}
          done={(target) => {
            open(false);
            filter(target);
            set('OPEN');
          }}
        />
      )}
      {members.map((a) => (
        <section key={view + a.membershipId}>
          <h3>{label(a.apartmentId, a.name)}</h3>
          <Orders
            compact={compact}
            id={a.apartmentId}
            roomId={roomId}
            scope={view}
            accepted={() => set('CLOSED')}
          />
        </section>
      ))}
    </>
  );
}
