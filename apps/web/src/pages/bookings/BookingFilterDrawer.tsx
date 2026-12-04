import { Input, Selector } from 'antd-mobile';
import type { BookingsControllerListParams } from '@rental-hub/api-client';
import FilterPanel from '../../components/FilterPanel';

export type BookingFilters = Pick<
  BookingsControllerListParams,
  'status' | 'keyword'
>;

/** 手机抽屉和桌面筛选栏共用草稿，应用后更新预订列表。 */
export default function BookingFilterDrawer({
  filters,
  onApply,
}: {
  filters: BookingFilters;
  onApply: (filters: BookingFilters) => void;
}) {
  return (
    <FilterPanel
      label="预订筛选"
      filters={filters}
      empty={{}}
      onApply={onApply}
    >
      {(draft, setDraft) => (
        <>
          <div
            className="flex flex-1 flex-col gap-1 min-w-0"
            role="group"
            aria-label="预订状态"
          >
            <span className="text-muted text-ui-meta">预订状态</span>
            <Selector
              columns={2}
              className="field-selector"
              options={[
                { value: 'ALL', label: '全部状态' },
                { value: 'OPEN', label: '待签约' },
              ]}
              value={[draft.status ?? 'ALL']}
              onChange={([status]) =>
                setDraft({
                  ...draft,
                  status: status === 'OPEN' ? status : undefined,
                })
              }
            />
          </div>
          <label className="flex flex-1 flex-col gap-1 min-w-0">
            <span className="text-muted text-ui-meta">关键词</span>
            <Input
              className="field-input"
              placeholder="搜索联系人、手机号或备注"
              value={draft.keyword ?? ''}
              onChange={(keyword) => setDraft({ ...draft, keyword })}
              clearable
            />
          </label>
        </>
      )}
    </FilterPanel>
  );
}
