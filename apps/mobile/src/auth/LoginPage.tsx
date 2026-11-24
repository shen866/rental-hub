import ActionButton from '../components/ActionButton';
import { LockOutline } from 'antd-mobile-icons';
import { Form, Toast } from 'antd-mobile';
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
          onFinish={(values: { phone: string; password: string }) =>
            login.mutate({ data: values })
          }
          footer={
            <ActionButton
              icon={<LockOutline />}
              block
              color="primary"
              size="large"
              type="submit"
              disabled={login.isPending}
              loading={login.isPending}
            >
              登录
            </ActionButton>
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
      </div>
    </main>
  );
}
