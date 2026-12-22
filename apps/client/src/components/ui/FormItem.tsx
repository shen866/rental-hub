import { useId, type ReactNode } from 'react';
import { labelClasses } from './fieldStyles';
/** 组合控件可通过渲染函数把帮助和错误说明关联到实际可聚焦元素。 */
export function FormItem({
  id,
  as: Container = 'div',
  htmlFor,
  label,
  children,
  help,
  error,
  className = labelClasses + ' tw:min-w-0',
}: {
  id?: string;
  as?: 'div' | 'label';
  htmlFor?: string;
  label?: ReactNode;
  children:
    | ReactNode
    | ((props: {
        'aria-describedby'?: string;
        'aria-invalid'?: boolean;
      }) => ReactNode);
  help?: ReactNode;
  error?: ReactNode;
  className?: string;
}) {
  const generated = useId();
  const base = id ?? generated;
  const describedBy =
    [help && base + '-help', error && base + '-error']
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <Container
      id={id}
      className={className}
      htmlFor={Container === 'label' ? htmlFor : undefined}
    >
      {htmlFor && Container === 'div' ? (
        <label htmlFor={htmlFor}>{label}</label>
      ) : (
        label
      )}
      {typeof children === 'function'
        ? children({
            'aria-describedby': describedBy,
            'aria-invalid': error ? true : undefined,
          })
        : children}
      {help && <small id={base + '-help'}>{help}</small>}
      {error && (
        <small role="alert" id={base + '-error'}>
          {error}
        </small>
      )}
    </Container>
  );
}
