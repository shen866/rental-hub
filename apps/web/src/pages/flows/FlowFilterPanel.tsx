import type { PaymentsControllerListMethod } from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import Form from '../../components/Form';
import { useAuth } from '../../auth/AuthContext';
import DateField from '../../components/DateField';
import FilterPanel from '../../components/FilterPanel';
import ApartmentPicker from '../apartments/ApartmentPicker';
import { paymentMethodLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';

export type FlowFilters = {
  apartmentId?: string;
  method?: PaymentsControllerListMethod;
  paidFrom?: string;
  paidTo?: string;
};

/** 在筛选面板编辑筛选条件，应用后才刷新流水。 */
export default function FlowFilterPanel({
  filters,
  onApply,
}: {
  filters: FlowFilters;
  onApply: (filters: FlowFilters) => void;
}) {
  const { user, apartment } = useAuth();
  const canViewApartments = !apartment && hasPermission(user, 'apartment:view');

  return (
    <FilterPanel
      label="流水筛选"
      collapseOnDesktop={!!apartment}
      filters={filters}
      empty={{}}
      onApply={onApply}
    >
      {(draft, setDraft) => (
        <>
          {canViewApartments && (
            <Form.Item label="公寓">
              <ApartmentPicker
                title="公寓"
                clearable

                value={draft.apartmentId}
                onChange={(apartmentId) =>
                  setDraft({ ...draft, apartmentId: apartmentId || undefined })
                }
              />
            </Form.Item>
          )}
          <Form.Item label="付款方式">
            <Selector
              className="field-selector"
              options={[
                { value: '', label: '全部方式' },
                ...Object.entries(paymentMethodLabels).map(
                  ([value, label]) => ({ value, label }),
                ),
              ]}
              value={[draft.method ?? '']}
              onChange={([value]) =>
                setDraft({
                  ...draft,
                  method: (value || undefined) as FlowFilters['method'],
                })
              }
            />
          </Form.Item>

          <Form.Item label="开始日期">
            <DateField
              placeholder="开始日期"
              clearable
              value={draft.paidFrom}
              onChange={(paidFrom) =>
                setDraft({
                  ...draft,
                  paidFrom: paidFrom || undefined,
                  paidTo:
                    paidFrom && draft.paidTo && draft.paidTo < paidFrom
                      ? undefined
                      : draft.paidTo,
                })
              }
            />
          </Form.Item>
          <Form.Item label="结束日期">
            <DateField
              placeholder="结束日期"
              clearable
              value={draft.paidTo}
              minDate={draft.paidFrom}
              onChange={(paidTo) =>
                setDraft({ ...draft, paidTo: paidTo || undefined })
              }
            />
          </Form.Item>
        </>
      )}
    </FilterPanel>
  );
}
