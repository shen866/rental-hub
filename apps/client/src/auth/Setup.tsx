import {
  useSetupControllerGetStatus,
  setupControllerInitialize,
} from '@rental-hub/api-client';
import { bindClientAccount } from './session';
import { clearAccountState } from '@rental-hub/frontend/session';
import { useEffect, type ReactNode } from 'react';
import { Notice } from '../components/business';
import { Card, SecretInput, TextInput, LoadingState } from '@rental-hub/ui';
import { Submit } from '@rental-hub/frontend/Submit';
import { read } from '@rental-hub/frontend/read';

/** 首次部署先创建管理员，已初始化实例沿用登录流程。 */
export default function Setup({ children }: { children: ReactNode }) {
  // 启动时先检查部署状态，普通业务写入的缓存刷新无需重复检查。
  const status = useSetupControllerGetStatus({
    query: { staleTime: 'static' },
  });
  const required = status.data?.data.setupRequired;
  useEffect(() => {
    if (!required || !localStorage.getItem('token')) return;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    clearAccountState();
    bindClientAccount(null);
  }, [required]);
  if (status.error)
    return (
      <Notice
        error={status.error}
        busy={status.isFetching}
        retry={() => void status.refetch()}
      />
    );
  if (!status.data) return <LoadingState>正在检查系统状态…</LoadingState>;
  if (!status.data.data.setupRequired) return children;
  return (
    <div className="tw:h-dvh tw:overflow-auto tw:max-w-115 tw:mx-auto tw:p-card-pad">
      <Card>
        <h1>初始化系统</h1>
        <Submit
          label="创建管理员"
          done={() => void status.refetch()}
          save={(f) =>
            setupControllerInitialize({
              username: read(f, 'username'),
              account: read(f, 'account'),
              password: f.get('password') as string,
              confirmPassword: f.get('confirmPassword') as string,
              setupToken: read(f, 'setupToken') || undefined,
            })
          }
        >
          <TextInput label="管理员姓名" name="username" required />
          <TextInput
            label="登录账号"
            name="account"
            autoComplete="username"
            required
          />
          <TextInput
            label="密码 · 8–72 位字母和数字组合"
            name="password"
            type="password"
            autoComplete="new-password"
            required
          />
          <TextInput
            label="确认密码"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
          />
          {status.data.data.setupTokenRequired && (
            <SecretInput label="初始化令牌" name="setupToken" required />
          )}
        </Submit>
      </Card>
    </div>
  );
}
