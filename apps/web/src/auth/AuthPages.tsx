import { Button, Form, Input, Toast } from 'antd-mobile';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getSetupControllerGetStatusQueryKey,
  useAuthControllerLogin,
  useSetupControllerGetStatus,
  useSetupControllerInitialize,
  type AuthResponseDto,
} from '@rental-hub/api-client';
import { errorMessage } from '../lib/format';
import { useAuth, PageLoading } from './AuthContext';
import { Eyebrow } from '../components/UI';

export function SetupGate({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { data, isLoading, isError } = useSetupControllerGetStatus();
  if (isLoading) return <PageLoading />;
  if (isError || !data) return children;
  if (!data.data.initialized && location.pathname !== '/setup')
    return <Navigate to="/setup" replace />;
  if (data.data.initialized && location.pathname === '/setup')
    return <Navigate to="/login" replace />;
  return children;
}

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [draft, setDraft] = useState({ phone: '', password: '' });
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
        <Form layout="vertical">
          <Form.Item label="手机号">
            <Input
              type="tel"
              autoComplete="username"
              value={draft.phone}
              onChange={(phone) => setDraft({ ...draft, phone })}
            />
          </Form.Item>
          <Form.Item label="密码">
            <Input
              type="password"
              autoComplete="current-password"
              value={draft.password}
              onChange={(password) => setDraft({ ...draft, password })}
            />
          </Form.Item>
        </Form>
        <Button
          block
          color="primary"
          size="large"
          loading={login.isPending}
          disabled={!draft.phone || !draft.password}
          onClick={() => login.mutate({ data: draft })}
        >
          登录
        </Button>
      </section>
    </main>
  );
}

export function SetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data } = useSetupControllerGetStatus();
  const [draft, setDraft] = useState({
    organizationName: '',
    username: '',
    phone: '',
    password: '',
    confirmPassword: '',
    setupToken: '',
  });
  const initialize = useSetupControllerInitialize({
    mutation: {
      async onSuccess() {
        Toast.show('初始化完成，请登录');
        await queryClient.invalidateQueries({
          queryKey: getSetupControllerGetStatusQueryKey(),
        });
        void navigate('/login', { replace: true });
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const update = (key: keyof typeof draft) => (value: string) =>
    setDraft({ ...draft, [key]: value });
  const submit = () => {
    if (draft.password !== draft.confirmPassword) {
      Toast.show('两次输入的密码不一致');
      return;
    }
    initialize.mutate({
      data: { ...draft, setupToken: draft.setupToken || undefined },
    });
  };
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Eyebrow>YUXU · INITIALIZE</Eyebrow>
        <h1>初始化寓序</h1>
        <p>创建组织与首位管理员，初始化仅可执行一次。</p>
        <Form layout="vertical">
          <Form.Item label="组织名称" required>
            <Input onChange={update('organizationName')} />
          </Form.Item>
          <Form.Item label="管理员姓名" required>
            <Input onChange={update('username')} />
          </Form.Item>
          <Form.Item label="手机号" required>
            <Input type="tel" onChange={update('phone')} />
          </Form.Item>
          <Form.Item label="登录密码" required>
            <Input type="password" onChange={update('password')} />
          </Form.Item>
          <Form.Item label="确认密码" required>
            <Input type="password" onChange={update('confirmPassword')} />
          </Form.Item>
          {data?.data.setupTokenRequired && (
            <Form.Item label="初始化令牌" required>
              <Input onChange={update('setupToken')} />
            </Form.Item>
          )}
        </Form>
        <Button
          block
          color="primary"
          loading={initialize.isPending}
          onClick={() => submit()}
        >
          完成初始化
        </Button>
      </section>
    </main>
  );
}
