import { Button } from '../components/ui/Controls';
import { TextInput } from '../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import AccountAccess, { type AccessMode } from './AccountAccess';
import { ApiError, useAuthControllerLogin } from '@rental-hub/api-client';
import { AppOutline } from 'antd-mobile-icons';

/** 登录失败保留输入，密码不进入持久缓存。 */
export default function LoginPage({
  onLogin,
}: {
  onLogin: (token: string) => void;
}) {
  const [mode, setMode] = useState<AccessMode>();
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
    <main className="login">
      <form onSubmit={submit} className="card stack">
        <div className="brand">
          <AppOutline /> RentalHub
        </div>
        <h1>登录公寓工作台</h1>
        <label>
          手机号或账号
          <TextInput
            name="account"
            required
            pattern="\S+"
            autoComplete="username"
            maxLength={100}
          />
        </label>
        <label>
          密码
          <TextInput
            type="password"
            name="password"
            required
            minLength={6}
            autoComplete="current-password"
          />
        </label>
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
        <div className="line">
          <Button
            variant="link"
            type="button"
            onClick={() => setMode('register')}
          >
            注册账号
          </Button>
          <Button variant="link" type="button" onClick={() => setMode('login')}>
            短信登录
          </Button>
          <Button
            variant="link"
            type="button"
            onClick={() => setMode('recover')}
          >
            找回密码
          </Button>
        </div>
        {notice && <small role="status">{notice}</small>}
      </form>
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
