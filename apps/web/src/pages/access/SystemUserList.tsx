import {
  Button,
  Picker,
  SearchBar,
  Tabs,
  Tag,
  type SwipeActionProps,
} from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
import type { PlatformUserDto } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import usePageState from '../../hooks/usePageState';
import { maskPhone } from '../../lib/format';
import SystemListRow from './SystemListRow';
import { usage } from './quota-display';

import {
  canReceiveAdmin,
  userStatus,
  statusLabels,
  statusColors,
} from './system-user-status';
const filters = { all: '全部', ...statusLabels, full: '已达上限' };

/** 搜索、状态筛选和列表使用相同的角色与状态。配额上限可跨状态筛选。 */
export default function SystemUserList({
  users,
  selfId,
  can,
  onView,
  onQuota,
  onStatus,
  onHandover,
}: {
  users: PlatformUserDto[];
  selfId?: string;
  can: (key: string) => boolean;
  onView: (user: PlatformUserDto) => void;
  onQuota: (user: PlatformUserDto) => void;
  onStatus: (user: PlatformUserDto) => void;
  onHandover: (user: PlatformUserDto) => void;
}) {
  const [keyword, setKeyword] = usePageState('userKeyword', '');
  const [filter, setFilter] = usePageState('systemFilter', 'all');
  const [roleFilter, setRoleFilter] = usePageState('systemRoleFilter', '');
  const search = keyword.trim().toLowerCase();
  const rows = users.map((user) => {
    const admin = user.grants.includes('admin');
    const roles = admin
      ? ['系统管理员']
      : user.roleNames.length
        ? user.roleNames
        : ['普通用户'];
    const status = userStatus(user);
    const full = user.apartments >= 0 && user.owned >= user.apartments;
    const quota = usage(user.owned, user.apartments);
    return { user, roles, status, admin, full, quota };
  });
  const roleNames = [...new Set(rows.flatMap((row) => row.roles))];
  const matching = rows.filter(
    ({ user, roles, status, full, quota }) =>
      (!roleFilter || roles.includes(roleFilter)) &&
      (filter === 'all' || filter === status || (filter === 'full' && full)) &&
      [user.username, user.account, ...roles, filters[status], quota]
        .join(' ')
        .toLowerCase()
        .includes(search),
  );
  const filtered = !!search || !!roleFilter || filter !== 'all';
  const results = matching.map((row) => {
    const { user, admin } = row;
    const editable =
      !!selfId && selfId !== user.id && !admin && user.grants.every(can);
    const actions: SwipeActionProps['rightActions'] = [];
    if (editable && can('userQuota'))
      actions.push({
        key: 'quota',
        text: '配额',
        color: 'primary',
        onClick: () => onQuota(user),
      });
    if (editable && can('status'))
      actions.push({
        key: 'status',
        text: user.disabled ? '恢复' : '停用',
        color: user.disabled
          ? 'var(--status-success-solid)'
          : 'var(--status-error-solid)',
        onClick: () => onStatus(user),
      });
    if (can('admin') && canReceiveAdmin(user, selfId))
      actions.push({
        key: 'handover',
        text: '交接管理员',
        color: 'var(--status-warning-solid)',
        onClick: () => onHandover(user),
      });
    return { ...row, actions };
  });

  /** 取消选择时保留现有角色筛选。 */
  async function pickRole() {
    const result = await Picker.prompt({
      columns: [
        [
          { label: '全部角色', value: '' },
          ...roleNames.map((label) => ({ label, value: label })),
        ],
      ],
      defaultValue: [roleFilter],
    });
    if (result) setRoleFilter(String(result[0]));
  }
  function clearFilters() {
    setKeyword('');
    setFilter('all');
    setRoleFilter('');
  }

  return (
    <section aria-label="系统用户" className="grid min-w-0 grid-cols-1 gap-3">
      <SearchBar
        className="field-search"
        value={keyword}
        onChange={setKeyword}
        placeholder="搜索姓名、手机号、角色或状态"
      />
      <Tabs
        className="content-tabs"
        activeLineMode="fixed"
        aria-label="筛选用户"
        activeKey={filter}
        onChange={setFilter}
      >
        {Object.entries(filters).map(([key, title]) => (
          <Tabs.Tab className="tab-item px-1 md:px-3" key={key} title={title} />
        ))}
      </Tabs>
      <div className="flex items-center justify-between gap-3">
        <span
          className="shrink-0 text-ui-secondary text-muted tabular-nums"
          aria-live="polite"
        >
          共 {results.length.toLocaleString('zh-CN')} 位用户
        </span>
        <Button
          size="small"
          fill="none"
          className="min-w-0"
          color={roleFilter ? 'primary' : 'default'}
          onClick={() => void pickRole()}
        >
          <span className="flex items-center gap-1">
            <span className="truncate">{roleFilter || '全部角色'}</span>
            <DownOutline className="shrink-0" aria-hidden="true" />
          </span>
        </Button>
      </div>
      <AsyncContent
        loading={false}
        empty={!results.length}
        emptyDescription={filtered ? '没有匹配的用户' : '暂无用户'}
        onClear={filtered ? clearFilters : undefined}
      >
        <div className="continuous-list card-frame overflow-hidden bg-surface">
          {results.map(({ user, roles, status, full, quota, actions }) => (
            <SystemListRow
              key={user.id}
              label={'查看用户详情 ' + user.username}
              actions={actions}
              onView={() => onView(user)}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="record-title truncate">
                    {user.username}
                  </strong>
                  <Tag
                    className="status-tag shrink-0"
                    color={statusColors[status]}
                  >
                    {filters[status]}
                  </Tag>
                </div>
                <div className="mt-1 flex gap-1 text-ui-meta text-muted">
                  <span className="max-w-1/2 shrink-0 truncate tabular-nums">
                    {maskPhone(user.account)}
                  </span>
                  <span className="truncate">· {roles.join('、')}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-ui-meta text-muted tabular-nums">
                  <span className={full ? 'text-status-warning' : undefined}>
                    拥有公寓 {quota}
                  </span>
                  <span>加入 {user.joined.toLocaleString('zh-CN')} 套</span>
                </div>
              </div>
            </SystemListRow>
          ))}
        </div>
      </AsyncContent>
      <p className="supporting-text m-0">
        新用户通过手机号自行注册。
        {results.some((row) => row.actions.length > 0) &&
          '向左滑动或拖动用户可查看操作。'}
      </p>
    </section>
  );
}
