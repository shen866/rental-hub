import { Button, Popup } from 'antd-mobile';
import { FilterOutline } from 'antd-mobile-icons';
import { useId, useState } from 'react';
import {
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { Selector } from '../../components/FieldControls';
import layoutStyles from '../../styles/layout.module.css';
import WorkOrderApartmentPicker from './WorkOrderApartmentPicker';
import styles from './WorkOrderFilterDrawer.module.css';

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

/** 在右侧抽屉暂存筛选条件，应用后统一更新工单列表。 */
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
      <Button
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
        <FilterOutline /> {count ? `筛选 (${count})` : '筛选'}
      </Button>
      <Popup
        position="right"
        visible={visible}
        onClose={close}
        onMaskClick={close}
        bodyClassName={styles.workOrderFilterPanel}
        destroyOnClose
      >
        <form
          className={styles.workOrderFilterForm}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onSubmit={(event) => {
            event.preventDefault();
            onApply(draft);
            close();
          }}
        >
          <div className={styles.workOrderFilterHeading}>
            <h2 id={titleId}>工单筛选</h2>
            <Button size="small" fill="none" onClick={close}>
              关闭
            </Button>
          </div>
          <div className={styles.workOrderFilterFields}>
            <div className={layoutStyles.dateFilterField}>
              <span className={layoutStyles.formFieldLabel}>工单类型</span>
              <Selector
                columns={2}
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
          <div className={styles.workOrderFilterActions}>
            <Button fill="outline" onClick={() => setDraft({})}>
              重置
            </Button>
            <Button color="primary" type="submit">
              应用筛选
            </Button>
          </div>
        </form>
      </Popup>
    </>
  );
}
