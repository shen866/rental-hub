import { TextInput } from '../ui/TextInput';

/**
 * 办理原因。变更或撤销操作需要填写原因。
 * 放入表单后读取 reason 字段，必填且不能只填空白，最多 500 字。
 *
 * @example
 * ```tsx
 * <Reason />
 * ```
 */
export function Reason() {
  return (
    <TextInput
      label="办理原因"
      name="reason"
      required
      pattern=".*\S.*"
      maxLength={500}
    />
  );
}
