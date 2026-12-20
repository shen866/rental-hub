import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  usersControllerListOptions,
  roomsControllerListOptions,
  workOrdersControllerList,
  workOrdersControllerCreate,
  workOrdersControllerTransfer,
  workOrdersControllerComplete,
  workOrdersControllerAccept,
  workOrderStatusLabels,
  workOrderTypeOptions,
  workOrderTypeLabels,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import {
  Action,
  Amount,
  Pager,
  read,
  useRead,
  today,
} from '../operations/forms';
import ActionError from '../../components/ActionError';
import Drawer from '../../components/Drawer';

/** 可跨搜索结果保留同一公寓内选中的多间房。 */
function NewOrder({ id, done }: { id: string; done: () => void }) {
  const [keyword, search] = useState('');
  const [selected, choose] = useState<Record<string, string>>({});
  const rooms = useRead(id, ['orderRooms', keyword], (r) =>
    roomsControllerListOptions(
      { keyword: keyword || undefined, pageSize: 50 },
      r,
    ),
  );
  return (
    <Action
      id={id}
      title="提交工单"
      disabled={rooms.isError}
      done={done}
      run={(f, r) =>
        workOrdersControllerCreate(
          {
            apartmentId: id,
            roomIds: Object.keys(selected),
            type: read(f, 'type') as WorkOrderDto['type'],
            description: read(f, 'description'),
            expectedCompletionAt: read(f, 'date'),
            affectsRental: f.has('block'),
          },
          r,
        )
      }
    >
      <label>
        工单类型
        <select name="type">
          {workOrderTypeOptions.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        查找房号
        <input
          value={keyword}
          onChange={(e) => search(e.target.value)}
          placeholder="显示前 50 间，可继续搜索"
        />
      </label>
      <ActionError error={rooms.error} />
      <div className="roomChoices">
        {rooms.data?.items.map((t) => (
          <button
            type="button"
            aria-pressed={!!selected[t.id]}
            key={t.id}
            onClick={() => {
              const next = { ...selected };
              if (next[t.id]) delete next[t.id];
              else next[t.id] = t.roomNo;
              choose(next);
            }}
          >
            {t.roomNo}
          </button>
        ))}
      </div>
      <small>已选 {Object.values(selected).join('、') || '无'}</small>
      <label>
        预计完工日
        <input name="date" required type="date" defaultValue={today()} />
      </label>
      <label>
        问题描述
        <input name="description" required />
      </label>
      <label className="check">
        <input type="checkbox" name="block" />
        验收前限制出租
      </label>
    </Action>
  );
}
/** 验收后刷新工单并按来源打开应付，解除出租限制由服务端处理。 */
export default function WorkOrders({ id }: { id: string }) {
  const { can } = useScope();
  const [page, go] = useState(1);
  const [creating, open] = useState(false);
  const [scope, set] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const manage = can(id, 'work_order:manage');
  const orders = useRead(id, ['orders', scope, page], (r) =>
    workOrdersControllerList({ scope, page, pageSize: 20 }, r),
  );
  const people = useRead(id, ['assignees'], usersControllerListOptions, manage);
  return (
    <>
      <div className="line">
        {(['OPEN', 'CLOSED'] as const).map((k) => (
          <button
            key={k}
            aria-pressed={scope === k}
            onClick={() => {
              go(1);
              set(k);
            }}
          >
            {k === 'OPEN' ? '待处理' : '已验收'}
          </button>
        ))}
        {manage && (
          <button className="primary" onClick={() => open(true)}>
            新建报修
          </button>
        )}
      </div>
      {creating && (
        <Drawer title="新建工单" onClose={() => open(false)}>
          <NewOrder
            id={id}
            done={() => {
              open(false);
              set('OPEN');
              go(1);
            }}
          />
        </Drawer>
      )}
      <ActionError error={orders.error ?? people.error} />
      <div className="cards">
        {orders.data?.items.map((o) => (
          <article className="card stack" key={o.id}>
            <h3>
              {workOrderTypeLabels[o.type]} ·{' '}
              {o.rooms.map((r) => r.roomNo).join('、')} ·{' '}
              {workOrderStatusLabels[o.status]}
            </h3>
            <span>{o.description}</span>
            <small>
              {o.assignee ?? '未指派'} · 预计{' '}
              {o.expectedCompletionAt.slice(0, 10)} ·{' '}
              {o.affectsRental && o.status !== 'COMPLETED'
                ? '限制出租'
                : '不限制出租'}
            </small>
            {manage && o.status !== 'COMPLETED' && (
              <Action
                id={id}
                title="确认派工"
                run={(f, r) =>
                  workOrdersControllerTransfer(
                    o.id,
                    { assigneeId: read(f, 'person') },
                    r,
                  )
                }
              >
                <label>
                  负责人
                  <select
                    name="person"
                    required
                    defaultValue={o.assigneeId ?? ''}
                  >
                    <option value="">请选择成员</option>
                    {people.data?.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.username}
                      </option>
                    ))}
                  </select>
                </label>
              </Action>
            )}
            {manage && o.status === 'IN_PROGRESS' ? (
              <Action
                id={id}
                title="提交完工"
                run={(f, r) =>
                  workOrdersControllerComplete(
                    o.id,
                    { cost: Number(read(f, 'amount')) },
                    r,
                  )
                }
              >
                <Amount label="维修成本（元）" min={0} />
              </Action>
            ) : (
              <span>成本 ¥{o.cost}</span>
            )}
            {can(id, 'work_order:accept') &&
              o.status === 'PENDING_ACCEPTANCE' && (
                <Action
                  id={id}
                  title="验收通过"
                  done={() => {
                    set('CLOSED');
                    go(1);
                  }}
                  run={(_, r) => workOrdersControllerAccept(o.id, r)}
                />
              )}
            {o.expenseId && can(id, 'expense:view') && (
              <Link to={'/expenses?apt=' + id + '&item=' + o.expenseId}>
                查看维修支出
              </Link>
            )}
          </article>
        ))}
      </div>
      {orders.data && <Pager page={page} set={go} total={orders.data.total} />}
    </>
  );
}
