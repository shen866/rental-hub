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
import PickerField from '../../components/PickerField';
import WorkOrderApartmentPicker from './WorkOrderApartmentPicker';
import styles from '../../styles/popup.module.css';
import boardStyles from './WorkOrdersPage.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';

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
    <div className={layoutStyles.dateFilterField}>
      <span className={layoutStyles.formFieldLabel}>公寓</span>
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
      className={desktop ? boardStyles.filterBar : styles.filterForm}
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
        <div className={styles.filterHeading}>
          <Button size="small" fill="none" onClick={close}>
            <CloseOutline aria-hidden="true" />
            关闭
          </Button>
          <h2 id={titleId}>工单筛选</h2>
          {applyButton}
        </div>
      )}
      <div className={desktop ? boardStyles.filterFields : styles.filterFields}>
        <div className={layoutStyles.dateFilterField}>
          <span className={layoutStyles.formFieldLabel}>工单类型</span>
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
        <div className={layoutStyles.dateFilterField}>
          <span className={layoutStyles.formFieldLabel}>工单状态</span>
          <Selector
            columns={desktop ? 3 : undefined}
            className={fieldStyles.fieldSelector}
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
            <details className={styles.moreFilters}>
              <summary>
                {draft.apartmentId ? '更多筛选（已选公寓）' : '更多筛选'}
              </summary>
              <div className={styles.advancedFields}>{advancedFields}</div>
            </details>
          ) : (
            advancedFields
          ))}
      </div>
      <div
        className={desktop ? boardStyles.filterActions : styles.filterActions}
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
          bodyClassName={styles.bottomSheetBody}
          destroyOnClose
        >
          {form}
        </Popup>
      )}
    </>
  );
}
