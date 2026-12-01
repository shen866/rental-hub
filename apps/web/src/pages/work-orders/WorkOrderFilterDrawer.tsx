import ResponsiveFilters from '../../components/ResponsiveFilters';
import PickerField from '../../components/PickerField';
import { useState } from 'react';
import {
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { Selector } from '../../components/FieldControls';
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
  return (
    <ResponsiveFilters
      title="工单筛选"
      activeCount={count}

      more={canViewApartments && advancedFields}
      moreLabel={draft.apartmentId ? '更多筛选（已选公寓）' : '更多筛选'}
      onReset={() => setDraft({})}
      onCancel={() => setDraft(null)}
      onApply={() => {
        onApply(draft);
        setDraft(null);
      }}
    >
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
    </ResponsiveFilters>
  );
}
