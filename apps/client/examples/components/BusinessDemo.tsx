import { useState } from 'react';
import * as U from '@rental-hub/ui';
import { BillingDemo } from './BillingDemo';
import type { Entry } from './catalog';
import { TaskDrawer } from '../../src/components/business';
import Notice from '@rental-hub/frontend/Notice';
import { RangeField } from '../../src/pages/leases/RangeField';
const rentRooms = [
  { no: '301', rent: 1800 },
  { no: '302', rent: 2400 },
  { no: '303', rent: 3600 },
];

export function BusinessDemo({ name }: { name: Entry['name'] }) {
  const [checked, toggle] = useState(false);
  const notify = U.useSuccess();
  const [range, change] = useState(['1500', '3200']);
  const rentLow = Number(range[0]) || 0;
  const rentHigh = Number(range[1]) || Infinity;
  const matchedRent = rentRooms.filter(
    (room) => room.rent >= rentLow && room.rent <= rentHigh,
  );
  const [tasking, task] = useState(false);
  const [taskStep, setTaskStep] = useState(0);
  const [reloads, setReloads] = useState(0);
  if (name === 'OperatingAction' || name === 'OperationError')
    return <BillingDemo name={name} />;
  const demos = {
    RangeField: (
      <U.Flex direction="column" gap="sm">
        <RangeField label="月租金（元）" value={range} onChange={change} />
        <small role="status">符合租金范围的房源：{matchedRent.length} 间</small>
        <U.Flex gap="sm" wrap>
          {matchedRent.map((room) => (
            <U.Tag key={room.no} tone="neutral">
              {room.no} · ¥{room.rent}
            </U.Tag>
          ))}
        </U.Flex>
      </U.Flex>
    ),
    Notice: (
      <U.Flex direction="column" gap="sm">
        <Notice
          message="加载失败，请检查网络"
          retry={() => {
            setReloads((count) => count + 1);
            notify('已重新加载示例');
          }}
        />
        <small role="status">已重新加载 {reloads} 次</small>
      </U.Flex>
    ),
    TaskDrawer: (
      <U.Flex gap="sm" wrap>
        <U.Button
          onClick={() => {
            setTaskStep(0);
            task(true);
          }}
        >
          打开分步办理
        </U.Button>
        {tasking && (
          <TaskDrawer
            title="筛选房源"
            progress={{
              steps: [
                { id: 'filter', label: '筛选' },
                { id: 'review', label: '核对' },
              ],
              current: taskStep,
            }}
            onClose={() => task(false)}
            footer={<U.Button onClick={() => task(false)}>完成</U.Button>}
          >
            <U.Flex direction="column" gap="md">
              {taskStep === 0 ? (
                <>
                  <U.Toggle
                    label="仅看空置"
                    checked={checked}
                    onChange={toggle}
                  />
                  <small>第 1 步：筛选条件</small>
                </>
              ) : (
                <small>第 2 步：核对筛选出的 3 间房源</small>
              )}
              <U.Flex gap="sm" wrap>
                {taskStep === 1 && (
                  <U.Button appearance="soft" onClick={() => setTaskStep(0)}>
                    上一步
                  </U.Button>
                )}
                {taskStep === 0 && (
                  <U.Button onClick={() => setTaskStep(1)}>下一步</U.Button>
                )}
              </U.Flex>
            </U.Flex>
          </TaskDrawer>
        )}
      </U.Flex>
    ),
  };
  return demos[name];
}
