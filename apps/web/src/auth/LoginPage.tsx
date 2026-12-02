import { LockOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Toast } from 'antd-mobile';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthControllerLogin } from '@rental-hub/api-client';
import type { AuthResponseDto } from '@rental-hub/api-client';
import { getErrorMessage } from '../lib/format';
import { useAuth } from './AuthContext';
import fieldStyles from '../styles/fields.module.css';
import loginStyles from './LoginPage.module.css';

/** 登录后返回原业务页面。 */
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
        <div className={loginStyles.wordmark}>
          <span className={loginStyles.brandMark}>R</span>Rental Hub
        </div>
        <h1>公寓运营工作台</h1>
        <div className={loginStyles.skyline} aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </section>
      <div className={loginStyles.panel}>
        <h2>账号登录</h2>
        <Form
          className={loginStyles.loginForm}
          onFinish={(values: { account: string; password: string }) =>
            login.mutate({ data: values })
          }
          footer={
            <Button
              block
              color="primary"
              size="middle"
              type="submit"
              disabled={login.isPending}
              loading={login.isPending}
            >
              <LockOutline aria-hidden="true" />
              登录
            </Button>
          }
        >
          <Form.Item
            name="account"
            label="账号"
            rules={[{ required: true, message: '请输入账号' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              autoComplete="username"
              placeholder="请输入账号"
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[{ required: true, message: '请输入密码' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="password"
              autoComplete="current-password"
              placeholder="请输入密码"
            />
          </Form.Item>
        </Form>
      </div>
    </main>
  );
}
