import { Input, Toast } from 'antd-mobile';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  type SmsRegistrationDto,
  useAuthControllerRegister,
  useAuthControllerSendRegistrationCode,
  useSetupControllerGetStatus,
} from '@rental-hub/api-client';
import DetailPageLayout from '../components/DetailPageLayout/DetailPageLayout';
import Form from '../components/Form';
import { getErrorMessage } from '../lib/format';
import SmsCodeField from './SmsCodeField';

const phonePattern = /^1[3-9]\d{9}$/;

/** 用手机号创建独立账号，注册后通过既有登录流程进入运营面板。 */
export default function RegisterPage() {
  const navigate = useNavigate();
  const [form] = Form.useForm<SmsRegistrationDto>();
  const status = useSetupControllerGetStatus();
  const send = useAuthControllerSendRegistrationCode({
    mutation: { gcTime: 0 },
  });
  const register = useAuthControllerRegister({
    mutation: {
      gcTime: 0,
      onSuccess: () => {
        Toast.show('注册成功，请使用手机号登录');
        void navigate('/login', { replace: true });
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });

  async function sendCode() {
    const phone: unknown = form.getFieldValue('phone');
    if (typeof phone !== 'string' || !phonePattern.test(phone))
      throw new Error('请输入正确的手机号');
    return send.mutateAsync({ data: { phone } });
  }

  function submit({
    confirmation,
    ...data
  }: SmsRegistrationDto & { confirmation: string }) {
    if (data.password !== confirmation) return Toast.show('两次密码不一致');
    if (!register.isPending) register.mutate({ data });
  }

  if (!status.data?.data.smsEnabled) return <Navigate to="/login" replace />;
  return (
    <DetailPageLayout title="手机号注册" back="/login">
      <div className="w-full mx-auto max-w-140 card-frame bg-surface p-4">
        <strong className="block text-brand-ink text-ui-title mb-2">
          Rental Hub
        </strong>
        <p className="supporting-text mb-3">
          手机号将作为登录账号，用于接收改密验证码。已注册的号码请直接登录。
        </p>
        <Form
          form={form}
          className="card-full-width"
          inlineFooter
          onFinish={submit}
          footer={
            <Form.Submit
              block
              color="primary"
              loading={register.isPending}
              disabled={register.isPending}
            >
              注册账号
            </Form.Submit>
          }
        >
          <Form.Item
            name="phone"
            label="手机号"
            rules={[
              {
                required: true,
                pattern: phonePattern,
                message: '请输入正确的手机号',
              },
            ]}
          >
            <Input
              className="field-input"
              type="tel"
              autoComplete="tel"
              maxLength={11}
              placeholder="请输入手机号"
            />
          </Form.Item>
          <SmsCodeField send={sendCode} pending={send.isPending} />
          <Form.Item
            name="username"
            label="姓名"
            rules={[
              { required: true, whitespace: true, message: '请输入姓名' },
            ]}
          >
            <Input
              className="field-input"
              autoComplete="name"
              maxLength={100}
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="登录密码"
            description="8–72 位，包含字母和数字"
            rules={[
              {
                required: true,
                min: 8,
                max: 72,
                pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/,
                message: '请输入 8–72 位密码，包含字母和数字',
              },
            ]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="new-password"
              placeholder="请输入登录密码"
            />
          </Form.Item>
          <Form.Item
            name="confirmation"
            label="确认密码"
            rules={[{ required: true }]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="new-password"
            />
          </Form.Item>
        </Form>
      </div>
    </DetailPageLayout>
  );
}
