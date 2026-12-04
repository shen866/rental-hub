import { LockOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Toast } from 'antd-mobile';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthControllerLogin } from '@rental-hub/api-client';
import type { AuthResponseDto } from '@rental-hub/api-client';
import { getErrorMessage } from '../lib/format';
import { useAuth } from './AuthContext';

/** 登录后返回原业务页面。 */
export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from =
    (location.state as { from?: string } | null)?.from ?? '/dashboard';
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
    <main
      className="max-w-120 m-auto min-h-[100vh] min-h-[100dvh] bg-surface pb-[env(safe-area-inset-bottom,0px)] lg:grid
      lg:grid-cols-[1fr_1fr] lg:max-w-250 lg:min-h-120 lg:my-[clamp(var(--space-24),12vh,144px)] lg:mx-auto
      lg:w-[calc(100%_-_80px)] lg:rounded-[24px] lg:overflow-hidden lg:shadow-ui-card"
    >
      <section
        className="[background:var(--summary-gradient)] [color:var(--summary-ink)]
        [padding:calc(var(--space-32)_+_env(safe-area-inset-top,0px))_var(--space-32)_42px]
        [&_h1]:mt-[clamp(40px,10vh,92px)] [&_h1]:text-ui-metric [&_h1]:leading-ui-display [&_h1]:font-bold
        lg:p-11"
      >
        <div className="flex items-center gap-2 text-ui-title font-bold">
          <span
            className="grid place-items-center w-8 h-8 rounded-[9px] [background:rgb(255_255_255_/_16%)]
            [border:1px_solid_var(--summary-divider)] text-inherit text-ui-title"
          >
            R
          </span>
          Rental Hub
        </div>
        <h1>公寓运营工作台</h1>
      </section>
      <div className="py-7.5 px-6 [&_h2]:mb-4 [&_h2]:text-ui-title lg:self-center lg:p-11">
        <h2>账号登录</h2>
        <Form
          layout="vertical"
          className="my-0 mx-[-12px]"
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
              className="field-input"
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
              className="field-input"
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
