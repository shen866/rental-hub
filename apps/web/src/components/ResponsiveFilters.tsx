import { Popup } from 'antd-mobile';
import {
  CheckOutline,
  CloseOutline,
  FilterOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import { useId, useState, type ReactNode } from 'react';
import useDesktopLayout from '../hooks/useDesktopLayout';
import ActionButton from './ActionButton';
import layout from '../styles/layout.module.css';
import styles from '../styles/popup.module.css';

/** 在宽屏展开常用条件，窄屏打开抽屉；两个入口共用页面持有的筛选草稿。 */
export default function ResponsiveFilters({
  title,
  activeCount,
  summary,
  children,
  more,
  moreLabel = '更多筛选',
  onReset,
  onApply,
  onCancel,
}: {
  title: string;
  activeCount: number;
  summary?: ReactNode;
  children: ReactNode;
  more?: ReactNode;
  moreLabel?: string;
  onReset: () => void;
  onApply: () => void;
  onCancel: () => void;
}) {
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const titleId = useId();

  function close() {
    setOpen(false);
    onCancel();
  }
  const applyButton = (
    <ActionButton
      size="small"
      icon={<CheckOutline />}
      color="primary"
      type="submit"
    >
      应用筛选
    </ActionButton>
  );
  const form = (
    <form
      className={desktop ? styles.inlineFilterForm : styles.filterForm}
      role={desktop ? 'search' : 'dialog'}
      aria-modal={desktop ? undefined : true}
      aria-label={desktop ? title : undefined}
      aria-labelledby={desktop ? undefined : titleId}
      onSubmit={(event) => {
        event.preventDefault();
        onApply();
        setOpen(false);
      }}
    >
      {!desktop && (
        <div className={styles.filterHeading}>
          <ActionButton
            icon={<CloseOutline />}
            size="small"
            fill="none"
            onClick={close}
          >
            关闭
          </ActionButton>
          <h2 id={titleId}>{title}</h2>
          {applyButton}
        </div>
      )}
      <div className={styles.filterFields}>
        {children}
        {more &&
          (desktop ? (
            <details className={styles.moreFilters}>
              <summary>{moreLabel}</summary>
              <div className={styles.advancedFields}>{more}</div>
            </details>
          ) : (
            more
          ))}
      </div>
      <div className={styles.filterActions}>
        <ActionButton icon={<UndoOutline />} fill="none" onClick={onReset}>
          重置
        </ActionButton>
        {desktop && applyButton}
      </div>
    </form>
  );
  const toggle = !desktop && (
    <ActionButton
      icon={<FilterOutline />}
      size="small"
      color={activeCount ? 'primary' : 'default'}
      fill="outline"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(true)}
    >
      {activeCount && !summary ? `筛选 (${activeCount})` : '筛选'}
    </ActionButton>
  );

  return (
    <>
      {summary ? (
        <div className={layout.filterRow}>
          {summary}
          {toggle}
        </div>
      ) : (
        toggle
      )}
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
