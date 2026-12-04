import { Selector } from 'antd-mobile';
import type { PaymentsControllerListMethod } from '@rental-hub/api-client';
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
  const { user } = useAuth();
  const canViewApartments = hasPermission(user, 'apartment:view');

  return (
    <FilterPanel
      label="流水筛选"
      filters={filters}
      empty={{}}
      onApply={onApply}
    >
      {(draft, setDraft) => (
        <>
          {canViewApartments && (
            <div className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">公寓</span>
              <ApartmentPicker
                title="公寓"
                clearable

                value={draft.apartmentId}
                onChange={(apartmentId) =>
                  setDraft({ ...draft, apartmentId: apartmentId || undefined })
                }
              />
            </div>
          )}
          <div className="flex flex-1 flex-col gap-1 min-w-0">
            <span className="text-muted text-ui-meta">付款方式</span>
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
          </div>

          <div className="flex flex-1 flex-col gap-1 min-w-0">
            <span className="text-muted text-ui-meta">开始日期</span>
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
          </div>
          <div className="flex flex-1 flex-col gap-1 min-w-0">
            <span className="text-muted text-ui-meta">结束日期</span>
            <DateField
              placeholder="结束日期"
              clearable
              value={draft.paidTo}
              minDate={draft.paidFrom}
              onChange={(paidTo) =>
                setDraft({ ...draft, paidTo: paidTo || undefined })
              }
            />
          </div>
        </>
      )}
    </FilterPanel>
  );
}
