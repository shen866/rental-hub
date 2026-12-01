import ResponsiveFilters from '../../components/ResponsiveFilters';
import { useApartmentsControllerListOptions } from '@rental-hub/api-client';
import dayjs from 'dayjs';
import { useState } from 'react';
import EntityPicker from '../../components/EntityPicker';
import { Input } from '../../components/FieldControls';
import fieldStyles from '../../components/FieldControls.module.css';
import layoutStyles from '../../styles/layout.module.css';
import roomOverviewStyles from './room-overview.module.css';

export type RoomOverviewFilters = {
  apartmentId?: string;
  keyword?: string;
  availableFrom?: string;
  availableTo?: string;
};

const APARTMENT_OPTIONS_LIMIT = 1000;

/** 在列表上方展示已应用的条件，提交后统一刷新房间列表。 */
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
  const [edits, setDraft] = useState<RoomOverviewFilters | null>(null);
  const draft = edits ?? filters;
  const apartments = useApartmentsControllerListOptions(
    { pageSize: APARTMENT_OPTIONS_LIMIT },
    { query: { enabled: canViewApartments } },
  );
  const options = (apartments.data?.data.items ?? []).map((apartment) => ({
    label: apartment.name,
    value: apartment.id,
  }));
  const apartment = options.find(({ value }) => value === filters.apartmentId);
  const summary = [
    filters.apartmentId && `公寓：${apartment?.label ?? '指定公寓'}`,
    filters.keyword && `房号：${filters.keyword}`,
    filters.availableFrom &&
      `计划租期：${filters.availableFrom}${filters.availableTo ? ` 至 ${filters.availableTo}` : ''}`,
  ].filter(Boolean);
  const advancedFields = (
    <>
      <label className={layoutStyles.dateFilterField}>
        <span className={layoutStyles.formFieldLabel}>计划开始日期</span>
        <input
          className={fieldStyles.mobileDateInput}
          type="date"
          value={draft.availableFrom ?? ''}
          max={dayjs().add(7, 'day').format('YYYY-MM-DD')}
          onChange={(event) => {
            const availableFrom = event.currentTarget.value;
            setDraft({
              ...draft,
              availableFrom,
              availableTo:
                availableFrom &&
                draft.availableTo &&
                draft.availableTo > availableFrom
                  ? draft.availableTo
                  : undefined,
            });
          }}
        />
      </label>
      <label className={layoutStyles.dateFilterField}>
        <span className={layoutStyles.formFieldLabel}>计划结束日期</span>
        <input
          className={fieldStyles.mobileDateInput}
          type="date"
          value={draft.availableTo ?? ''}
          disabled={!draft.availableFrom}
          min={
            draft.availableFrom
              ? dayjs(draft.availableFrom).add(1, 'day').format('YYYY-MM-DD')
              : undefined
          }
          onChange={(event) => {
            const availableTo = event.currentTarget.value;
            setDraft({ ...draft, availableTo });
          }}
        />
      </label>
    </>
  );
  return (
    <ResponsiveFilters
      title="房间筛选"
      activeCount={summary.length}
      summary={
        <div
          className={roomOverviewStyles.roomOverviewFilterSummary}
          aria-live="polite"
        >
          {summary.length ? (
            <ul aria-label="当前筛选条件">
              {summary.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          ) : (
            <span>当前可出租房间</span>
          )}
          {total !== undefined && <span>共 {total} 间</span>}
        </div>
      }
      more={advancedFields}
      moreLabel={
        draft.availableFrom || draft.availableTo
          ? '更多筛选（计划租期）'
          : '更多筛选'
      }
      onReset={() => setDraft({})}
      onCancel={() => setDraft(null)}
      onApply={() => {
        onApply({ ...draft, keyword: draft.keyword?.trim() });
        setDraft(null);
      }}
    >
      {canViewApartments && (
        <div className={layoutStyles.dateFilterField}>
          <span className={layoutStyles.formFieldLabel}>公寓</span>
          <EntityPicker
            title="公寓"
            placeholder="全部公寓"
            clearable
            options={options}
            value={draft.apartmentId ? [draft.apartmentId] : []}
            onChange={([apartmentId]) =>
              setDraft({
                ...draft,
                apartmentId,
              })
            }
            loading={apartments.isLoading}
            error={apartments.error}
            onRetry={() => void apartments.refetch()}
          />
        </div>
      )}
      <label className={layoutStyles.dateFilterField}>
        <span className={layoutStyles.formFieldLabel}>房号</span>
        <Input
          placeholder="搜索房号"
          value={draft.keyword ?? ''}
          onChange={(keyword) => setDraft({ ...draft, keyword })}
          clearable
        />
      </label>
    </ResponsiveFilters>
  );
}
