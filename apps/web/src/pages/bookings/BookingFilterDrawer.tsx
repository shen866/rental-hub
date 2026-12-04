import { Button, Input, Popup, Selector } from 'antd-mobile';
import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import { useId, useState } from 'react';
import type { BookingsControllerListParams } from '@rental-hub/api-client';
import useDesktopLayout from '../../hooks/useDesktopLayout';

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
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const [edits, setDraft] = useState<BookingFilters | null>(null);
  const draft = edits ?? filters;
  const count = [filters.status, filters.keyword].filter(Boolean).length;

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
          ? 'flex-1 min-w-0 flex flex-wrap items-end gap-4 p-4 bg-surface border border-solid border-line rounded-ui-card'
          : 'flex flex-col max-h-[inherit] [padding:var(--space-12)_var(--space-16)_calc(var(--space-16)_+_env(safe-area-inset-bottom,0px))]'
      }
      role={desktop ? 'search' : 'dialog'}
      aria-modal={desktop ? undefined : true}
      aria-label={desktop ? '预订筛选' : undefined}
      aria-labelledby={desktop ? undefined : titleId}
      onSubmit={(event) => {
        event.preventDefault();
        onApply(draft);
        close();
      }}
    >
      {!desktop && (
        <div className="flex items-center justify-between gap-2 pb-2 [&_h2]:flex-1 [&_h2]:text-ui-title">
          <Button size="small" fill="none" onClick={close}>
            <CloseOutline aria-hidden="true" />
            关闭
          </Button>
          <h2 id={titleId}>预订筛选</h2>
          {applyButton}
        </div>
      )}
      <div
        className={
          desktop
            ? '[flex:1_1_450px] flex items-end flex-wrap gap-y-3 gap-x-4 [&>:first-child]:[flex:1_1_132px] [&>:nth-child(2)]:[flex:2_1_235px]'
            : 'grid content-start gap-3 min-h-0 overflow-y-auto overscroll-contain p-1 mx-[calc(0px_-_var(--space-4))] [.scope-popup-inline-filter-form_&]:flex [.scope-popup-inline-filter-form_&]:flex-row [.scope-popup-inline-filter-form_&]:flex-wrap [.scope-popup-inline-filter-form_&]:[align-items:end] [.scope-popup-inline-filter-form_&]:gap-y-2 [.scope-popup-inline-filter-form_&]:gap-x-4 [.scope-popup-inline-filter-form_&]:overflow-visible'
        }
      >
        <div
          className="flex flex-1 flex-col gap-1 min-w-0"
          role="group"
          aria-label="预订状态"
        >
          <span className="text-muted text-ui-meta">预订状态</span>
          <Selector
            columns={desktop ? 2 : undefined}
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
      </div>
      <div
        className={
          desktop
            ? 'flex items-center gap-2 min-h-11'
            : 'flex gap-2 pt-3 [.scope-popup-inline-filter-form_&]:flex [.scope-popup-inline-filter-form_&]:items-center [.scope-popup-inline-filter-form_&]:p-0'
        }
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
      color={count ? 'primary' : 'default'}
      fill="outline"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(true)}
    >
      <FilterOutline aria-hidden="true" />
      {count ? `筛选 (${count})` : '筛选'}
    </Button>
  );

  return (
    <>
      {toggle}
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
