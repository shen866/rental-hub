import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import { useApartmentsControllerListOptions } from '@rental-hub/api-client';
import { Popup } from 'antd-mobile';
import dayjs from 'dayjs';
import { useId, useState } from 'react';
import EntityPicker from '../../components/EntityPicker';
import { Input } from '../../components/FieldControls';
import fieldStyles from '../../components/FieldControls.module.css';
import popupStyles from '../../styles/popup.module.css';
import layoutStyles from '../../styles/layout.module.css';
import roomOverviewStyles from './room-overview.module.css';

export type RoomOverviewFilters = {
  apartmentId?: string;
  keyword?: string;
  availableFrom?: string;
  availableTo?: string;
};

const APARTMENT_OPTIONS_LIMIT = 1000;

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
            <span>当前可出租房间</span>
          )}
          {total !== undefined && <span>共 {total} 间</span>}
        </div>
        <ActionButton
          icon={<FilterOutline />}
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
        </ActionButton>
      </div>
      <Popup
        visible={visible}
        onClose={close}
        onMaskClick={close}
        bodyClassName={popupStyles.bottomSheetBody}
        destroyOnClose
      >
        <form
          className={popupStyles.filterForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onSubmit={(event) => {
            event.preventDefault();
            onApply({ ...draft, keyword: draft.keyword?.trim() });
            close();
          }}
        >
          <div className={popupStyles.filterHeading}>
            <h2 id={titleId}>房间筛选</h2>
            <ActionButton
              icon={<CloseOutline />}
              size="small"
              fill="none"
              onClick={close}
            >
              关闭
            </ActionButton>
          </div>
          <div
            className={`${layoutStyles.filterPanel} ${popupStyles.filterFields}`}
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
            <label className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>计划开始日期</span>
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
              <span className={layoutStyles.formFieldLabel}>计划结束日期</span>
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
          </div>
          <div className={popupStyles.filterActions}>
            <ActionButton
              icon={<UndoOutline />}
              fill="none"
              onClick={() => setDraft({})}
            >
              重置
            </ActionButton>
            <ActionButton icon={<CheckOutline />} color="primary" type="submit">
              应用筛选
            </ActionButton>
          </div>
        </form>
      </Popup>
    </>
  );
}
