import { Input } from 'antd-mobile';
import type { BookingsControllerListParams } from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import Form from '../../components/Form';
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
          <Form.Item label="预订状态">
            <Selector
              aria-label="预订状态"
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
          </Form.Item>
          <Form.Item label="关键词">
            <Input
              aria-label="关键词"
              className="field-input"
              placeholder="搜索联系人、手机号或备注"
              value={draft.keyword ?? ''}
              onChange={(keyword) => setDraft({ ...draft, keyword })}
              clearable
            />
          </Form.Item>
        </>
      )}
    </FilterPanel>
  );
}
