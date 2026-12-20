import type { ReactNode, ComponentProps } from 'react';
import { Button } from './Controls';
import { DecimalInput } from './Inputs';
import './structure.css';

type Slot = { children: ReactNode };
export function PageHeader({ title, children }: Slot & { title: ReactNode }) {
  return (
    <header>
      <h1>{title}</h1>
      <div className="grow" />
      {children}
    </header>
  );
}
export function TabBar({
  children,
  label = '主导航',
}: Slot & { label?: string }) {
  return <nav aria-label={label}>{children}</nav>;
}
export function TextArea({
  label,
  ...props
}: ComponentProps<'textarea'> & { label: string }) {
  return (
    <label>
      {label}
      <textarea rows={3} {...props} />
    </label>
  );
}
export function RangeField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: readonly string[];
  onChange: (pair: [string, string]) => void;
  disabled?: boolean;
}) {
  const [low = '', high = ''] = value;
  return (
    <fieldset disabled={disabled} className="stack">
      <legend>{label}</legend>
      <div className="intentBounds">
        {['最低', '最高'].map((title, i) => (
          <label key={title}>
            {title}
            <DecimalInput
              min={0}
              aria-label={title + label}
              value={i ? high : low}
              onChange={(e) =>
                onChange(i ? [low, e.target.value] : [e.target.value, high])
              }
            />
          </label>
        ))}
      </div>
      {low && high && Number(low) > Number(high) && (
        <small role="alert">最低值不能超过最高值</small>
      )}
    </fieldset>
  );
}
export function FilterBar({
  children,
  count,
  onOpen,
  onClear,
}: Slot & { count: number; onOpen: () => void; onClear: () => void }) {
  return (
    <div className="line toolbar">
      {children}
      <Button variant="link" onClick={onOpen}>
        筛选{count > 0 && ' · ' + count}
      </Button>
      {count > 0 && (
        <Button variant="link" onClick={onClear}>
          清空
        </Button>
      )}
    </div>
  );
}
export function StickySection({
  heading,
  children,
  offset = 0,
}: Slot & { heading: ReactNode; offset?: number }) {
  return (
    <section className="stickyGroup">
      <div className="between groupBar" style={{ top: offset }}>
        {heading}
      </div>
      {children}
    </section>
  );
}
type GridRow = { id: string; label: ReactNode; cells: ReactNode[] };
export function FrozenGrid({
  label,
  columns,
  rows,
  maxHeight = '55dvh',
}: {
  label: string;
  columns: string[];
  rows: GridRow[];
  maxHeight?: string;
}) {
  return (
    <div className="frozenGrid" style={{ maxHeight }}>
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{label}</th>
            {columns.map((c, i) => (
              <th key={i} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.label}</th>
              {r.cells.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
type Attachment = { id: string; name: string; preview?: string };
export function AttachmentField({
  files,
  onAdd,
  onRemove,
  accept,
  disabled,
}: {
  files: Attachment[];
  onAdd?: (files: File[]) => void;
  onRemove?: (id: string) => void;
  accept?: string;
  disabled?: boolean;
}) {
  return (
    <div className="stack">
      {onAdd && (
        <label>
          添加附件
          <input
            type="file"
            multiple
            disabled={disabled}
            accept={accept}
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              if (selected.length) onAdd(selected);
              e.target.value = '';
            }}
          />
        </label>
      )}
      {files.map((f) => (
        <div className="line" key={f.id}>
          {f.preview && <img width={56} alt={f.name} src={f.preview} />}
          {f.name}
          {onRemove && (
            <Button
              variant="danger"
              disabled={disabled}
              onClick={() => onRemove(f.id)}
            >
              删除
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
export function HistoryList({
  items,
}: {
  items: { id: string; at: string; content: ReactNode }[];
}) {
  return (
    <ol className="stack">
      {items
        .toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .map((r) => (
          <li key={r.id}>
            <time dateTime={r.at}>{r.at}</time>
            {r.content}
          </li>
        ))}
    </ol>
  );
}
