import { useId, useState, type ReactNode } from 'react';
import { Button } from 'antd-mobile';
import { CheckOutline, FilterOutline, UndoOutline } from 'antd-mobile-icons';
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
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<Filters | null>(null);
  const draft = edits ?? filters;
  const count = Object.values(filters).filter(Boolean).length;

  function close() {
    setOpen(false);
    setEdits(null);
  }

  const apply = (
    <Button size="small" color="primary" type="submit" form={formId}>
      <CheckOutline aria-hidden="true" />
      应用筛选
    </Button>
  );
  const form = (
    <form
      id={formId}
      aria-label={label}
      role="search"
      className={
        desktop
          ? 'flex flex-1 min-w-0 flex-wrap items-end gap-4 rounded-ui-card border border-solid border-line bg-surface p-4'
          : 'grid gap-3'
      }
      onSubmit={(event) => {
        event.preventDefault();
        onApply(draft);
        close();
      }}
    >
      <div className="grid gap-3 lg:flex lg:flex-[1_1_450px] lg:flex-wrap lg:items-end lg:[&>*]:min-w-32">
        {children(draft, setEdits)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="small" fill="none" onClick={() => setEdits(empty)}>
          <UndoOutline aria-hidden="true" />
          重置
        </Button>
        {desktop && apply}
      </div>
    </form>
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
      <ResponsivePopup
        formLayout
        action={apply}
        label={label}
        visible={open}
        onClose={close}
      >
        {form}
      </ResponsivePopup>
    </>
  );
}
