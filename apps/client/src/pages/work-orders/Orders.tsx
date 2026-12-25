import { workOrdersControllerRemove } from '@rental-hub/api-client';
import { DeleteRecord } from '../../components/business';
import { workOrdersControllerList } from '@rental-hub/api-client';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  ActionGrid,
  type Action,
  Disclosure,
  Drawer,
  Grid,
  Pager,
} from '../../components/ui';
import { useRead } from '../../auth/useRead';
import { WorkOrderCard } from './WorkOrderCard';

import { AssignOrder } from './AssignOrder';
import { CompleteOrder } from './CompleteOrder';
import { AcceptOrder } from './AcceptOrder';

type TaskId = 'assign' | 'complete' | 'accept';
type Task = Pick<Action, 'icon' | 'label'> & {
  id: TaskId;
  render: (close: () => void) => ReactNode;
};

/** 历史只展示实际记录的办理节点，未验收也可回查。 */
export function Orders({
  compact,
  id,
  roomId,
  scope,
  accepted,
}: {
  compact?: boolean;
  id: string;
  roomId?: string;
  scope: 'OPEN' | 'CLOSED' | 'LOG';
  accepted: () => void;
}) {
  const { can, label } = useScope();
  const [page, go] = useState(1);
  const [openTask, setOpenTask] = useState<{
    orderId: string;
    taskId: TaskId;
  }>();
  const manage = scope !== 'LOG' && can(id, 'work_order:manage');
  const orders = useRead(id, ['orders', scope, page, roomId], (r) =>
    workOrdersControllerList(
      {
        scope: scope === 'LOG' ? undefined : scope,
        page,
        pageSize: 20,
        roomId,
      },
      r,
    ),
  );
  useEffect(() => {
    if (
      openTask &&
      !orders.data?.items.some((order) => order.id === openTask.orderId)
    )
      setOpenTask(undefined);
  }, [openTask, orders.data]);
  return (
    <>
      {orders.error ? (
        <Notice
          error={orders.error}
          retry={() => void orders.refetch()}
          busy={orders.isFetching}
        />
      ) : !orders.data ? (
        <Notice message="正在读取工单…" />
      ) : !orders.data.items.length ? (
        <Notice message="暂无工单" />
      ) : null}
      <Grid>
        {orders.data?.items.map((o) => {
          const tasks: Task[] = [];
          if (manage && o.status !== 'COMPLETED')
            tasks.push({
              id: 'assign',
              label: '派工',
              icon: 'User',
              render: (close) => (
                <AssignOrder
                  id={id}
                  close={close}
                  orderId={o.id}
                  assigneeId={o.assigneeId ?? null}
                />
              ),
            });
          if (manage && o.status === 'IN_PROGRESS')
            tasks.push({
              id: 'complete',
              label: '提交完工',
              icon: 'Wrench',
              render: (close) => (
                <CompleteOrder id={id} close={close} orderId={o.id} />
              ),
            });
          if (
            scope !== 'LOG' &&
            can(id, 'work_order:accept') &&
            o.status === 'PENDING_ACCEPTANCE'
          )
            tasks.push({
              id: 'accept',
              label: '验收通过',
              icon: 'Check',
              render: (close) => (
                <AcceptOrder
                  id={id}
                  close={() => {
                    close();
                    accepted();
                    go(1);
                  }}
                  orderId={o.id}
                />
              ),
            });
          const subject =
            o.rooms.map((r) => r.roomNo).join('、') + ' · ' + o.description;
          const current =
            openTask?.orderId === o.id
              ? tasks.find((task) => task.id === openTask.taskId)
              : undefined;
          const close = () => setOpenTask(undefined);
          const taskSubject = label(id) + ' · ' + subject;
          return (
            <Disclosure key={o.id} summary={subject} open={!compact}>
              <WorkOrderCard order={o}>
                {scope === 'LOG' &&
                  [
                    { at: o.createdAt, name: '创建 · ' + o.createdByName },
                    ...o.assignments.map((a) => ({
                      at: a.at,
                      name: '派工 · ' + a.name,
                    })),
                    { at: o.completedAt, name: '完工' },
                    { at: o.acceptedAt, name: '验收' },
                  ]
                    .filter((e) => e.at)
                    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
                    .map((e, i) => (
                      <p key={i}>
                        {new Date(e.at).toLocaleString('zh-CN', {
                          timeZone: 'Asia/Shanghai',
                        })}{' '}
                        · {e.name}
                      </p>
                    ))}
                <span>成本 ¥{o.cost}</span>
                {o.expenseId && can(id, 'expense:view') && (
                  <Link to={'/expenses?apt=' + id + '&item=' + o.expenseId}>
                    查看维修支出
                  </Link>
                )}
                {scope !== 'LOG' && (
                  <DeleteRecord
                    apartmentId={id}
                    title="删除工单"
                    subject={
                      o.rooms.map((r) => r.roomNo).join('、') +
                      ' · ' +
                      o.description
                    }
                    target={o.id}
                    impact="将清除整张工单及其维修支出、付款记录，解除该工单对所有关联房间的出租限制。"
                    remove={(r) => workOrdersControllerRemove(o.id, r)}
                    done={() => {
                      if (page > 1 && orders.data.items.length === 1)
                        go(page - 1);
                    }}
                  />
                )}
              </WorkOrderCard>
              <ActionGrid
                items={tasks.map(({ id: taskId, icon, label }) => ({
                  id: taskId,
                  icon,
                  label,
                  onClick: () => setOpenTask({ orderId: o.id, taskId }),
                }))}
              />
              {current &&
                createPortal(
                  <Drawer title={current.label} onBack={close} onClose={close}>
                    <div className="tw:grid tw:gap-md tw:wrap-anywhere">
                      <div className="tw:text-caption tw:text-secondary">
                        {taskSubject}
                      </div>
                      {current.render(close)}
                    </div>
                  </Drawer>,
                  document.body,
                )}
            </Disclosure>
          );
        })}
      </Grid>
      {orders.data && (
        <Pager
          page={page}
          onPageChange={(next) => {
            setOpenTask(undefined);
            go(next);
          }}
          total={orders.data.total}
        />
      )}
    </>
  );
}
