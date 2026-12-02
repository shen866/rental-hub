import { Input, Button, Popup } from 'antd-mobile';
import { useApartmentsControllerListOptions } from '@rental-hub/api-client';
import dayjs from 'dayjs';
import { useState, useId } from 'react';
import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import EntityPicker from '../../components/EntityPicker';
import styles from '../../styles/popup.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import roomOverviewStyles from './RoomOverviewFilterDrawer.module.css';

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
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const titleId = useId();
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

  function close() {
    setOpen(false);
    setDraft(null);
  }
  const applyButton = (
    <Button size="small" color="primary" type="submit">
      <CheckOutline aria-hidden="true" />
      应用筛选
    </Button>
  );
  const form = (
    <form
      className={desktop ? styles.inlineFilterForm : styles.filterForm}
      role={desktop ? 'search' : 'dialog'}
      aria-modal={desktop ? undefined : true}
      aria-label={desktop ? '房间筛选' : undefined}
      aria-labelledby={desktop ? undefined : titleId}
      onSubmit={(event) => {
        event.preventDefault();
        onApply({ ...draft, keyword: draft.keyword?.trim() });
        close();
      }}
    >
      {!desktop && (
        <div className={styles.filterHeading}>
          <Button size="small" fill="none" onClick={close}>
            <CloseOutline aria-hidden="true" />
            关闭
          </Button>
          <h2 id={titleId}>房间筛选</h2>
          {applyButton}
        </div>
      )}
      <div className={styles.filterFields}>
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
            className={fieldStyles.fieldInput}
            placeholder="搜索房号"
            value={draft.keyword ?? ''}
            onChange={(keyword) => setDraft({ ...draft, keyword })}
            clearable
          />
        </label>

        {desktop ? (
          <details className={styles.moreFilters}>
            <summary>
              {draft.availableFrom || draft.availableTo
                ? '更多筛选（计划租期）'
                : '更多筛选'}
            </summary>
            <div className={styles.advancedFields}>{advancedFields}</div>
          </details>
        ) : (
          advancedFields
        )}
      </div>
      <div className={styles.filterActions}>
        <Button size="small" fill="none" onClick={() => setDraft({})}>
          <UndoOutline aria-hidden="true" />
          重置
        </Button>
        {desktop && applyButton}
      </div>
    </form>
  );
  const toggle = !desktop && (
    <Button
      size="small"
      color={summary.length ? 'primary' : 'default'}
      fill="outline"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(true)}
    >
      <FilterOutline aria-hidden="true" />
      筛选
    </Button>
  );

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
        {toggle}
      </div>
      {desktop ? (
        form
      ) : (
        <Popup
          visible={open}
          onClose={close}
          onMaskClick={close}
          bodyClassName={styles.bottomSheetBody}
          destroyOnClose
        >
          {form}
        </Popup>
      )}
    </>
  );
}
