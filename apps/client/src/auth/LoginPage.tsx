import type { FormEvent } from 'react';
import { ApiError, useAuthControllerLogin } from '@rental-hub/api-client';
import { AppOutline } from 'antd-mobile-icons';

/** 登录失败保留输入，密码不进入持久缓存。 */
export default function LoginPage({
  onLogin,
}: {
  onLogin: (token: string) => void;
}) {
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
          <input
            name="account"
            required
            pattern="\S+"
            autoComplete="username"
            maxLength={100}
          />
        </label>
        <label>
          密码
          <input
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
        <button className="primary" disabled={login.isPending}>
          {login.isPending ? '登录中…' : '登录'}
        </button>
      </form>
    </main>
  );
}
