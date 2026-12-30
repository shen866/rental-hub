import { TextInput } from '../ui';

/** 不同联系人沿用各自的姓名长度与手机号约束。 */
export function ContactFields({
  label,
  name,
  phone,
  maxLength = 100,
  pattern = '1[0-9]{10}',
}: {
  label: string;
  name?: string;
  phone?: string;
  maxLength?: number;
  pattern?: string;
}) {
  return (
    <>
      <TextInput
        name="name"
        label={label}
        placeholder={'请输入' + label}
        autoComplete="off"
        required
        pattern=".*\S.*"
        maxLength={maxLength}
        defaultValue={name ?? ''}
      />
      <TextInput
        name="phone"
        label="手机号"
        type="tel"
        placeholder="请输入11位手机号"
        required
        pattern={pattern}
        maxLength={11}
        defaultValue={phone ?? ''}
      />
    </>
  );
}
