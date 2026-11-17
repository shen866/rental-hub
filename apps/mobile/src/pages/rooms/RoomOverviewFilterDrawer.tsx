import { useApartmentsControllerListOptions } from '@rental-hub/api-client';
import { Button, Popup } from 'antd-mobile';
import dayjs from 'dayjs';
import { useId, useState } from 'react';
import EntityPicker from '../../components/EntityPicker';
import { Input, Selector } from '../../components/FieldControls';
import { roomStatusLabels } from '../../lib/labels';
import fieldStyles from '../../components/FieldControls.module.css';
import layoutStyles from '../../styles/layout.module.css';
import roomOverviewStyles from './room-overview.module.css';

export const roomOverviewStatuses = ['VACANT', 'OCCUPIED'] as const;
type RoomOverviewStatus = (typeof roomOverviewStatuses)[number];

export type RoomOverviewFilters = {
  apartmentId?: string;
  status?: RoomOverviewStatus;
  keyword?: string;
  availableFrom?: string;
  availableTo?: string;
};

const APARTMENT_OPTIONS_LIMIT = 1000;
const statusOptions = [
  { label: '全部', value: 'all' as const },
  ...roomOverviewStatuses.map((value) => ({
    label: roomStatusLabels[value],
    value,
  })),
];

/** 顶部展示已应用的条件，抽屉内编辑后统一刷新房间列表。 */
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
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<RoomOverviewFilters>({});
  const titleId = useId();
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
    filters.status && `房态：${roomStatusLabels[filters.status]}`,
    filters.keyword && `房号：${filters.keyword}`,
    filters.availableFrom &&
      `计划租期：${filters.availableFrom}${filters.availableTo ? ` 至 ${filters.availableTo}` : ''}`,
  ].filter(Boolean);
  const close = () => setVisible(false);

  return (
    <>
      <div className={layoutStyles.filterRow}>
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
            <span>全部房间</span>
          )}
          {total !== undefined && <span>共 {total} 间</span>}
        </div>
        <Button
          className={roomOverviewStyles.roomOverviewFilterButton}
          size="small"
          color={summary.length ? 'primary' : 'default'}
          fill="outline"
          aria-haspopup="dialog"
          aria-expanded={visible}
          onClick={() => {
            setDraft(filters);
            setVisible(true);
          }}
        >
          筛选
        </Button>
      </div>
      <Popup
        position="right"
        visible={visible}
        onClose={close}
        onMaskClick={close}
        bodyClassName={`${roomOverviewStyles.roomOverviewFilterDrawer}`}
        destroyOnClose
      >
        <form
          className={roomOverviewStyles.roomOverviewFilterForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onSubmit={(event) => {
            event.preventDefault();
            onApply({ ...draft, keyword: draft.keyword?.trim() });
            close();
          }}
        >
          <div className={layoutStyles.filterRow}>
            <h2 id={titleId}>房间筛选</h2>
            <Button size="small" fill="none" onClick={close}>
              关闭
            </Button>
          </div>
          <div
            className={`${layoutStyles.filterPanel} ${roomOverviewStyles.roomOverviewFilterFields}`}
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
                    setDraft((current) => ({ ...current, apartmentId }))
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
                onChange={(keyword) =>
                  setDraft((current) => ({ ...current, keyword }))
                }
                clearable
              />
            </label>
            <div className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>房态</span>
              <Selector
                aria-label="房态"
                options={statusOptions}
                value={[draft.status ?? 'all']}
                onChange={([value]) => {
                  setDraft((current) => ({
                    ...current,
                    status: value === 'all' ? undefined : value,
                    availableFrom:
                      value === 'VACANT' ? current.availableFrom : undefined,
                    availableTo:
                      value === 'VACANT' ? current.availableTo : undefined,
                  }));
                }}
              />
            </div>
            {draft.status === 'VACANT' && (
              <>
                <label className={layoutStyles.dateFilterField}>
                  <span className={layoutStyles.formFieldLabel}>
                    计划开始日期
                  </span>
                  <input
                    className={fieldStyles.mobileDateInput}
                    type="date"
                    value={draft.availableFrom ?? ''}
                    max={dayjs().add(7, 'day').format('YYYY-MM-DD')}
                    onChange={(event) => {
                      const availableFrom = event.currentTarget.value;
                      setDraft((current) => ({
                        ...current,
                        availableFrom,
                        availableTo:
                          availableFrom &&
                          current.availableTo &&
                          current.availableTo > availableFrom
                            ? current.availableTo
                            : undefined,
                      }));
                    }}
                  />
                </label>
                <label className={layoutStyles.dateFilterField}>
                  <span className={layoutStyles.formFieldLabel}>
                    计划结束日期
                  </span>
                  <input
                    className={fieldStyles.mobileDateInput}
                    type="date"
                    value={draft.availableTo ?? ''}
                    disabled={!draft.availableFrom}
                    min={
                      draft.availableFrom
                        ? dayjs(draft.availableFrom)
                            .add(1, 'day')
                            .format('YYYY-MM-DD')
                        : undefined
                    }
                    onChange={(event) => {
                      const availableTo = event.currentTarget.value;
                      setDraft((current) => ({ ...current, availableTo }));
                    }}
                  />
                </label>
              </>
            )}
          </div>
          <div className={roomOverviewStyles.roomOverviewFilterActions}>
            <Button fill="outline" onClick={() => setDraft({})}>
              重置
            </Button>
            <Button color="primary" type="submit">
              应用筛选
            </Button>
          </div>
        </form>
      </Popup>
    </>
  );
}
