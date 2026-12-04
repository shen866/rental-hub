import { Selector, Button, Popup } from 'antd-mobile';
import { useState, useId } from 'react';
import {
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import PickerField from '../../components/PickerField/PickerField';
import WorkOrderApartmentPicker from './WorkOrderApartmentPicker';

export type WorkOrderFilters = {
  type?: WorkOrderDto['type'];
  scope?: 'OPEN' | 'CLOSED';
  apartmentId?: string;
};

const typeOptions: {
  value: 'ALL' | WorkOrderDto['type'];
  label: string;
}[] = [{ value: 'ALL', label: '全部类型' }, ...workOrderTypeOptions];
const scopeOptions: {
  value: 'ALL' | NonNullable<WorkOrderFilters['scope']>;
  label: string;
}[] = [
  { value: 'ALL', label: '全部状态' },
  { value: 'OPEN', label: '未完成' },
  { value: 'CLOSED', label: '已完成' },
];

/** 在筛选面板暂存筛选条件，应用后统一更新工单列表。 */
export default function WorkOrderFilterDrawer({
  filters,
  canViewApartments,
  onApply,
}: {
  filters: WorkOrderFilters;
  canViewApartments: boolean;
  onApply: (filters: WorkOrderFilters) => void;
}) {
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const [edits, setDraft] = useState<WorkOrderFilters | null>(null);
  const draft = edits ?? filters;
  const count = [filters.type, filters.scope, filters.apartmentId].filter(
    Boolean,
  ).length;
  const advancedFields = (
    <div className="flex flex-1 flex-col gap-1 min-w-0">
      <span className="text-muted text-ui-meta">公寓</span>
      <WorkOrderApartmentPicker
        value={draft.apartmentId}
        clearable
        onChange={(apartmentId) =>
          setDraft({
            ...draft,
            apartmentId: apartmentId || undefined,
          })
        }
      />
    </div>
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
          ? 'flex-1 min-w-0 flex flex-wrap items-end gap-4 p-4 bg-surface border border-solid border-line rounded-ui-card'
          : 'flex flex-col max-h-[inherit] [padding:var(--space-12)_var(--space-16)_calc(var(--space-16)_+_env(safe-area-inset-bottom,0px))]'
      }
      role={desktop ? 'search' : 'dialog'}
      aria-modal={desktop ? undefined : true}
      aria-label={desktop ? '工单筛选' : undefined}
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
          <h2 id={titleId}>工单筛选</h2>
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
        <div className="flex flex-1 flex-col gap-1 min-w-0">
          <span className="text-muted text-ui-meta">工单类型</span>
          <PickerField
            title="选择工单类型"
            options={typeOptions}
            value={[draft.type ?? 'ALL']}
            onChange={([type]) =>
              setDraft({
                ...draft,
                type: type === 'ALL' ? undefined : type,
              })
            }
          />
        </div>
        <div className="flex flex-1 flex-col gap-1 min-w-0">
          <span className="text-muted text-ui-meta">工单状态</span>
          <Selector
            columns={desktop ? 3 : undefined}
            className="field-selector"
            options={scopeOptions}
            value={[draft.scope ?? 'ALL']}
            onChange={([scope]) =>
              setDraft({
                ...draft,
                scope: scope === 'ALL' ? undefined : scope,
              })
            }
          />
        </div>

        {canViewApartments &&
          (desktop ? (
            <details className="[&_summary]:cursor-pointer [&_summary]:text-primary [&_summary]:py-2">
              <summary>
                {draft.apartmentId ? '更多筛选（已选公寓）' : '更多筛选'}
              </summary>
              <div className="flex flex-row flex-wrap [align-items:end] gap-y-2 gap-x-4 overflow-visible">
                {advancedFields}
              </div>
            </details>
          ) : (
            advancedFields
          ))}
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
