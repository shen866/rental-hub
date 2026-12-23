import { List, SearchBar } from 'antd-mobile';
import type { PlatformUserDto } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import usePageState from '../../hooks/usePageState';
import { maskPhone } from '../../lib/format';
import { limit, usage } from './quota-display';

/** 展示用户当前生效的上限，只有授权范围内的其他普通账号可以调整。 */
export default function UserQuotaList({
  users,
  selfId,
  can,
  onEdit,
}: {
  users: PlatformUserDto[];
  selfId: string;
  can: (key: string) => boolean;
  onEdit: (user: PlatformUserDto) => void;
}) {
  const [keyword, setKeyword] = usePageState('quotaKeyword', '');
  const search = keyword.trim().toLowerCase();
  const results = users.filter(
    (user) =>
      user.username.toLowerCase().includes(search) ||
      user.account.includes(search),
  );
  return (
    <section className="grid min-w-0 gap-3" aria-label="用户配额">
      <h2 className="section-heading">用户配额</h2>
      <SearchBar
        className="field-search"
        placeholder="搜索姓名或手机号"
        value={keyword}
        onChange={setKeyword}
      />
      <AsyncContent
        loading={false}
        empty={!results.length}
        emptyDescription={search ? '没有匹配的用户' : '暂无用户'}
        onClear={search ? () => setKeyword('') : undefined}
      >
        <List className="card-frame">
          {results.map((user) => {
            const editable =
              can('userQuota') &&
              user.id !== selfId &&
              !user.grants.includes('admin') &&
              user.grants.every(can);
            return (
              <List.Item
                key={user.id}
                arrow={editable}
                onClick={editable ? () => onEdit(user) : undefined}
                extra={
                  <span className={editable ? 'text-brand-ink' : 'text-muted'}>
                    {editable ? '调整配额' : '只读'}
                  </span>
                }
                description={
                  <div className="grid gap-1 tabular-nums">
                    <span>
                      拥有公寓 {usage(user.owned, user.apartments)} ·{' '}
                      {user.overrides.apartments === -2
                        ? '跟随默认'
                        : '单独设置'}
                    </span>
                    <span>
                      新建公寓 · 成员 {limit(user.members)} 人 · 房间{' '}
                      {limit(user.rooms)} 间
                    </span>
                  </div>
                }
              >
                <div className="flex flex-wrap items-center gap-x-2">
                  <strong className="record-title break-all">
                    {user.username}
                  </strong>
                  <span className="text-ui-meta text-muted">
                    {maskPhone(user.account)}
                  </span>
                </div>
              </List.Item>
            );
          })}
        </List>
      </AsyncContent>
    </section>
  );
}
