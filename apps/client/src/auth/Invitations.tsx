import { LoadingState, Card } from '../components/ui/Layout';
import { Button } from '../components/ui/Controls';
import { TextInput } from '../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import {
  ApiError,
  useAccountAccessControllerInbox,
  useAccountAccessControllerAccept,
} from '@rental-hub/api-client';
import Drawer from '../components/ui/Drawer';
import Notice from '../components/ui/Notice';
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
    <Drawer title="加入公寓" onClose={onClose}>
      {inbox.error ? (
        <Notice error={inbox.error} retry={() => void inbox.refetch()} />
      ) : !invitations ? (
        <LoadingState>正在加载邀请…</LoadingState>
      ) : !invitations.length ? (
        <Notice
          message="暂无有效邀请，请联系公寓管理员邀请当前账号。"
          retry={() => void inbox.refetch()}
        />
      ) : (
        invitations.map((item) => (
          <Card as="section" stack key={item.id}>
            <h3>{item.name}</h3>
            <small>{item.address}</small>
            <div>
              {item.inviter} 邀请你担任 {item.roles.join('、')}
            </div>
            <small>有效期至 {new Date(item.expiresAt).toLocaleString()}</small>
            {selected === item ? (
              <form className="stack" onSubmit={submit}>
                <label>
                  邀请凭证
                  <TextInput
                    name="token"
                    type="password"
                    required
                    pattern="[a-f0-9]{64}"
                    title="请输入 64 位邀请凭证"
                    autoComplete="off"
                  />
                </label>
                {accept.isError && (
                  <p role="alert">
                    {accept.error instanceof ApiError
                      ? accept.error.message
                      : '加入结果未确认，请返回核对公寓列表。'}
                  </p>
                )}
                <Button type="submit" disabled={accept.isPending}>
                  确认加入
                </Button>
              </form>
            ) : (
              <Button
                variant="link"
                disabled={accept.isPending}
                onClick={() => {
                  accept.reset();
                  choose(item.id);
                }}
              >
                核对邀请
              </Button>
            )}
          </Card>
        ))
      )}
    </Drawer>
  );
}
