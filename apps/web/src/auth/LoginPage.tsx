import { useState } from 'react';
import SmsCodeField from './SmsCodeField';
import {
  useAuthControllerSendAccessCode,
  useAuthControllerSmsLogin,
  useAuthControllerRecover,
} from '@rental-hub/api-client';
import { LockOutline } from 'antd-mobile-icons';
import { Button, Input, Toast } from 'antd-mobile';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useAuthControllerLogin,
  useSetupControllerGetStatus,
} from '@rental-hub/api-client';
import type { AuthResponseDto } from '@rental-hub/api-client';
import Form from '../components/Form';
import { getErrorMessage } from '../lib/format';
import { useAuth } from './AuthContext';

/** 登录后默认进入公寓列表，保留显式访问的业务链接。 */
export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from =
    (location.state as { from?: string } | null)?.from ?? '/my-apartments';
  const status = useSetupControllerGetStatus();

  const [mode, setMode] = useState<'password' | 'login' | 'recover'>(
    'password',
  );
  const [form] = Form.useForm();
  const send = useAuthControllerSendAccessCode({ mutation: { gcTime: 0 } });
  const onError = (error: unknown) => Toast.show(getErrorMessage(error));
  function onSuccess({ data }: { data: AuthResponseDto | void }) {
    if (!data) return;
    signIn(data.accessToken, data.user);
    const bind = status.data?.data.smsEnabled && !data.user.smsRegistered;
    void navigate(bind ? '/account/phone' : '/my-apartments', {
      replace: true,
      state: {
        afterLogin: true,
        target: from.startsWith('/a/') ? from : undefined,
      },
    });
  }
  const login = useAuthControllerLogin({
    mutation: { gcTime: 0, onSuccess, onError },
  });
  const sms = useAuthControllerSmsLogin({
    mutation: { gcTime: 0, onSuccess, onError },
  });
  const recover = useAuthControllerRecover({
    mutation: {
      gcTime: 0,
      onError,
      onSuccess: () => {
        form.resetFields();
        setMode('password');
        Toast.show('密码已重置，请重新登录');
      },
    },
  });
  const busy = login.isPending || sms.isPending || recover.isPending;
  async function sendCode() {
    const phone: unknown = form.getFieldValue('account');
    if (typeof phone !== 'string' || !/^1[3-9]\d{9}$/.test(phone))
      throw new Error('请输入正确的手机号');
    await send.mutateAsync({
      data: { phone, purpose: mode === 'login' ? 'login' : 'recover' },
    });
  }
  function submit({
    account,
    password,
    code,
  }: {
    account: string;
    password: string;
    code: string;
  }) {
    if (busy) return;
    if (mode === 'password') login.mutate({ data: { account, password } });
    else if (mode === 'login') sms.mutate({ data: { phone: account, code } });
    else
      recover.mutate({ data: { phone: account, code, newPassword: password } });
  }
  return (
    <main
      className="max-w-120 m-auto min-h-[100vh] min-h-[100dvh] bg-surface pb-[env(safe-area-inset-bottom,0px)] lg:grid
      lg:grid-cols-[1fr_1fr] lg:max-w-250 lg:min-h-120 lg:my-[clamp(var(--space-24),12vh,144px)] lg:mx-auto
      lg:w-[calc(100%_-_80px)] lg:rounded-[24px] lg:overflow-hidden lg:shadow-ui-card"
    >
      <section
        className="[background-image:url(./pages/dashboard/apartment-floor-plan.svg),var(--summary-gradient)] bg-no-repeat [background-position:right_bottom,center] [background-size:auto_78%,cover] [color:var(--summary-ink)]
        [padding:calc(var(--space-32)_+_env(safe-area-inset-top,0px))_var(--space-32)_42px]
        [&_h1]:mt-[clamp(28px,6vh,72px)] [&_h1]:text-ui-metric [&_h1]:leading-ui-display [&_h1]:font-bold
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
        <h2>
          {mode === 'recover'
            ? '找回密码'
            : mode === 'login'
              ? '验证码登录'
              : '密码登录'}
        </h2>
        <Form
          form={form}
          className="my-0 mx-[-12px]"
          onFinish={submit}
          footer={
            <Form.Submit
              block
              color="primary"
              size="middle"

              disabled={busy}
              loading={busy}
            >
              <LockOutline aria-hidden="true" />
              {mode === 'recover' ? '重置密码' : '登录'}
            </Form.Submit>
          }
        >
          <Form.Item
            name="account"
            label="手机号"
            rules={[{ required: true, message: '请输入手机号' }]}
          >
            <Input
              className="field-input"
              autoComplete="username"
              placeholder={
                mode === 'password' ? '手机号或待绑定的旧账号' : '请输入手机号'
              }
            />
          </Form.Item>
          {mode !== 'password' && (
            <SmsCodeField send={sendCode} pending={send.isPending} />
          )}
          {mode !== 'login' && (
            <Form.Item
              name="password"
              label={mode === 'recover' ? '新密码' : '密码'}
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <Input
                className="field-input"
                type="password"
                autoComplete={
                  mode === 'recover' ? 'new-password' : 'current-password'
                }
                placeholder={
                  mode === 'recover' ? '8–72 位，包含字母和数字' : '请输入密码'
                }
              />
            </Form.Item>
          )}
        </Form>
        {status.data?.data.smsEnabled && (
          <div className="flex flex-wrap items-center justify-between gap-y-1 mt-2 pt-2 border-0 border-t border-solid border-line">
            {(['password', 'login', 'recover'] as const)
              .filter((v) => v !== mode)
              .map((v) => (
                <Button
                  size="small"
                  key={v}
                  fill={v === 'recover' ? 'none' : 'outline'}
                  color="primary"
                  disabled={busy}
                  onClick={() => {
                    form.resetFields(['password', 'code']);
                    setMode(v);
                  }}
                >
                  {
                    {
                      password: '密码登录',
                      login: '验证码登录',
                      recover: '忘记密码',
                    }[v]
                  }
                </Button>
              ))}
            <Button
              fill="none"
              size="small"
              color="primary"
              onClick={() => void navigate('/register')}
            >
              手机号注册
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}
