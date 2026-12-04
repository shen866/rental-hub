import { SearchBar, Button, Popup } from 'antd-mobile';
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
import EntityPicker from '../../components/EntityPicker/EntityPicker';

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
      <label className="flex flex-1 flex-col gap-1 min-w-0">
        <span className="text-muted text-ui-meta">计划开始日期</span>
        <input
          className="[:root_&]:w-full [:root_&]:min-w-0 [:root_&]:min-h-(--field-height) [:root_&]:py-1
            [:root_&]:px-(--field-padding) [:root_&]:border [:root_&]:border-solid [:root_&]:border-field-border
            [:root_&]:rounded-field [:root_&]:bg-field-surface [:root_&]:text-ink [:root_&]:text-ui-body
            [:root_&:disabled]:opacity-40 [:root_&:disabled]:cursor-not-allowed
            [:root_&:focus-visible]:[outline:2px_solid_var(--field-focus)]
            [:root_&:focus-visible]:[outline-offset:-2px]"
          type="date"
          value={draft.availableFrom ?? ''}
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
      <label className="flex flex-1 flex-col gap-1 min-w-0">
        <span className="text-muted text-ui-meta">计划结束日期</span>
        <input
          className="[:root_&]:w-full [:root_&]:min-w-0 [:root_&]:min-h-(--field-height) [:root_&]:py-1
            [:root_&]:px-(--field-padding) [:root_&]:border [:root_&]:border-solid [:root_&]:border-field-border
            [:root_&]:rounded-field [:root_&]:bg-field-surface [:root_&]:text-ink [:root_&]:text-ui-body
            [:root_&:disabled]:opacity-40 [:root_&:disabled]:cursor-not-allowed
            [:root_&:focus-visible]:[outline:2px_solid_var(--field-focus)]
            [:root_&:focus-visible]:[outline-offset:-2px]"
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
      className={
        desktop
          ? 'scope-popup-inline-filter-form [flex:1_1_100%] flex flex-wrap gap-3 [align-items:end]'
          : 'flex flex-col max-h-[inherit] [padding:var(--space-12)_var(--space-16)_calc(var(--space-16)_+_env(safe-area-inset-bottom,0px))]'
      }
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
        <div className="flex items-center justify-between gap-2 pb-2 [&_h2]:flex-1 [&_h2]:text-ui-title">
          <Button size="small" fill="none" onClick={close}>
            <CloseOutline aria-hidden="true" />
            关闭
          </Button>
          <h2 id={titleId}>房间筛选</h2>
          {applyButton}
        </div>
      )}
      <div
        className="grid content-start gap-3 min-h-0 overflow-y-auto overscroll-contain p-1 mx-[calc(0px_-_var(--space-4))]
        [.scope-popup-inline-filter-form_&]:flex [.scope-popup-inline-filter-form_&]:flex-row
        [.scope-popup-inline-filter-form_&]:flex-wrap [.scope-popup-inline-filter-form_&]:[align-items:end]
        [.scope-popup-inline-filter-form_&]:gap-y-2 [.scope-popup-inline-filter-form_&]:gap-x-4
        [.scope-popup-inline-filter-form_&]:overflow-visible"
      >
        {canViewApartments && (
          <div className="flex flex-1 flex-col gap-1 min-w-0">
            <span className="text-muted text-ui-meta">公寓</span>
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

        {desktop ? (
          <details className="[&_summary]:cursor-pointer [&_summary]:text-primary [&_summary]:py-2">
            <summary>
              {draft.availableFrom || draft.availableTo
                ? '更多筛选（计划租期）'
                : '更多筛选'}
            </summary>
            <div className="flex flex-row flex-wrap [align-items:end] gap-y-2 gap-x-4 overflow-visible">
              {advancedFields}
            </div>
          </details>
        ) : (
          advancedFields
        )}
      </div>
      <div
        className="flex gap-2 pt-3 [.scope-popup-inline-filter-form_&]:flex
        [.scope-popup-inline-filter-form_&]:items-center [.scope-popup-inline-filter-form_&]:p-0"
      >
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
      <div className="flex items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-y-1 gap-x-2 min-w-0 text-muted text-ui-meta [&_ul]:flex
            [&_ul]:flex-wrap [&_ul]:gap-1 [&_ul]:min-w-0 [&_ul]:m-0 [&_ul]:p-0 [&_ul]:[list-style:none]
            [&_li]:py-1 [&_li]:px-2 [&_li]:rounded-[6px] [&_li]:bg-surface [&_li]:[overflow-wrap:anywhere]"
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
          bodyClassName="bottom-sheet"
          destroyOnClose
        >
          {form}
        </Popup>
      )}
    </>
  );
}
