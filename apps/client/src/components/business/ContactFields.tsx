import { TextInput } from '@rental-hub/ui';

/** 不同联系人沿用各自的姓名长度与手机号约束。 */
export function ContactFields({
  label,
  name,
  phone,
  required = true,
  maxLength = 100,
  pattern = '1[0-9]{10}',
}: {
  label: string;
  name?: string | null;
  phone?: string | null;
  required?: boolean;
  maxLength?: number;
  pattern?: string;
}) {
  return (
    <>
      <TextInput
        name="name"
        label={label}
        placeholder={required ? '请输入' + label : '选填'}
        autoComplete="off"
        required={required}
        pattern={required ? '.*\\S.*' : undefined}
        maxLength={maxLength}
        defaultValue={name ?? ''}
      />
      <TextInput
        name="phone"
        label="手机号"
        type="tel"
        placeholder={required ? '请输入11位手机号' : '选填，11位手机号'}
        required={required}
        pattern={pattern}
        maxLength={11}
        defaultValue={phone ?? ''}
      />
    </>
  );
}
