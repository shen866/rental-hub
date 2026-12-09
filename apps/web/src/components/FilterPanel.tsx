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
  triggerSize = 'small',
}: {
  collapseOnDesktop?: boolean;
  triggerSize?: 'small' | 'middle';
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
  const count = Object.values(filters).filter(Boolean).length;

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
          ? 'min-w-0 flex-1 rounded-ui-card border border-solid border-line bg-surface p-4'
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="small"
              type="button"
              fill="outline"
              onClick={() => setEdits(empty)}
            >
              <UndoOutline aria-hidden="true" />
              重置
            </Button>
            <Form.Submit size="small" color="primary">
              <CheckOutline aria-hidden="true" />
              应用筛选
            </Form.Submit>
          </div>
        }
      >
        <div className="form-field-pair">{children(draft, setEdits)}</div>
      </Form>
    </div>
  );

  return inline ? (
    form
  ) : (
    <>
      <Button
        size={triggerSize}
        color={count ? 'primary' : 'default'}
        fill="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <FilterOutline aria-hidden="true" />
        {count ? `筛选 (${count})` : '筛选'}
      </Button>
      <CompactTaskOverlay label={label} visible={open} onClose={close}>
        {form}
      </CompactTaskOverlay>
    </>
  );
}
