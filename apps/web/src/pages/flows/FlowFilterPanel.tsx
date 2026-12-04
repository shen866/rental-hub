import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import { Button, InfiniteScroll, Popup } from 'antd-mobile';
import {
  apartmentsControllerListOptions,
  getApartmentsControllerListOptionsQueryKey,
  type PaymentsControllerListMethod,
} from '@rental-hub/api-client';
import { useId, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import PickerField from '../../components/PickerField/PickerField';
import EntityPicker from '../../components/EntityPicker/EntityPicker';
import useCardList from '../../hooks/useCardList';
import { paymentMethodLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';

export type FlowFilters = {
  apartment?: { label: string; value: string };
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
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<FlowFilters>({});
  const [keyword, setKeyword] = useState('');
  const titleId = useId();
  const apartments = useCardList(
    apartmentsControllerListOptions,
    getApartmentsControllerListOptionsQueryKey,
    { keyword: keyword || undefined, pageSize: 30 },
    { query: { enabled: visible && canViewApartments } },
  );
  const apartmentOptions = (apartments.data?.data.items ?? []).map((item) => ({
    label: item.name,
    value: item.id,
  }));
  const count = [
    filters.apartment,
    filters.method,
    filters.paidFrom,
    filters.paidTo,
  ].filter(Boolean).length;
  const close = () => setVisible(false);

  return (
    <>
      <Button
        size="small"
        color={count ? 'primary' : 'default'}
        fill="outline"
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={() => {
          setDraft(filters);
          setKeyword('');
          setVisible(true);
        }}
      >
        <FilterOutline aria-hidden="true" />
        {count ? `筛选 (${count})` : '筛选'}
      </Button>
      <Popup
        visible={visible}
        onClose={close}
        onMaskClick={close}
        bodyClassName="bottom-sheet"
        destroyOnClose
      >
        <form
          className="flex flex-col max-h-[inherit]
            [padding:var(--space-12)_var(--space-16)_calc(var(--space-16)_+_env(safe-area-inset-bottom,0px))]"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onSubmit={(event) => {
            event.preventDefault();
            onApply(draft);
            close();
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-2 [&_h2]:flex-1 [&_h2]:text-ui-title">
            <Button size="small" fill="none" onClick={close}>
              <CloseOutline aria-hidden="true" />
              关闭
            </Button>
            <h2 id={titleId}>流水筛选</h2>
            <Button size="small" color="primary" type="submit">
              <CheckOutline aria-hidden="true" />
              应用筛选
            </Button>
          </div>
          <div
            className="grid content-start gap-3 min-h-0 overflow-y-auto overscroll-contain p-1
            mx-[calc(0px_-_var(--space-4))] [.scope-popup-inline-filter-form_&]:flex
            [.scope-popup-inline-filter-form_&]:flex-row [.scope-popup-inline-filter-form_&]:flex-wrap
            [.scope-popup-inline-filter-form_&]:[align-items:end] [.scope-popup-inline-filter-form_&]:gap-y-2
            [.scope-popup-inline-filter-form_&]:gap-x-4 [.scope-popup-inline-filter-form_&]:overflow-visible"
          >
            {canViewApartments && (
              <div className="flex flex-1 flex-col gap-1 min-w-0">
                <span className="text-muted text-ui-meta">公寓</span>
                <EntityPicker
                  title="公寓"
                  placeholder="全部公寓"
                  clearable
                  options={apartmentOptions}
                  value={draft.apartment ? [draft.apartment.value] : []}
                  selectedOption={draft.apartment}
                  onChange={([value]) => {
                    const apartment = apartmentOptions.find(
                      (option) => option.value === value,
                    );
                    setDraft((current) => ({ ...current, apartment }));
                  }}
                  onSearch={setKeyword}
                  loading={apartments.isLoading}
                  error={
                    apartments.isFetchNextPageError ? null : apartments.error
                  }
                  onRetry={() => void apartments.refetch()}
                  listFooter={
                    !!apartments.data?.data.items.length && (
                      <InfiniteScroll
                        key={apartments.listKey}
                        hasMore={apartments.hasNextPage}
                        loadMore={apartments.loadMore}
                      />
                    )
                  }
                />
              </div>
            )}
            <div className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">付款方式</span>
              <PickerField
                title="付款方式"
                options={[
                  { value: '', label: '全部方式' },
                  ...Object.entries(paymentMethodLabels).map(
                    ([value, label]) => ({ value, label }),
                  ),
                ]}
                value={[draft.method ?? '']}
                onChange={([value]) =>
                  setDraft((current) => ({
                    ...current,
                    method: (value || undefined) as FlowFilters['method'],
                  }))
                }
              />
            </div>
            <label className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">开始日期</span>
              <input
                className="[:root_&]:w-full [:root_&]:min-w-0 [:root_&]:min-h-(--field-height) [:root_&]:py-1
                  [:root_&]:px-(--field-padding) [:root_&]:border [:root_&]:border-solid
                  [:root_&]:border-field-border [:root_&]:rounded-field [:root_&]:bg-field-surface
                  [:root_&]:text-ink [:root_&]:text-ui-body [:root_&:disabled]:opacity-40
                  [:root_&:disabled]:cursor-not-allowed
                  [:root_&:focus-visible]:[outline:2px_solid_var(--field-focus)]
                  [:root_&:focus-visible]:[outline-offset:-2px]"
                type="date"
                value={draft.paidFrom ?? ''}
                onChange={(event) => {
                  const paidFrom = event.target.value || undefined;
                  setDraft((current) => ({
                    ...current,
                    paidFrom,
                    paidTo:
                      paidFrom && current.paidTo && current.paidTo < paidFrom
                        ? undefined
                        : current.paidTo,
                  }));
                }}
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 min-w-0">
              <span className="text-muted text-ui-meta">结束日期</span>
              <input
                className="[:root_&]:w-full [:root_&]:min-w-0 [:root_&]:min-h-(--field-height) [:root_&]:py-1
                  [:root_&]:px-(--field-padding) [:root_&]:border [:root_&]:border-solid
                  [:root_&]:border-field-border [:root_&]:rounded-field [:root_&]:bg-field-surface
                  [:root_&]:text-ink [:root_&]:text-ui-body [:root_&:disabled]:opacity-40
                  [:root_&:disabled]:cursor-not-allowed
                  [:root_&:focus-visible]:[outline:2px_solid_var(--field-focus)]
                  [:root_&:focus-visible]:[outline-offset:-2px]"
                type="date"
                value={draft.paidTo ?? ''}
                min={draft.paidFrom}
                onChange={(event) => {
                  const paidTo = event.target.value || undefined;
                  setDraft((current) => ({ ...current, paidTo }));
                }}
              />
            </label>
          </div>
          <div
            className="flex gap-2 pt-3 [.scope-popup-inline-filter-form_&]:flex
            [.scope-popup-inline-filter-form_&]:items-center [.scope-popup-inline-filter-form_&]:p-0"
          >
            <Button size="small" fill="none" onClick={() => setDraft({})}>
              <UndoOutline aria-hidden="true" />
              重置
            </Button>
          </div>
        </form>
      </Popup>
    </>
  );
}
