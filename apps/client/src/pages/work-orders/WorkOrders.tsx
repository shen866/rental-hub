import { Notice } from '../../components/business';
import { useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Button, Choice, Flex, Segments } from '@rental-hub/ui';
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
  const visible = scope.apartments.filter((a) =>
    can(a.apartmentId, 'work_order:view'),
  );
  if (!visible.length)
    return <Notice message="当前范围没有可查看工单的公寓。" />;
  const members = visible.filter((a) => !apt || a.apartmentId === apt);
  return (
    <div className="tw:grid tw:gap-md">
      {(!compact || view !== 'OPEN') && (
        <Segments<typeof view>
          label="工单视图"
          value={view}
          onChange={set}
          items={[
            { value: 'OPEN', label: '待处理' },
            { value: 'CLOSED', label: '已验收' },
            { value: 'LOG', label: '工单历史' },
          ]}
          className="tw:desktop:max-w-120"
        />
      )}
      {!roomId && (
        <Flex align="center" justify="space-between" wrap gap="sm">
          {!compact && (
            <Choice
              autoWidth
              label="工单公寓"
              value={apt}
              onChange={filter}
              options={[
                { value: '', label: '全部公寓' },
                ...visible.map((a) => ({
                  value: a.apartmentId,
                  label: label(a.apartmentId, a.name),
                })),
              ]}
            />
          )}
          {scope.apartments.some((a) =>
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
      )}
      {creating && (
        <OrderPicker
          close={() => open(false)}
          done={(target, completed) => {
            open(false);
            filter(target);
            set(completed ? 'CLOSED' : 'OPEN');
          }}
        />
      )}
      {!members.length && <p>当前范围没有可查看工单的公寓。</p>}
      {!!members.length && (
        <Orders
          key={view + ':' + apt}
          ids={members.map((a) => a.apartmentId)}
          roomId={roomId}
          scope={view}
          accepted={() => set('CLOSED')}
        />
      )}
    </div>
  );
}
