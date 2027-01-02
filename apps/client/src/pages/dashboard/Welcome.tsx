import { TextSkeleton } from './Skeleton';
import { useState } from 'react';
import { GettingStarted } from '../access/GettingStarted';
import {
  useAuthControllerGetProfile,
  useAccountAccessControllerInbox,
  useAccountAccessControllerChoices,
} from '@rental-hub/api-client';
import { useEntry } from '../../auth/entry';
import { Button, Card, Flex, ListRow } from '@rental-hub/ui';
import { Notice } from '../../components/business';

/** 区分尚未加入、空组合、已有成员关系但没有查看权限。 */
export function Welcome({ group }: { group: boolean }) {
  const open = useEntry();
  // ManagementShell 已验证账号，复用同一份资料。
  const { data: accountId } = useAuthControllerGetProfile<string | undefined>({
    query: {
      enabled: false,
      select: ({ data }) => (data ? data.id : undefined),
    },
  });
  const key = 'getting-started:' + accountId;
  const [skipped, skip] = useState(
    () => localStorage.getItem(key) === 'skipped',
  );
  const inbox = useAccountAccessControllerInbox();
  const choices = useAccountAccessControllerChoices();
  const invites = inbox.data?.data;
  if (choices.error)
    return (
      <Notice
        error={choices.error}
        busy={choices.isFetching}
        retry={() => void choices.refetch()}
      />
    );
  if (!choices.data) return <TextSkeleton label="正在核对公寓" />;
  const firstUse = !group && !choices.data.data.length && !!accountId;
  if (firstUse && !skipped && inbox.isPending)
    return <TextSkeleton label="正在核对邀请" />;
  return (
    <Flex
      direction="column"
      gap="card-gap"
      className="tw:mx-auto tw:w-full tw:max-w-2xl"
    >
      {firstUse && !skipped ? (
        <Card stack>
          <Flex justify="space-between" align="center" gap="sm">
            <h2>开始管理公寓</h2>
            <Button
              appearance="link"
              onClick={() => {
                skip(true);
                localStorage.setItem(key, 'skipped');
              }}
            >
              跳过引导
            </Button>
          </Flex>
          <GettingStarted invited={!!invites?.length} onStart={open} />
        </Card>
      ) : (
        <Card stack>
          <h2>
            {group
              ? '当前公寓组合暂无可查看的公寓'
              : choices.data.data.length
                ? '当前公寓组合暂无经营数据'
                : '开始管理公寓'}
          </h2>
          {choices.data.data.length || group ? (
            <Button appearance="option" onClick={() => open('scope')}>
              切换公寓组合
            </Button>
          ) : (
            <p>先创建自己的公寓，或接受邀请加入已有公寓。</p>
          )}
          <ListRow
            title="新建公寓"
            icon="NewBuilding"
            description="填写基本信息，设置水电单价并初始化房间"
            onClick={() => open('create')}
          />
          <ListRow
            title="加入公寓"
            icon="Mail"
            description="使用受邀账号核对岗位和权限"
            tail={invites ? '待接受 ' + invites.length : '—'}
            onClick={() => open('join')}
          />
          {firstUse && (
            <Button
              appearance="link"
              onClick={() => {
                localStorage.removeItem(key);
                skip(false);
              }}
            >
              查看新手引导
            </Button>
          )}
        </Card>
      )}
      {inbox.error && (
        <Notice
          error={inbox.error}
          busy={inbox.isFetching}
          retry={() => void inbox.refetch()}
        />
      )}
      {!!invites?.length && (
        <Card>
          <h3>我的邀请 · {invites.length}</h3>
          {invites.map((i) => (
            <ListRow
              key={i.id}
              title={i.name}
              description={i.inviter + ' 邀请你担任 ' + i.roles.join('、')}
              icon="Team"
              onClick={() => open('join')}
            />
          ))}
        </Card>
      )}
    </Flex>
  );
}
