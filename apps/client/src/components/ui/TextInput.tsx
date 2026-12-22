import { checkboxClasses } from './fieldStyles';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { FormItem } from './FormItem';
import { useValidation } from './formControl';

type TextInputProps = { label?: ReactNode; error?: string } & (
  | (ComponentProps<'input'> & { multiline?: false; decimal?: boolean })
  | (ComponentProps<'textarea'> & { multiline: true; decimal?: never })
);

/**
 * 输入框。录入单行文本、搜索关键词或填写带标签的字段。
 * label 可选，提供时点击标题可聚焦输入框。省略时请用 aria-label 或外部标签命名。error 显示调用方校验信息并关联到输入框。
 * decimal 使用数字键盘和 number 输入，默认步长 0.01，可传 step 调整。multiline 使用 textarea，默认 3 行。
 * 无标签时保留原生输入布局。未传 error 时，required/pattern 的原生校验提示由组件接管展示；调用方错误优先。
 * 校验提示与调用方的辅助说明同时关联到输入框。
 *
 * @example
 * ```tsx
 * <>
 *   <TextInput label="房间号" name="roomNo" value={roomNo}
 *     onChange={e => setRoomNo(e.target.value)}
 *     error={roomNo === '301' ? '该房号已存在' : undefined} />
 *   <TextInput type="search" aria-label="搜索房间" placeholder="搜索房间" />
 *   <TextInput decimal label="月租金" name="rent" min={0} />
 *   <TextInput multiline label="备注" name="note" rows={2} />
 * </>
 * ```
 */
export function TextInput({ label, error, ...props }: TextInputProps) {
  const errorId = useId();
  const validation = useValidation();
  const messageText = error ?? validation.error;
  const describedBy = props['aria-describedby'];
  const accessibility = {
    'aria-invalid': messageText ? true : props['aria-invalid'],
    'aria-describedby': messageText
      ? [describedBy, errorId].filter(Boolean).join(' ')
      : describedBy,
  };
  let input;
  if (props.multiline === true) {
    const { multiline: _multiline, onInvalid, onInput, ...attrs } = props;
    input = (
      <textarea
        rows={3}
        {...attrs}
        {...accessibility}
        onInvalid={(event) => {
          onInvalid?.(event);
          validation.handlers.onInvalid(event);
        }}
        onInput={(event) => {
          onInput?.(event);
          validation.handlers.onInput();
        }}
        className={[
          'tw:min-w-0 tw:w-full tw:resize-y tw:rounded-control tw:border tw:border-divider tw:text-text tw:bg-surface tw:p-2.5 tw:[font:inherit] tw:aria-invalid:border-error-fg',
          attrs.className,
        ]
          .filter(Boolean)
          .join(' ')}
      />
    );
  } else {
    const {
      multiline: _multiline,
      decimal,
      onInvalid,
      onInput,
      ...attrs
    } = props;
    input = (
      <input
        {...(decimal
          ? { type: 'number', step: '0.01', inputMode: 'decimal' as const }
          : {})}
        {...attrs}
        {...accessibility}
        onInvalid={(event) => {
          onInvalid?.(event);
          validation.handlers.onInvalid(event);
        }}
        onInput={(event) => {
          onInput?.(event);
          validation.handlers.onInput();
        }}
        className={[
          'tw:min-w-0 tw:[:where(&:not([type=checkbox]))]:w-full tw:[:where(&)]:text-control-size tw:[:where(&)]:font-normal tw:[:where(&)]:rounded-control tw:[:where(&)]:bg-surface tw:[:where(&)]:border tw:[:where(&)]:border-solid tw:[:where(&)]:border-divider tw:[:where(&:not([type=checkbox]))]:px-md tw:[:where(&:not([type=checkbox]))]:py-2.5 tw:[:where(&:not([type=checkbox]))]:min-h-hit tw:focus-visible:outline-accent tw:aria-invalid:border-error-fg',
          props.type === 'search' && 'tw:appearance-none',
          props.className,
        ]
          .filter(Boolean)
          .join(' ')}
      />
    );
  }
  const message = messageText && (
    <small role="alert" id={errorId}>
      {messageText}
    </small>
  );
  if (label == null || label === '')
    return (
      <>
        {input}
        {message}
      </>
    );
  if (props.multiline !== true && props.type === 'checkbox')
    return (
      <label className={checkboxClasses}>
        {input}
        {label}
        {message}
      </label>
    );
  return (
    <FormItem as="label" label={label}>
      {input}
      {message}
    </FormItem>
  );
}
