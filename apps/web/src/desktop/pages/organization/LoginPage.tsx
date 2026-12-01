import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { App, Button, Card, Form, Input } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthControllerLogin } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import type { CurrentUser } from '../../auth/AuthContext';
import { getErrorMessage } from '../../lib/http';

interface LoginForm {
  account: string;
  password: string;
}

interface AuthPayload {
  accessToken: string;
  user: CurrentUser;
}

/** 登录成功后恢复原页面，登录失败时保留表单。 */
export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { message } = App.useApp();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const login = useAuthControllerLogin({
    mutation: {
      onSuccess: (resp) => {
        const payload = resp.data as unknown as AuthPayload;
        signIn(payload.accessToken, payload.user);
        void navigate(from, { replace: true });
      },
      onError: (err) => {
        // message.error 返回 PromiseLike，若作为 onError 返回值会被 react-query 等待，导致登录按钮在错误提示关闭前一直处于 loading。
        message.error(getErrorMessage(err));
      },
    },
  });

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f0f2f5',
      }}
    >
      <Card style={{ width: 400 }} title="rental-hub 公寓租赁管理">
        <Form<LoginForm>
          layout="vertical"
          onFinish={(values) => login.mutate({ data: values })}
        >
          <Form.Item
            name="account"
            label="账号"
            rules={[{ required: true, message: '请输入账号' }]}
          >
            <Input
              autoComplete="username"
              prefix={<UserOutlined />}
              placeholder="请输入账号"
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[{ required: true, message: '请输入密码' }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="请输入密码"
            />
          </Form.Item>
          <Button
            type="primary"
            htmlType="submit"
            block
            loading={login.isPending}
          >
            登录
          </Button>
        </Form>
      </Card>
    </div>
  );
}
