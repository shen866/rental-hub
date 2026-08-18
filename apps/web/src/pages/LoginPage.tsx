import { LockOutlined, MobileOutlined, UserOutlined } from '@ant-design/icons';
import { App, Button, Card, Form, Input, Tabs } from 'antd';
import { useNavigate } from 'react-router-dom';
import {
  useAuthControllerLogin,
  useAuthControllerRegister,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import type { CurrentUser } from '../auth/AuthContext';
import { isSystemUser } from '../auth/systemPermissions';
import { getErrorMessage } from '../lib/http';

interface LoginForm {
  phone: string;
  password: string;
}

interface RegisterForm extends LoginForm {
  username: string;
}

interface AuthPayload {
  accessToken: string;
  user: CurrentUser;
}

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { message } = App.useApp();

  const onAuthed = (payload: AuthPayload) => {
    signIn(payload.accessToken, payload.user);
    void navigate(
      isSystemUser(payload.user.systemRole) ? '/admin' : '/select-org',
      {
        replace: true,
      },
    );
  };

  const login = useAuthControllerLogin({
    mutation: {
      onSuccess: (resp) => onAuthed(resp.data as unknown as AuthPayload),
      onError: (err) => message.error(getErrorMessage(err)),
    },
  });

  const register = useAuthControllerRegister({
    mutation: {
      onSuccess: (resp) => onAuthed(resp.data as unknown as AuthPayload),
      onError: (err) => message.error(getErrorMessage(err)),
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
        <Tabs
          centered
          items={[
            {
              key: 'login',
              label: '登录',
              children: (
                <Form<LoginForm>
                  layout="vertical"
                  onFinish={(values) => login.mutate({ data: values })}
                >
                  <Form.Item
                    name="phone"
                    label="手机号"
                    rules={[{ required: true, message: '请输入手机号' }]}
                  >
                    <Input prefix={<MobileOutlined />} placeholder="手机号" />
                  </Form.Item>
                  <Form.Item
                    name="password"
                    label="密码"
                    rules={[{ required: true, message: '请输入密码' }]}
                  >
                    <Input.Password
                      prefix={<LockOutlined />}
                      placeholder="密码"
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
              ),
            },
            {
              key: 'register',
              label: '注册',
              children: (
                <Form<RegisterForm>
                  layout="vertical"
                  onFinish={(values) => register.mutate({ data: values })}
                >
                  <Form.Item
                    name="username"
                    label="用户名"
                    rules={[{ required: true, message: '请输入用户名' }]}
                  >
                    <Input prefix={<UserOutlined />} placeholder="用户名" />
                  </Form.Item>
                  <Form.Item
                    name="phone"
                    label="手机号"
                    rules={[{ required: true, message: '请输入手机号' }]}
                  >
                    <Input prefix={<MobileOutlined />} placeholder="手机号" />
                  </Form.Item>
                  <Form.Item
                    name="password"
                    label="密码"
                    rules={[
                      { required: true, message: '请输入密码' },
                      { min: 6, message: '至少 6 位' },
                    ]}
                  >
                    <Input.Password
                      prefix={<LockOutlined />}
                      placeholder="密码"
                    />
                  </Form.Item>
                  <Button
                    type="primary"
                    htmlType="submit"
                    block
                    loading={register.isPending}
                  >
                    注册并登录
                  </Button>
                </Form>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
