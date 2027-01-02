import { useTaskDraft } from '../../components/business/useTaskDraft';
import {
  workOrdersControllerRemove,
  workOrderStatusLabels,
  workOrderTypeLabels,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { DeleteRecord, DetailSummary } from '../../components/business';
import {
  ActionGrid,
  type Action,
  Card,
  Drawer,
  Info,
  Tag,
} from '@rental-hub/ui';
import { businessDay } from '../../lib/today';
import { money } from '../../lib/money';
import { AssignOrder } from './AssignOrder';
import { CompleteOrder } from './CompleteOrder';
import { AcceptOrder } from './AcceptOrder';
import { OrderHistory } from './OrderHistory';
import { blocksRental, orderTone, roomNumbers } from './orderSummary';

type View = 'detail' | 'history' | 'assign' | 'complete' | 'accept';
export function OrderDetail({
  order: o,
  id,
  historyOnly,
  close,
  accepted,
  removed,
}: {
  order: WorkOrderDto;
  id: string;
  historyOnly: boolean;
  close: () => void;
  accepted: () => void;
  removed: () => void;
}) {
  const { can, label } = useScope();
  const [view, set] = useState<View>(historyOnly ? 'history' : 'detail');
  const draft = useTaskDraft(view);
  const back = () => set('detail');
  const subject = roomNumbers(o) + ' · ' + o.description;
  const manage = can(id, 'work_order:manage') && o.status !== 'COMPLETED';
  const actions: Action[] = [];
  if (manage && o.status === 'IN_PROGRESS')
    actions.push({
      id: 'complete',
      icon: 'Wrench',
      label: '提交完工',
      primary: !!o.assigneeId,
      onClick: () => set('complete'),
    });
  if (o.status === 'PENDING_ACCEPTANCE' && can(id, 'work_order:accept'))
    actions.push({
      id: 'accept',
      icon: 'Check',
      label: '验收通过',
      primary: true,
      onClick: () => set('accept'),
    });
  if (manage)
    actions.push({
      id: 'assign',
      icon: 'User',
      label: '派工',
      primary: !o.assigneeId && o.status === 'IN_PROGRESS',
      onClick: () => set('assign'),
    });
  const task = actions.find((a) => a.id === view);
  if (task && !historyOnly)
    return (
      <Drawer
        size="large"
        key={view}
        title={task.label}
        onBack={() => draft.leave(back)}
        onClose={() => draft.leave(close)}
      >
        <div className="tw:grid tw:gap-md tw:wrap-anywhere">
          <div className="tw:text-caption tw:text-secondary">
            {label(id)} · {subject}
          </div>
          {view === 'assign' && (
            <AssignOrder
              onEdit={draft.edit}
              id={id}
              orderId={o.id}
              assigneeId={o.assigneeId ?? null}
              close={back}
            />
          )}
          {view === 'complete' && (
            <CompleteOrder
              onEdit={draft.edit}
              id={id}
              orderId={o.id}
              close={back}
            />
          )}
          {view === 'accept' && (
            <>
              <p>
                维修成本 {o.cost == null ? '未登记' : money(o.cost)}
                。验收后解除此工单的出租限制，有费用时生成应付单。
              </p>
              <AcceptOrder
                cost={o.cost ?? 0}
                id={id}
                orderId={o.id}
                close={accepted}
              />
            </>
          )}
        </div>
      </Drawer>
    );
  const history = historyOnly || view === 'history';
  return (
    <Drawer
      size="large"
      grouped
      key={history ? 'history' : 'detail'}
      title={history ? '处理记录' : '工单详情'}
      onBack={history && !historyOnly ? back : undefined}
      onClose={close}
    >
      <DetailSummary
        kind="unit"
        icon="Wrench"
        title={workOrderTypeLabels[o.type] + ' · ' + roomNumbers(o)}
        tag={
          <Tag tone={orderTone[o.status]}>
            {workOrderStatusLabels[o.status]}
          </Tag>
        }
        description={label(id)}
      >
        <div className="tw:mt-md tw:whitespace-pre-wrap">{o.description}</div>
        <div className="tw:flex tw:justify-between tw:gap-sm tw:flex-wrap tw:mt-md">
          <small>负责人 · {o.assignee ?? '未指派'}</small>
          <small className="tw:tabular-nums">
            预计完工 {businessDay(o.expectedCompletionAt)}
          </small>
        </div>
      </DetailSummary>
      <Card flush className="tw:mt-card-gap">
        <Info label="出租限制">
          {blocksRental(o) ? '限制出租' : '不限制出租'}
        </Info>
        <Info label="维修成本">
          {o.cost == null ? '未登记' : money(o.cost)}
        </Info>
        {o.expenseId && can(id, 'expense:view') && (
          <Link
            className="tw:block tw:py-md tw:text-accent"
            to={'/expenses?apt=' + id + '&item=' + o.expenseId}
          >
            查看维修支出
          </Link>
        )}
      </Card>
      {history ? (
        <OrderHistory order={o} />
      ) : (
        <>
          <ActionGrid
            items={[
              ...actions,
              {
                id: 'history',
                icon: 'History',
                label: '处理记录',
                onClick: () => set('history'),
              },
            ]}
          >
            {' '}
            <DeleteRecord
              trigger="grid"
              apartmentId={id}
              title="删除工单"
              subject={subject}
              target={o.id}
              impact="将清除整张工单及其维修支出、付款记录，解除该工单对所有关联房间的出租限制。"
              remove={(r) => workOrdersControllerRemove(o.id, r)}
              done={removed}
            />
          </ActionGrid>
        </>
      )}
    </Drawer>
  );
}
