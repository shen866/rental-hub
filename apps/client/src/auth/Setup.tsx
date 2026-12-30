import {
  useSetupControllerGetStatus,
  setupControllerInitialize,
} from '@rental-hub/api-client';
import { type ReactNode } from 'react';
import { Notice } from '../components/business';
import { Card, TextInput, LoadingState } from '../components/ui';
import { Submit } from '../pages/access/Submit';
import { read } from '../lib/read';

/** 首次部署先创建管理员，已初始化实例沿用登录流程。 */
export default function Setup({ children }: { children: ReactNode }) {
  const status = useSetupControllerGetStatus();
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
          <TextInput label="登录账号" name="account" required />
          <TextInput
            label="密码 · 8–72 位字母和数字组合"
            name="password"
            type="password"
            required
          />
          <TextInput
            label="确认密码"
            name="confirmPassword"
            type="password"
            required
          />
          {status.data.data.setupTokenRequired && (
            <TextInput
              label="初始化令牌"
              name="setupToken"
              type="password"
              required
            />
          )}
        </Submit>
      </Card>
    </div>
  );
}
