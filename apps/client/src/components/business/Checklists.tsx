import type { ReactNode } from 'react';
import { Card } from '../ui/Layout';

type Checks = {
  items: { id: string; label: string; disabled?: boolean }[];
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
};
function Checklist({
  title,
  items,
  selected,
  onChange,
  disabled,
}: Checks & { title: string }) {
  return (
    <fieldset className="stack" disabled={disabled}>
      <legend>{title}</legend>
      {items.map((i) => (
        <label key={i.id} className="check">
          <input
            type="checkbox"
            checked={selected.includes(i.id)}
            disabled={i.disabled}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? [...selected, i.id]
                  : selected.filter((id) => id !== i.id),
              )
            }
          />
          {i.label}
        </label>
      ))}
    </fieldset>
  );
}
export function PermissionEditor({
  scope,
  ...props
}: Checks & { scope: string }) {
  return <Checklist {...props} title={scope + ' · 授权项'} />;
}
export function HandoverChecklist({
  readingError,
  outstanding,
  children,
  ...props
}: Checks & {
  readingError?: string;
  outstanding?: string;
  children?: ReactNode;
}) {
  return (
    <Card stack>
      {children}
      {readingError && <p role="alert">读数异常 · {readingError}</p>}
      <Checklist {...props} title="交接验收" />
      {outstanding && <p role="status">未清事项 · {outstanding}</p>}
    </Card>
  );
}
