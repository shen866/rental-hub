import { clsx } from 'clsx';
import { ApiError, useAuthControllerLogin } from '@rental-hub/api-client';
import { AppOutline } from 'antd-mobile-icons';
import { useState, type FormEvent } from 'react';
import {
  lineClasses,
  stackLayoutClasses,
  surfaceClasses,
} from '../components/ui/styles';
import { Button, FormStack, TextInput } from '../components/ui';
import AccountAccess, { type AccessMode } from './AccountAccess';

const loginFormClasses = clsx(
  surfaceClasses,
  stackLayoutClasses,
  'tw:w-[min(100%,var(--login-width))] tw:gap-xl tw:p-[clamp(--spacing(4.5),5vw,--spacing(8))]',
);

/** 登录失败保留输入，密码不进入持久缓存。 */
export default function LoginPage({
  register,
  onLogin,
}: {
  register?: boolean;
  onLogin: (token: string) => void;
}) {
  const [mode, setMode] = useState<AccessMode>(
    register ? 'register' : undefined,
  );
  const [notice, setNotice] = useState('');
  const login = useAuthControllerLogin<Error>({
    mutation: {
      gcTime: 0,
      onSuccess: ({ data }) => {
        if (data) onLogin(data.accessToken);
      },
    },
  });
  /** 限制同一时刻仅提交一次登录请求。 */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (login.isPending) return;
    const fields = new FormData(event.currentTarget);
    login.mutate({
      data: {
        account: (fields.get('account') as string).trim(),
        password: fields.get('password') as string,
      },
    });
  }
  return (
    <main
      data-page-scroll
      className="tw:h-dvh tw:overscroll-contain tw:grid tw:min-h-dvh tw:place-items-center tw:p-card-pad"
    >
      <FormStack onSubmit={submit} className={loginFormClasses}>
        <div className="tw:flex tw:gap-2.25 tw:items-center tw:text-heading tw:tracking-metric tw:font-bold">
          <AppOutline className="tw:bg-brand tw:text-inverse tw:rounded-control tw:p-1.75 tw:text-hero" />{' '}
          RentalHub
        </div>
        <h1>登录公寓工作台</h1>
        <TextInput
          label="手机号或账号"
          name="account"
          required
          pattern="\S+"
          autoComplete="username"
          maxLength={100}
        />
        <TextInput
          label="密码"
          type="password"
          name="password"
          required
          minLength={6}
          autoComplete="current-password"
        />
        {login.isError && (
          <span role="alert">
            {login.error instanceof ApiError
              ? login.error.message
              : '登录失败，请检查网络后重试'}
          </span>
        )}
        <Button type="submit" disabled={login.isPending}>
          {login.isPending ? '登录中…' : '登录'}
        </Button>
        <div className={lineClasses}>
          <Button
            appearance="link"
            type="button"
            onClick={() => setMode('login')}
          >
            短信登录
          </Button>
          <Button
            appearance="link"
            type="button"
            onClick={() => setMode('recover')}
          >
            找回密码
          </Button>
        </div>
        <div className="tw:divider-t tw:pt-sm tw:text-center">
          <small>还没有账号？</small>
          <Button
            appearance="link"
            type="button"
            onClick={() => setMode('register')}
          >
            注册账号
          </Button>
        </div>
        {notice && <small role="status">{notice}</small>}
      </FormStack>
      {mode && (
        <AccountAccess
          mode={mode}
          onClose={() => setMode(undefined)}
          onDone={(token) => {
            if (token) onLogin(token);
            else {
              setMode(undefined);
              setNotice('操作成功，请使用密码登录');
              login.reset();
            }
          }}
        />
      )}
    </main>
  );
}
