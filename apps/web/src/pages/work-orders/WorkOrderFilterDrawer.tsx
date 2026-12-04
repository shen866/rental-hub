import { Selector } from 'antd-mobile';
import {
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import FilterPanel from '../../components/FilterPanel';
import ApartmentPicker from '../apartments/ApartmentPicker';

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
  return (
    <FilterPanel
      label="工单筛选"
      filters={filters}
      empty={{}}
      onApply={onApply}
    >
      {(draft, setDraft) => (
        <>
          <div className="flex flex-1 flex-col gap-1 min-w-0">
            <span className="text-muted text-ui-meta">工单类型</span>
            <Selector
              className="field-selector"
              aria-label="工单类型"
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
              columns={3}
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

          {canViewApartments && (
            <div className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">公寓</span>
              <ApartmentPicker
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
          )}
        </>
      )}
    </FilterPanel>
  );
}
