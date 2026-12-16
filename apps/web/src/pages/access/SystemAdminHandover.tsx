import { Dialog, Input, Toast } from 'antd-mobile';
import {
  type PlatformUserDto,
  usePlatformControllerHandover,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import { getErrorMessage, maskPhone } from '../../lib/format';

/** 管理员交接需要单独核验当前密码，成功后结束当前会话。 */
export default function SystemAdminHandover({
  user,
  close,
}: {
  user: PlatformUserDto;
  close: () => void;
}) {
  const { signOut } = useAuth();
  const transfer = usePlatformControllerHandover({
    mutation: {
      gcTime: 0,
      onError: (e) => Toast.show(getErrorMessage(e)),
      onSuccess: () => {
        signOut();
        Toast.show('管理员已交接，请重新登录');
      },
    },
  });
  const recipient = user.username + ' · ' + maskPhone(user.account);
  /** 二次确认接收人以及双方身份变化。 */
  async function submit(data: { password: string; reason: string }) {
    if (transfer.isPending) return;
    const confirmed = await Dialog.confirm({
      title: <span className="[overflow-wrap:anywhere]">{recipient}</span>,
      content:
        '你将失去系统管理员身份。双方原有系统角色将被清除，均须重新登录。',
      confirmText: '确认交接',
    });
    if (confirmed) transfer.mutate({ id: user.id, data });
  }
  return (
    <FullPageTaskLayout
      visible
      label="交接系统管理员"
      onClose={transfer.isPending ? undefined : close}
    >
      <Form
        onFinish={(values: Parameters<typeof submit>[0]) => void submit(values)}
        footer={
          <Form.Submit
            block
            color="danger"
            disabled={transfer.isPending}
            loading={transfer.isPending}
          >
            确认交接
          </Form.Submit>
        }
      >
        <Form.Section title="接收人" note={recipient}>
          <Form.Item
            name="password"
            label="当前管理员密码"
            rules={[{ required: true }]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="current-password"
            />
          </Form.Item>
          <Form.Item
            name="reason"
            label="变更原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className="field-input" maxLength={300} />
          </Form.Item>
        </Form.Section>
      </Form>
    </FullPageTaskLayout>
  );
}
