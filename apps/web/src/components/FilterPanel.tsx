import { useState, type ReactNode } from 'react';
import { Button } from 'antd-mobile';
import { CheckOutline, FilterOutline, UndoOutline } from 'antd-mobile-icons';
import Form from './Form';
import useDesktopLayout from '../hooks/useDesktopLayout';
import CompactTaskOverlay from './CompactTaskOverlay';

/**
 * 在桌面内联、在手机弹层中展示筛选字段。children 接收当前草稿和更新回调。
 * 确认应用时才调用 onApply。重置将草稿恢复到 empty，关闭手机弹层时清除未应用的草稿。
 */
export default function FilterPanel<Filters extends object>({
  label,
  filters,
  empty,
  onApply,
  children,
  collapseOnDesktop = false,
  activeCount,
}: {
  collapseOnDesktop?: boolean;
  activeCount?: number;
  label: string;
  filters: Filters;
  empty: Filters;
  onApply: (filters: Filters) => void;
  children: (draft: Filters, setDraft: (draft: Filters) => void) => ReactNode;
}) {
  const desktop = useDesktopLayout();
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<Filters | null>(null);
  const draft = edits ?? filters;
  const count = activeCount ?? Object.values(filters).filter(Boolean).length;

  function close() {
    setOpen(false);
    setEdits(null);
  }

  const inline = desktop && !collapseOnDesktop;
  const form = (
    <div
      role="search"
      aria-label={label}
      className={
        inline
          ? 'min-w-0 flex-1 rounded-ui-card border border-solid border-line bg-surface px-1 pt-1'
          : undefined
      }
    >
      <Form
        inlineFooter
        aria-label={label}
        onFinish={() => {
          onApply(draft);
          close();
        }}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2 max-lg:[&>button]:flex-1">
            <Button
              className="touch-action-button"
              size="middle"
              type="button"
              fill="outline"
              onClick={() => setEdits(empty)}
            >
              <UndoOutline aria-hidden="true" />
              重置
            </Button>
            <Form.Submit size="middle" color="primary">
              <CheckOutline aria-hidden="true" />
              应用筛选
            </Form.Submit>
          </div>
        }
      >
        <div
          className={
            inline
              ? 'grid grid-cols-2 items-start [&>*]:min-w-0'
              : 'form-field-pair'
          }
        >
          {children(draft, setEdits)}
        </div>
      </Form>
    </div>
  );

  return inline ? (
    form
  ) : (
    <>
      <Button
        className="filter-trigger touch-action-button"
        size="small"
        aria-label={count ? `筛选，已应用 ${count} 项` : '筛选'}
        color={count ? 'primary' : 'default'}
        fill="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <FilterOutline aria-hidden="true" />
        <span className="filter-label">筛选</span>
        {count > 0 && (
          <span className="filter-count" aria-hidden="true">
            {count}
          </span>
        )}
      </Button>
      <CompactTaskOverlay label={label} visible={open} onClose={close}>
        {form}
      </CompactTaskOverlay>
    </>
  );
}
