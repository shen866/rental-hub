import {
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import Form from '../../components/Form';
import FilterPanel from '../../components/FilterPanel';
import ApartmentPicker from '../apartments/ApartmentPicker';

export type WorkOrderFilters = {
  type?: WorkOrderDto['type'];
  apartmentId?: string;
};

const typeOptions: {
  value: 'ALL' | WorkOrderDto['type'];
  label: string;
}[] = [{ value: 'ALL', label: '全部类型' }, ...workOrderTypeOptions];
/** 单公寓直接切换工单类型，跨公寓组合筛选提交后生效。 */
export default function WorkOrderFilterDrawer({
  filters,
  canViewApartments,
  onApply,
}: {
  filters: WorkOrderFilters;
  canViewApartments: boolean;
  onApply: (filters: WorkOrderFilters) => void;
}) {
  if (!canViewApartments)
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
  return (
    <FilterPanel
      label="工单筛选"
      filters={filters}
      empty={{}}
      onApply={onApply}
    >
      {(draft, setDraft) => (
        <>
          <Form.Item label="工单类型">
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
          </Form.Item>

          <Form.Item label="公寓">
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
          </Form.Item>
        </>
      )}
    </FilterPanel>
  );
}
