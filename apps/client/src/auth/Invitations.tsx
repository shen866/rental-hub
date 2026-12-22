import {
  ApiError,
  useAccountAccessControllerAccept,
  useAccountAccessControllerInbox,
} from '@rental-hub/api-client';
import { useState, type FormEvent } from 'react';
import { apartmentHeaderClasses } from '../components/business/styles';
import { Notice, TaskDrawer } from '../components/business';
import {
  Button,
  Card,
  Flex,
  FormStack,
  Info,
  ListRow,
  LoadingState,
  Tag,
  TextInput,
} from '../components/ui';
import { permissionName } from '../pages/team/permissions';
import { adminDrawerClasses } from '../styles/drawerLayouts';
import type { EntryProps } from './Provision';

/** 凭证只随选中的邀请提交，切换邀请时清除之前的输入。 */
export default function Invitations({ onClose, enter }: EntryProps) {
  const [id, choose] = useState<string>();
  const inbox = useAccountAccessControllerInbox();
  const invitations = inbox.data?.data;
  const selected = invitations?.find((item) => item.id === id);
  const accept = useAccountAccessControllerAccept({
    mutation: {
      gcTime: 0,
      onSuccess: ({ data }, variables) =>
        enter(
          data.apartmentId,
          invitations?.find((i) => i.id === variables.data.invitationId)
            ?.name ?? '已加入公寓',
        ),
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || accept.isPending) return;
    const token = (
      new FormData(event.currentTarget).get('token') as string
    ).trim();
    accept.mutate({ data: { invitationId: selected.id, token } });
  }
  return (
    <TaskDrawer
      title="加入公寓"
      className={adminDrawerClasses}
      grouped
      progress={{
        steps: [
          { id: 'invite', label: '选择邀请' },
          { id: 'review', label: '核对邀请' },
        ],
        current: selected ? 1 : 0,
      }}
      onBack={
        selected
          ? () => {
              choose(undefined);
              accept.reset();
            }
          : undefined
      }
      onClose={onClose}
    >
      {inbox.error ? (
        <Notice
          error={inbox.error}
          busy={inbox.isFetching}
          retry={() => void inbox.refetch()}
        />
      ) : !invitations ? (
        <LoadingState>正在加载邀请…</LoadingState>
      ) : !invitations.length ? (
        <Notice
          message="暂无有效邀请，请联系公寓管理员邀请当前账号。"
          busy={inbox.isFetching}
          retry={() => void inbox.refetch()}
        />
      ) : !selected ? (
        <>
          <section className={apartmentHeaderClasses}>
            <h2>我的邀请</h2>
            <p>使用受邀账号核对公寓和岗位</p>
          </section>
          <Card>
            <h3>待接受 {invitations.length}</h3>
            {invitations.map((i) => (
              <ListRow
                key={i.id}
                title={i.name}
                description={i.inviter + ' 邀请你加入 · ' + i.roles.join('、')}
                icon="Building"
                tail="查看"
                onClick={() => {
                  accept.reset();
                  choose(i.id);
                }}
              />
            ))}
          </Card>
        </>
      ) : (
        <FormStack
          className="tw:grid tw:gap-(--panel-gap)"
          key={selected.id}
          onSubmit={submit}
        >
          <section className={apartmentHeaderClasses}>
            <h2>{selected.name}</h2>
            <p>{selected.address}</p>
          </section>
          <Card>
            <Info label="邀请人">{selected.inviter}</Info>
            <Info label="岗位">{selected.roles.join('、')}</Info>
            <Info label="有效期至">
              {new Date(selected.expiresAt).toLocaleString('zh-CN', {
                timeZone: 'Asia/Shanghai',
                dateStyle: 'short',
                timeStyle: 'short',
              })}
            </Info>
          </Card>
          <Card stack>
            <h3>获授权限</h3>
            <Flex wrap gap="sm">
              {selected.permissions?.length
                ? selected.permissions.map((code) => (
                    <Tag key={code} tone="info">
                      {permissionName(code)}
                    </Tag>
                  ))
                : '暂无可用权限'}
            </Flex>
          </Card>
          <small>加入后保留当前经营范围，可从全部公寓查看。</small>
          <TextInput
            label="邀请凭证"
            name="token"
            type="password"
            required
            pattern="[a-f0-9]{64}"
            title="请输入 64 位邀请凭证"
            autoComplete="off"
          />
          {accept.isError && (
            <p role="alert">
              {accept.error instanceof ApiError
                ? accept.error.message
                : '加入结果未确认，请返回核对公寓列表。'}
            </p>
          )}
          <Button
            type="submit"
            disabled={accept.isPending || !selected.permissions}
          >
            确认加入
          </Button>
        </FormStack>
      )}
    </TaskDrawer>
  );
}
