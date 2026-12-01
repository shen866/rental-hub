import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import { Popup } from 'antd-mobile';
import {
  apartmentsControllerListOptions,
  getApartmentsControllerListOptionsQueryKey,
  type PaymentsControllerListMethod,
} from '@rental-hub/api-client';
import { useId, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import CardListLoader from '../../components/CardListLoader';
import EntityPicker from '../../components/EntityPicker';
import useCardList from '../../hooks/useCardList';
import { paymentMethodLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import fieldStyles from '../../components/FieldControls.module.css';
import popupStyles from '../../styles/popup.module.css';
import layoutStyles from '../../styles/layout.module.css';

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
      <ActionButton
        icon={<FilterOutline />}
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
            <ActionButton
              icon={<CloseOutline />}
              size="small"
              fill="none"
              onClick={close}
            >
              关闭
            </ActionButton>
            <h2 id={titleId}>流水筛选</h2>
            <ActionButton
              size="small"
              icon={<CheckOutline />}
              color="primary"
              type="submit"
            >
              应用筛选
            </ActionButton>
          </div>
          <div className={popupStyles.filterFields}>
            {canViewApartments && (
              <div className={layoutStyles.dateFilterField}>
                <span className={layoutStyles.formFieldLabel}>公寓</span>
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
                  listFooter={<CardListLoader query={apartments} />}
                />
              </div>
            )}
            <label className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>付款方式</span>
              <select
                className={fieldStyles.mobileSelect}
                value={draft.method ?? ''}
                onChange={(event) => {
                  const method = (event.target.value ||
                    undefined) as FlowFilters['method'];
                  setDraft((current) => ({ ...current, method }));
                }}
              >
                <option value="">全部方式</option>
                {Object.entries(paymentMethodLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>开始日期</span>
              <input
                className={fieldStyles.mobileDateInput}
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
            <label className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>结束日期</span>
              <input
                className={fieldStyles.mobileDateInput}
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
          <div className={popupStyles.filterActions}>
            <ActionButton
              icon={<UndoOutline />}
              fill="none"
              onClick={() => setDraft({})}
            >
              重置
            </ActionButton>
          </div>
        </form>
      </Popup>
    </>
  );
}
