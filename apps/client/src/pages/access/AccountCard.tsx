import type { AuthUserDto } from '@rental-hub/api-client';
import { Button, Card, Grid } from '../../components/ui';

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
    <Card>
      <div className="tw:flex tw:items-center tw:justify-between tw:flex-wrap tw:mb-sm">
        <h2>个人账号</h2>
        <div className="tw:flex tw:items-center tw:gap-xs">
          <Button appearance="link" size="compact" onClick={onEdit}>
            编辑信息
          </Button>
          <Button appearance="link" size="compact" onClick={onPassword}>
            修改密码
          </Button>
        </div>
      </div>
      <div className="tw:flex tw:items-center tw:gap-md">
        <span
          aria-hidden="true"
          className="tw:grid tw:size-14 tw:shrink-0 tw:place-items-center tw:rounded-full tw:bg-selected tw:text-accent tw:text-2xl tw:font-semibold"
        >
          {Array.from(user.username.trim())[0]}
        </span>
        <div className="tw:grid tw:min-w-0 tw:flex-1 tw:gap-xs">
          <strong className="tw:text-section-title tw:wrap-anywhere">
            {user.username}
          </strong>
          <div className="tw:flex tw:items-center tw:gap-xs">
            <span className="tw:text-label tw:text-secondary tw:tabular-nums tw:wrap-anywhere">
              {maskPhone(user.account)}
            </span>
            <Button
              appearance="link"
              size="compact"
              className="tw:-my-sm tw:shrink-0"
              onClick={onBind}
            >
              {user.smsRegistered ? '更改手机号' : '绑定手机号'}
            </Button>
          </div>
        </div>
      </div>
      <Grid columns={2} className="tw:mt-md">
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
