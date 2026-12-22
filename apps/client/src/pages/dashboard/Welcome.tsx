import {
  useAccountAccessControllerInbox,
  useAccountAccessControllerChoices,
} from '@rental-hub/api-client';
import { useContext } from 'react';
import { Entry } from '../../auth/entry';
import { Button, Card, Flex, ListRow, LoadingState } from '../../components/ui';
import { Notice } from '../../components/business';

/** 区分尚未加入、空组合、已有成员关系但没有查看权限。 */
export function Welcome({ group }: { group: boolean }) {
  const open = useContext(Entry);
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
  if (!choices.data) return <LoadingState>正在核对公寓…</LoadingState>;
  return (
    <Flex direction="column" gap="card-gap">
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
      </Card>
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
