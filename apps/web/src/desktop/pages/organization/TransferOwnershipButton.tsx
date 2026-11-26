import { App, Button, Form, Input, Modal } from 'antd';
import { useState } from 'react';
import {
  useUsersControllerTransferOwnership,
  type User,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { useErrorMessage } from '../../lib/http';

/** 交接需要当前所有者重新验证密码，成功后刷新登录身份。 */
export default function TransferOwnershipButton({ member }: { member: User }) {
  const [open, setOpen] = useState(false);
  const { signOut } = useAuth();
  const { message } = App.useApp();
  const onError = useErrorMessage();
  const transfer = useUsersControllerTransferOwnership({
    mutation: {
      onError,
      onSuccess: () => {
        message.success('所有权已转移，请重新登录');
        signOut();
      },
    },
  });
  return (
    <>
      <Button type="link" onClick={() => setOpen(true)}>
        转移所有权
      </Button>
      <Modal
        open={open}
        title={`将所有权转移给 ${member.username}`}
        onCancel={() => setOpen(false)}
        destroyOnHidden
        footer={null}
      >
        <p>交接后，你将成为管理员。</p>
        <Form<{ password: string }>
          onFinish={(data) => transfer.mutate({ id: member.id, data })}
        >
          <Form.Item
            name="password"
            label="当前密码"
            rules={[{ required: true }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Button
            danger
            type="primary"
            htmlType="submit"
            loading={transfer.isPending}
          >
            确认交接
          </Button>
        </Form>
      </Modal>
    </>
  );
}
