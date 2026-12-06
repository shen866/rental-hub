import { useState, type ReactNode } from 'react';
import { Button } from 'antd-mobile';
import { CheckOutline, FilterOutline, UndoOutline } from 'antd-mobile-icons';
import Form from './Form';
import useDesktopLayout from '../hooks/useDesktopLayout';
import ResponsivePopup from './ResponsivePopup/ResponsivePopup';

/** 在桌面内联显示全部字段。手机关闭弹层时丢弃尚未应用的草稿。 */
export default function FilterPanel<Filters extends object>({
  label,
  filters,
  empty,
  onApply,
  children,
}: {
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

  const form = (
    <div
      role="search"
      aria-label={label}
      className={
        desktop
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
              fill="none"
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

  return desktop ? (
    form
  ) : (
    <>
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
      <ResponsivePopup formLayout label={label} visible={open} onClose={close}>
        {form}
      </ResponsivePopup>
    </>
  );
}
