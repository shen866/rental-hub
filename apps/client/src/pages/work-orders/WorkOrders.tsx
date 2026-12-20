import { FormChoice, FormDate } from '../../components/ui/FormPanels';
import { CardGrid } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Controls';
import { SearchBar, TextInput } from '../../components/ui/Inputs';
import { useState } from 'react';
import { WorkOrderCard } from '../../components/business/WorkOrderCard';
import { RoomOptions } from '../../components/business/Housing';
import { Link } from 'react-router-dom';
import {
  usersControllerListOptions,
  roomsControllerListOptions,
  workOrdersControllerList,
  workOrdersControllerCreate,
  workOrdersControllerTransfer,
  workOrdersControllerComplete,
  workOrdersControllerAccept,
  workOrderTypeOptions,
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
import ActionError from '../../components/business/ActionError';
import Drawer from '../../components/ui/Drawer';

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
      <div className="controlField">
        工单类型
        <FormChoice fieldTitle="工单类型" name="type">
          {workOrderTypeOptions.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </FormChoice>
      </div>
      <label>
        查找房号
        <SearchBar
          value={keyword}
          onChange={(e) => search(e.target.value)}
          placeholder="显示前 50 间，可继续搜索"
        />
      </label>
      <ActionError error={rooms.error} />
      <RoomOptions
        rooms={rooms.data?.items ?? []}
        selected={Object.keys(selected)}
        onPick={(id, no) => {
          const next = { ...selected };
          if (next[id]) delete next[id];
          else next[id] = no;
          choose(next);
        }}
      />
      <small>已选 {Object.values(selected).join('、') || '无'}</small>
      <div className="controlField">
        预计完工日
        <FormDate
          fieldTitle="预计完工日"
          name="date"
          required
          type="date"
          defaultValue={today()}
        />
      </div>
      <label>
        问题描述
        <TextInput name="description" required />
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
          <Button
            variant="link"
            key={k}
            aria-pressed={scope === k}
            onClick={() => {
              go(1);
              set(k);
            }}
          >
            {k === 'OPEN' ? '待处理' : '已验收'}
          </Button>
        ))}
        {manage && <Button onClick={() => open(true)}>新建报修</Button>}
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
      <CardGrid>
        {orders.data?.items.map((o) => (
          <WorkOrderCard key={o.id} order={o}>
            {' '}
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
                <div className="controlField">
                  负责人
                  <FormChoice
                    fieldTitle="负责人"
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
                  </FormChoice>
                </div>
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
          </WorkOrderCard>
        ))}
      </CardGrid>
      {orders.data && <Pager page={page} set={go} total={orders.data.total} />}
    </>
  );
}
