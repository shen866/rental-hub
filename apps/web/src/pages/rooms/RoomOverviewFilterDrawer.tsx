import { SearchBar } from 'antd-mobile';
import { useApartmentsControllerGetById } from '@rental-hub/api-client';
import dayjs from 'dayjs';
import DateField from '../../components/DateField';
import ApartmentPicker from '../apartments/ApartmentPicker';
import FilterPanel from '../../components/FilterPanel';

export type RoomOverviewFilters = {
  apartmentId?: string;
  keyword?: string;
  availableFrom?: string;
  availableTo?: string;
};

/** 应用公寓、房号与计划租期，计划结束日晚于开始日。 */
export default function RoomOverviewFilterDrawer({
  filters,
  onApply,
  canViewApartments,
  total,
}: {
  filters: RoomOverviewFilters;
  onApply: (value: RoomOverviewFilters) => void;
  canViewApartments: boolean;
  total?: number;
}) {
  const apartment = useApartmentsControllerGetById(filters.apartmentId ?? '', {
    query: { enabled: canViewApartments && !!filters.apartmentId },
  }).data?.data;
  const summary = [
    filters.apartmentId &&
      `公寓：${(apartment || undefined)?.name ?? '指定公寓'}`,
    filters.keyword && `房号：${filters.keyword}`,
    filters.availableFrom &&
      `计划租期：${filters.availableFrom}${filters.availableTo ? ` 至 ${filters.availableTo}` : ''}`,
  ].filter(Boolean);
  return (
    <>
      <div
        className="flex flex-wrap items-center gap-2 text-muted text-ui-meta lg:hidden"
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
            {canViewApartments && (
              <div className="flex flex-1 flex-col gap-1 min-w-0">
                <span className="text-muted text-ui-meta">公寓</span>
                <ApartmentPicker
                  title="公寓"
                  clearable

                  value={draft.apartmentId}
                  onChange={(apartmentId) =>
                    setDraft({
                      ...draft,
                      apartmentId: apartmentId || undefined,
                    })
                  }
                />
              </div>
            )}
            <label className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">房号</span>
              <SearchBar
                className="field-search"
                placeholder="搜索房号"
                value={draft.keyword ?? ''}
                onChange={(keyword) => setDraft({ ...draft, keyword })}
                clearable
              />
            </label>

            <div className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">计划开始日期</span>
              <DateField
                placeholder="计划开始日期"
                clearable
                value={draft.availableFrom}
                onChange={(availableFrom) =>
                  setDraft({
                    ...draft,
                    availableFrom: availableFrom || undefined,
                    availableTo:
                      availableFrom &&
                      draft.availableTo &&
                      draft.availableTo > availableFrom
                        ? draft.availableTo
                        : undefined,
                  })
                }
              />
            </div>
            <div className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">计划结束日期</span>
              <DateField
                placeholder="计划结束日期"
                clearable
                value={draft.availableTo}
                disabled={!draft.availableFrom}
                minDate={
                  draft.availableFrom
                    ? dayjs(draft.availableFrom)
                        .add(1, 'day')
                        .format('YYYY-MM-DD')
                    : undefined
                }
                onChange={(availableTo) =>
                  setDraft({ ...draft, availableTo: availableTo || undefined })
                }
              />
            </div>
          </>
        )}
      </FilterPanel>
    </>
  );
}
