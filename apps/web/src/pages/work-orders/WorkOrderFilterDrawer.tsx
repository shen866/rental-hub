import {
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import Selector from '../../components/Selector';

export type WorkOrderFilters = {
  type?: WorkOrderDto['type'];
};

const typeOptions: {
  value: 'ALL' | WorkOrderDto['type'];
  label: string;
}[] = [{ value: 'ALL', label: '全部类型' }, ...workOrderTypeOptions];
/** 按类型筛选当前公寓的工单。 */
export default function WorkOrderFilterDrawer({
  filters,
  onApply,
}: {
  filters: WorkOrderFilters;
  onApply: (filters: WorkOrderFilters) => void;
}) {
  return (
    <Selector
      aria-label="工单类型"
      className="field-selector w-full max-w-lg [--selector-padding-inline:4px] text-ui-secondary"
      columns={typeOptions.length}
      options={typeOptions}
      value={[filters.type ?? 'ALL']}
      onChange={([type]) =>
        onApply({ type: type === 'ALL' ? undefined : type })
      }
    />
  );
}
