import { Input, Toast, Card } from 'antd-mobile';
import {
  useAccountAccessControllerInbox,
  useAccountAccessControllerAccept,
  getAccountAccessControllerChoicesQueryKey,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import Form from '../../components/Form';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { formatDateTime, getErrorMessage } from '../../lib/format';

/** 接受邀请只更新成员关系，不替用户切换正在经营的公寓。 */
export default function InvitationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const inbox = useAccountAccessControllerInbox();
  const accept = useAccountAccessControllerAccept({
    mutation: {
      gcTime: 0,
      onError: (error) => Toast.show(getErrorMessage(error)),
      onSuccess: async () => {
        Toast.show('已加入公寓');
        await Promise.all([
          inbox.refetch(),
          cache.invalidateQueries({
            queryKey: getAccountAccessControllerChoicesQueryKey(),
          }),
        ]);
        void navigate('/my-apartments', { replace: true });
      },
    },
  });
  const busy = accept.isPending;
  return (
    <DetailPageLayout title="待接受邀请" back="/my-apartments">
      <div className="w-full mx-auto max-w-155 page-sections">
        <p className="supporting-text">
          当前账号 · {user?.username} · {user?.account}
        </p>
        <AsyncContent
          loading={inbox.isLoading}
          error={inbox.error}
          onRetry={() => void inbox.refetch()}
          empty={inbox.data?.data.length === 0}
          emptyDescription="暂无待接受邀请"
          emptyHint="请确认当前登录账号与邀请人填写的账号一致。"
        >
          {inbox.data?.data.map((item) => (
            <Card
              className="card-frame break-all"
              key={item.id}
              title={item.name}
            >
              <strong>{item.address}</strong>
              <p>
                {item.inviter} 邀请你加入，岗位为{item.roles.join('、')}
              </p>
              <p>有效期至 {formatDateTime(item.expiresAt)}</p>
              <Form
                className="card-full-width"
                inlineFooter
                onFinish={({ token }: { token: string }) =>
                  accept.mutate({
                    data: { invitationId: item.id, token: token.trim() },
                  })
                }
                footer={
                  <Form.Submit block disabled={busy} color="primary">
                    接受邀请
                  </Form.Submit>
                }
              >
                <Form.Item
                  label="邀请凭证"
                  name="token"
                  rules={[
                    {
                      required: true,
                      whitespace: true,
                      message: '请粘贴邀请凭证',
                    },
                  ]}
                >
                  <Input
                    className="field-input"
                    type="password"
                    autoComplete="off"
                    placeholder="粘贴邀请人提供的凭证"
                  />
                </Form.Item>
              </Form>
            </Card>
          ))}
        </AsyncContent>
      </div>
    </DetailPageLayout>
  );
}
