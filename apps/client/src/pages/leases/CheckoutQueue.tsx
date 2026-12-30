import { Segments, Note } from '../../components/ui';
import type { DirectoryFilter } from './LeaseDirectory';

export function CheckoutQueue({
  filter,
  update,
  manage,
}: {
  filter: DirectoryFilter;
  update: (value: DirectoryFilter) => void;
  manage: boolean;
}) {
  return (
    <>
      {manage ? (
        <Segments
          className="tw:mb-0"
          label="退房方式"
          value={filter.direct ? 'direct' : 'planned'}
          items={
            [
              { label: '已预约退房', value: 'planned' },
              { label: '在租直退', value: 'direct' },
            ] as const
          }
          onChange={(value) =>
            update({ ...filter, direct: value === 'direct', range: 'all' })
          }
        />
      ) : (
        <Note>已预约退房 · 当前范围仅可查看，办理退房需要租约管理权限。</Note>
      )}
      {filter.direct && manage ? (
        <small>选择未预约的在租租约。未起租或已预约换房的租约不在此列。</small>
      ) : (
        <Segments
          className="tw:mb-0"
          label="计划退房日期"
          value={filter.range}
          items={
            [
              { value: 'all', label: '全部日期' },
              { value: 'today', label: '今天' },
              { value: 'tomorrow', label: '明天' },
              { value: 'week', label: '近7天' },
            ] as const
          }
          onChange={(range) => update({ ...filter, range })}
        />
      )}
    </>
  );
}
