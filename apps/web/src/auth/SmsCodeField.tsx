import Form from '../components/Form';
import SmsCodeInput, { type SmsSendProps } from './SmsCodeInput';

/** 保持验证码输入与表单字段绑定，统一六位数字校验。 */
export default function SmsCodeField({
  name = 'code',
  label = '短信验证码',
  ...sendProps
}: SmsSendProps & { name?: string; label?: string }) {
  return (
    <Form.Item
      name={name}
      label={label}
      rules={[
        { required: true, pattern: /^\d{6}$/, message: '请输入六位验证码' },
      ]}
    >
      <SmsCodeInput {...sendProps} />
    </Form.Item>
  );
}
