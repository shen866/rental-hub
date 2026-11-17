import { Button, Form, Toast } from 'antd-mobile';
import { Input } from '../components/FieldControls';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthControllerLogin } from '@rental-hub/api-client';
import type { AuthResponseDto } from '@rental-hub/api-client';
import { useAuth } from './AuthContext';
import { getErrorMessage } from '../lib/format';
import loginStyles from './LoginPage.module.css';

/** 移动端登录页。 */
export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const login = useAuthControllerLogin({
    mutation: {
      onSuccess: ({ data }) => {
        const payload = data as AuthResponseDto;
        signIn(payload.accessToken, payload.user);
        void navigate(from, { replace: true });
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  return (
    <main className={loginStyles.loginPage}>
      <section className={loginStyles.loginBrand}>
        <div className={loginStyles.brandMark}>R</div>
        <h1>rental-hub</h1>
        <p>把公寓经营装进口袋</p>
      </section>
      <Form
        className={loginStyles.loginForm}
        onFinish={(values: { phone: string; password: string }) =>
          login.mutate({ data: values })
        }
        footer={
          <Button
            block
            color="primary"
            size="large"
            type="submit"
            loading={login.isPending}
          >
            登录
          </Button>
        }
      >
        <Form.Item
          name="phone"
          label="手机号"
          rules={[{ required: true, message: '请输入手机号' }]}
        >
          <Input
            inputMode="tel"
            autoComplete="username"
            placeholder="请输入手机号"
          />
        </Form.Item>
        <Form.Item
          name="password"
          label="密码"
          rules={[{ required: true, message: '请输入密码' }]}
        >
          <Input
            type="password"
            autoComplete="current-password"
            placeholder="请输入密码"
          />
        </Form.Item>
      </Form>
    </main>
  );
}
