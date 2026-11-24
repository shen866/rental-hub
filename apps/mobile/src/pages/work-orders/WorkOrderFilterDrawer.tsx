import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import PickerField from '../../components/PickerField';
import { Popup } from 'antd-mobile';
import { useId, useState } from 'react';
import {
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { Selector } from '../../components/FieldControls';
import popupStyles from '../../styles/popup.module.css';
import layoutStyles from '../../styles/layout.module.css';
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
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<WorkOrderFilters>({});
  const titleId = useId();
  const count = [filters.type, filters.scope, filters.apartmentId].filter(
    Boolean,
  ).length;
  const close = () => setVisible(false);

  return (
    <>
      <ActionButton
        icon={<FilterOutline />}
        size="small"
        color={count ? 'primary' : 'default'}
        fill="outline"
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={() => {
          setDraft(filters);
          setVisible(true);
        }}
      >
        {count ? `筛选 (${count})` : '筛选'}
      </ActionButton>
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
            onApply(draft);
            close();
          }}
        >
          <div className={popupStyles.filterHeading}>
            <h2 id={titleId}>工单筛选</h2>
            <ActionButton
              icon={<CloseOutline />}
              size="small"
              fill="none"
              onClick={close}
            >
              关闭
            </ActionButton>
          </div>
          <div className={popupStyles.filterFields}>
            <div className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>工单类型</span>
              <PickerField
                title="选择工单类型"
                options={typeOptions}
                value={[draft.type ?? 'ALL']}
                onChange={([type]) =>
                  setDraft((current) => ({
                    ...current,
                    type: type === 'ALL' ? undefined : type,
                  }))
                }
              />
            </div>
            <div className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>工单状态</span>
              <Selector
                options={scopeOptions}
                value={[draft.scope ?? 'ALL']}
                onChange={([scope]) =>
                  setDraft((current) => ({
                    ...current,
                    scope: scope === 'ALL' ? undefined : scope,
                  }))
                }
              />
            </div>
            {canViewApartments && (
              <div className={layoutStyles.dateFilterField}>
                <span className={layoutStyles.formFieldLabel}>公寓</span>
                <WorkOrderApartmentPicker
                  value={draft.apartmentId}
                  clearable
                  onChange={(apartmentId) =>
                    setDraft((current) => ({
                      ...current,
                      apartmentId: apartmentId || undefined,
                    }))
                  }
                />
              </div>
            )}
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
