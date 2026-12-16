import LeaseTermOptions from '../leases/LeaseTermOptions';
import { leaseEndDate, leaseTermMonths } from '../leases/lease-term';
import { SearchBar } from 'antd-mobile';
import Form from '../../components/Form';
import DateField from '../../components/DateField';
import FilterPanel from '../../components/FilterPanel';

export type RoomOverviewFilters = {
  keyword?: string;
  availableFrom?: string;
  availableTo?: string;
};

/** 应用房号与计划租期，计划结束日晚于开始日。 */
export default function RoomOverviewFilterDrawer({
  filters,
  onApply,
  total,
}: {
  filters: RoomOverviewFilters;
  onApply: (value: RoomOverviewFilters) => void;
  total?: number;
}) {
  const summary = [
    filters.keyword && `房号：${filters.keyword}`,
    filters.availableFrom &&
      `计划租期：${filters.availableFrom}${filters.availableTo ? ` 至 ${filters.availableTo}` : ''}`,
  ].filter(Boolean);
  return (
    <div className="flex items-center justify-between gap-2 lg:block">
      <div
        className="flex min-w-0 flex-wrap items-center gap-2 [overflow-wrap:anywhere] text-muted text-ui-meta lg:hidden"
        aria-live="polite"
      >
        {summary.length > 0 && (
          <ul
            className="flex flex-wrap gap-2 m-0 p-0 list-none"
            aria-label="当前筛选条件"
          >
            {summary.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        )}
        {total !== undefined && <span>共 {total} 间</span>}
      </div>
      <FilterPanel
        label="房间筛选"
        filters={filters}
        empty={{}}
        onApply={(draft) =>
          onApply({ ...draft, keyword: draft.keyword?.trim() })
        }
      >
        {(draft, setDraft) => (
          <>
            <Form.Item label="房号">
              <SearchBar
                aria-label="房号"
                className="field-search"
                placeholder="搜索房号"
                value={draft.keyword ?? ''}
                onChange={(keyword) => setDraft({ ...draft, keyword })}
                clearable
              />
            </Form.Item>

            <Form.Item label="计划开始日期">
              <DateField
                placeholder="计划开始日期"
                clearable
                value={draft.availableFrom}
                onChange={(availableFrom) =>
                  setDraft({
                    ...draft,
                    availableFrom: availableFrom || undefined,
                    availableTo:
                      leaseEndDate(
                        availableFrom,
                        leaseTermMonths(draft.availableFrom, draft.availableTo),
                      ) || undefined,
                  })
                }
              />
            </Form.Item>
            {draft.availableFrom && (
              <Form.Item label="计划租期（月）">
                <LeaseTermOptions
                  startDate={draft.availableFrom}
                  value={leaseTermMonths(
                    draft.availableFrom,
                    draft.availableTo,
                  )}
                  onChange={(months) =>
                    setDraft({
                      ...draft,
                      availableTo:
                        leaseEndDate(draft.availableFrom, months) || undefined,
                    })
                  }
                />
              </Form.Item>
            )}
          </>
        )}
      </FilterPanel>
    </div>
  );
}
