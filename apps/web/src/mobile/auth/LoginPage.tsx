import { Button, Form, Input, Toast } from 'antd-mobile';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useAuthControllerLogin,
  type AuthResponseDto,
  type LoginDto,
} from '@rental-hub/api-client';
import { errorMessage } from '../lib/format';
import { phoneRule, required } from '../lib/validation';
import { useAuth } from './AuthContext';
import { Eyebrow } from '../components/UI';

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form] = Form.useForm<LoginDto>();
  const login = useAuthControllerLogin({
    mutation: {
      onSuccess(response) {
        const payload = response.data as AuthResponseDto;
        signIn(payload.accessToken, payload.user);
        void navigate(
          (location.state as { from?: string } | null)?.from ?? '/',
          { replace: true },
        );
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Eyebrow>YUXU · 寓序</Eyebrow>
        <h1>欢迎回来</h1>
        <p>登录租赁运营系统，继续处理今天的工作。</p>
        <Form
          form={form}
          layout="vertical"
          onFinish={(draft: LoginDto) => login.mutate({ data: draft })}
        >
          <Form.Item
            name="phone"
            label="手机号"
            rules={[required('请输入手机号'), phoneRule]}
          >
            <Input type="tel" autoComplete="username" maxLength={11} />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[
              required('请输入密码'),
              { min: 6, message: '密码至少 6 位' },
            ]}
          >
            <Input type="password" autoComplete="current-password" />
          </Form.Item>
        </Form>
        <Button
          block
          color="primary"
          size="large"
          loading={login.isPending}
          onClick={() => form.submit()}
        >
          登录
        </Button>
      </section>
    </main>
  );
}
