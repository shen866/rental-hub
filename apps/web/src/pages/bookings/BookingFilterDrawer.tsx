import { Button, Input, Popup, Selector } from 'antd-mobile';
import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import { useId, useState } from 'react';
import type { BookingsControllerListParams } from '@rental-hub/api-client';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import barStyles from '../../styles/filter-bar.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import styles from '../../styles/popup.module.css';

export type BookingFilters = Pick<
  BookingsControllerListParams,
  'status' | 'keyword'
>;

/** 手机抽屉和桌面筛选栏共用草稿，应用后更新预订列表。 */
export default function BookingFilterDrawer({
  filters,
  onApply,
}: {
  filters: BookingFilters;
  onApply: (filters: BookingFilters) => void;
}) {
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const [edits, setDraft] = useState<BookingFilters | null>(null);
  const draft = edits ?? filters;
  const count = [filters.status, filters.keyword].filter(Boolean).length;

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
      className={desktop ? barStyles.filterBar : styles.filterForm}
      role={desktop ? 'search' : 'dialog'}
      aria-modal={desktop ? undefined : true}
      aria-label={desktop ? '预订筛选' : undefined}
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
          <h2 id={titleId}>预订筛选</h2>
          {applyButton}
        </div>
      )}
      <div className={desktop ? barStyles.filterFields : styles.filterFields}>
        <div
          className={layoutStyles.dateFilterField}
          role="group"
          aria-label="预订状态"
        >
          <span className={layoutStyles.formFieldLabel}>预订状态</span>
          <Selector
            columns={desktop ? 2 : undefined}
            className={fieldStyles.fieldSelector}
            options={[
              { value: 'ALL', label: '全部状态' },
              { value: 'OPEN', label: '待签约' },
            ]}
            value={[draft.status ?? 'ALL']}
            onChange={([status]) =>
              setDraft({
                ...draft,
                status: status === 'OPEN' ? status : undefined,
              })
            }
          />
        </div>
        <label className={layoutStyles.dateFilterField}>
          <span className={layoutStyles.formFieldLabel}>关键词</span>
          <Input
            className={fieldStyles.fieldInput}
            placeholder="搜索联系人、手机号或备注"
            value={draft.keyword ?? ''}
            onChange={(keyword) => setDraft({ ...draft, keyword })}
            clearable
          />
        </label>
      </div>
      <div className={desktop ? barStyles.filterActions : styles.filterActions}>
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
