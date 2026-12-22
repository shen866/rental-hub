import { useState, type ReactElement } from 'react';
import * as U from '../../src/components/ui';
import { iconLabels } from './iconLabels';
import { status } from './controls';

const rooms = [
  { no: '301', status: 'vacant' },
  { no: '302', status: 'occupied' },
  { no: '303', status: 'vacant' },
  { no: '304', status: 'occupied' },
] as const;

/** 在各自的预览实例内维护导航和选择状态。 */
export function ControlsDemo({
  name,
  thumbnail,
}: {
  name: string;
  thumbnail: boolean;
}) {
  const success = U.useSuccess();
  const done = () => success('已触发操作');
  const [checked, toggle] = useState(false);
  const [index, select] = useState(0);
  const [label, set] = useState('全部');
  const [view, setView] = useState('速览');
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(3);
  const [entered, setEntered] = useState('尚未进入');
  const examples: Record<string, ReactElement> = {
    Button: thumbnail ? (
      <div style={{ display: 'grid', gap: 10, justifyContent: 'center' }}>
        <U.Button>新增房间</U.Button>
        <U.Button appearance="soft">保存草稿</U.Button>
      </div>
    ) : (
      <U.Flex align="center" justify="space-between" gap="sm" wrap>
        <U.Button icon="Add" onClick={done}>
          新增房间
        </U.Button>
        <U.Button appearance="soft" onClick={done}>
          保存草稿
        </U.Button>
        <U.Button appearance="link" onClick={done}>
          查看详情
        </U.Button>
        <U.Button
          appearance="headIcon"
          icon="Left"
          label="返回"
          onClick={done}
        />
        <U.Button disabled>不可用</U.Button>
      </U.Flex>
    ),
    Icon: thumbnail ? (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 23,
          color: 'var(--accent)',
        }}
      >
        <U.Icon name="Home" size={36} />
        <U.Icon name="Calendar" size={36} />
        <U.Icon name="Bell" size={36} />
      </div>
    ) : (
      <div className="guide-icons">
        {(Object.keys(iconLabels) as (keyof typeof iconLabels)[]).map(
          (icon) => (
            <div key={icon}>
              <U.Icon name={icon} size={24} />
              <b>{iconLabels[icon]}</b>
              <small>{icon}</small>
            </div>
          ),
        )}
      </div>
    ),
    Badge: (
      <U.Flex direction="column" align="center" gap="sm">
        <span
          style={{ position: 'relative', display: 'inline-flex', width: 48 }}
        >
          <U.Icon name="Bill" size={40} />
          <U.Badge
            count={pending}
            label={pending ? pending + ' 项待办' : undefined}
          />
        </span>
        <small>待处理账单：{pending} 项</small>
        <U.Button
          appearance="soft"
          disabled={!pending}
          onClick={() => setPending((count) => Math.max(0, count - 1))}
        >
          完成一项
        </U.Button>
      </U.Flex>
    ),
    Tag: thumbnail ? (
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
        {status}
        <U.Tag tone="success">在租</U.Tag>
        <U.Tag tone="error">逾期</U.Tag>
      </div>
    ) : (
      <U.Flex align="center" justify="space-between" gap="sm" wrap>
        {status}
        <U.Tag tone="success">在租</U.Tag>
        <U.Tag tone="error">维修</U.Tag>
        <U.Tag tone="error">逾期</U.Tag>
      </U.Flex>
    ),
    Segments: (
      <U.Flex direction="column" gap="card-gap">
        <U.Segments
          label="房态"
          items={(['全部', '在租', '空置'] as const).map((value) => ({
            value,
            label: value,
          }))}
          value={label}
          onChange={set}
        />
        <U.Segments
          label="视图"
          items={[
            { value: '速览', label: '速览', icon: 'Grid' },
            { value: '日历', label: '日历', icon: 'Calendar' },
            { value: '列表', label: '列表', icon: 'UnorderedList' },
          ]}
          value={view}
          onChange={setView}
        />
        <U.Card stack>
          <small>测试筛选效果</small>
          <strong>
            当前显示：{label}
            {label === '全部'
              ? ' · 12 间'
              : label === '在租'
                ? ' · 8 间'
                : ' · 4 间'}
          </strong>
          <small>房源视图：{view}</small>
        </U.Card>
      </U.Flex>
    ),
    Toggle: (
      <U.Flex direction="column" gap="md">
        <U.Toggle label="仅看空置" checked={checked} onChange={toggle} />
        <small>{checked ? '仅显示空置房间' : '显示全部房间'}</small>
        <U.Flex gap="sm" wrap>
          {rooms
            .filter((room) => !checked || room.status === 'vacant')
            .map((room) => (
              <U.Tag
                key={room.no}
                tone={room.status === 'vacant' ? 'warning' : 'success'}
              >
                {room.no} · {room.status === 'vacant' ? '空置' : '在租'}
              </U.Tag>
            ))}
        </U.Flex>
      </U.Flex>
    ),
    Steps: (
      <U.Flex direction="column" gap="card-gap">
        <U.Steps
          items={[
            { id: 'room', label: '选房' },
            { id: 'sign', label: '签约' },
            { id: 'review', label: '核对' },
          ]}
          current={index}
        />
        <U.Button appearance="soft" onClick={() => select((index + 1) % 3)}>
          {index === 2 ? '重新开始' : '下一步'}
        </U.Button>
      </U.Flex>
    ),
    ListRow: (
      <U.Flex direction="column" gap="sm">
        <div className="tw:rounded-card tw:bg-surface tw:px-md tw:shadow-card">
          <U.ListRow
            icon="Home"
            title="房间管理"
            description="新增房间或调整挂牌价"
            tail="12 间"
            onClick={() => {
              setEntered('房间管理');
              done();
            }}
          />
          <U.ListRow
            icon="File"
            title="租约设置"
            description="管理续租与费用规则"
            onClick={() => {
              setEntered('租约设置');
              done();
            }}
          />
          <U.ListRow
            icon="Bill"
            title="收款设置"
            description="维护默认收付方式"
            onClick={() => {
              setEntered('收款设置');
              done();
            }}
          />
        </div>
        <small role="status">最近进入：{entered}</small>
      </U.Flex>
    ),
    StickyGroup: (
      <div className="tw:h-26 tw:overflow-auto tw:bg-page">
        <U.StickyGroup title="青禾里 · 10F" count="4 间">
          <U.Flex gap="sm" wrap>
            {['1001', '1002', '1003', '1004'].map((no) => (
              <U.Tag key={no} tone="neutral">
                {no}
              </U.Tag>
            ))}
          </U.Flex>
        </U.StickyGroup>
        <U.StickyGroup title="青禾里 · 9F" count="2 间">
          <U.Flex gap="sm" wrap>
            {['901', '902'].map((no) => (
              <U.Tag key={no} tone="neutral">
                {no}
              </U.Tag>
            ))}
          </U.Flex>
        </U.StickyGroup>
      </div>
    ),
    Pager: (
      <U.Flex direction="column" gap="md">
        <U.Card stack>
          <small>第 {page} 页</small>
          <strong>
            显示第 {(page - 1) * 20 + 1}–{Math.min(page * 20, 68)} 条，共 68 条
          </strong>
        </U.Card>
        <U.Pager page={page} total={68} onPageChange={setPage} />
      </U.Flex>
    ),
  };
  return examples[name];
}
