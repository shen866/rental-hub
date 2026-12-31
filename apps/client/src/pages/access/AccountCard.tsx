import type { AuthUserDto } from '@rental-hub/api-client';
import { clsx } from 'clsx';
import { Button, Card, Grid } from '../../components/ui';

const actionStyle = clsx(
  'tw:flex tw:flex-col tw:items-center tw:justify-center tw:gap-sm tw:py-lg',
  'tw:rounded-control tw:bg-page tw:text-text tw:font-medium tw:[&_svg]:text-accent',
  'tw:hover:bg-selected',
);

function maskPhone(value: string) {
  return value.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
}

export function AccountCard({
  user,
  onEdit,
  onBind,
  onPassword,
  onExit,
}: {
  user: Pick<AuthUserDto, 'username' | 'account' | 'smsRegistered'>;
  onEdit: () => void;
  onBind: () => void;
  onExit: () => void;
  onPassword: () => void;
}) {
  return (
    <Card flush className="tw:overflow-hidden tw:[--card-x:0px]">
      <header className="tw:bg-linear-to-b tw:from-selected tw:to-surface tw:p-lg tw:text-center">
        <h2 className="tw:text-label tw:text-secondary">个人账号</h2>
        <span
          aria-hidden="true"
          className={clsx(
            'tw:mx-auto tw:my-lg tw:grid tw:size-20 tw:place-items-center',
            'tw:rounded-full tw:bg-brand tw:text-inverse tw:text-3xl tw:font-semibold',
            'tw:ring-4 tw:ring-surface tw:shadow-card',
          )}
        >
          {Array.from(user.username.trim())[0]}
        </span>
        <strong className="tw:block tw:text-page-title tw:wrap-anywhere">
          {user.username}
        </strong>
        <div className="tw:flex tw:items-center tw:justify-center tw:gap-xs">
          <span className="tw:min-w-0 tw:text-secondary tw:tabular-nums tw:wrap-anywhere">
            {maskPhone(user.account)}
          </span>
          <Button
            appearance="link"
            size="compact"
            className="tw:shrink-0"
            onClick={onBind}
          >
            {user.smsRegistered ? '更改手机号' : '绑定手机号'}
          </Button>
        </div>
      </header>
      <Grid columns={2} gap="sm" className="tw:mx-card-pad tw:pb-lg">
        <Button
          appearance="plain"
          icon="EditS"
          iconSize={24}
          className={actionStyle}
          onClick={onEdit}
        >
          编辑信息
        </Button>
        <Button
          appearance="plain"
          icon="Lock"
          iconSize={24}
          className={actionStyle}
          onClick={onPassword}
        >
          修改密码
        </Button>
      </Grid>
      <Grid columns={2} className="tw:divider-t tw:p-card-pad">
        <Button
          appearance="soft"
          icon="Swap"
          className="tw:px-sm"
          onClick={onExit}
        >
          切换账号
        </Button>
        <Button
          appearance="soft"
          icon="Logout"
          tone="danger"
          className="tw:px-sm"
          onClick={onExit}
        >
          退出登录
        </Button>
      </Grid>
    </Card>
  );
}
