import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import { Input, Toast } from 'antd-mobile';
import {
  useUsersControllerTransferOwnership,
  type User,
} from '@rental-hub/api-client';
import Form from '../../../../components/Form';
import ResponsivePopup from '../../../../components/ResponsivePopup/ResponsivePopup';
import { useAuth } from '../../../../auth/AuthContext';
import { getErrorMessage } from '../../../../lib/format';

/** 指定在职管理员接任并重新验证所有者密码。 */
export default function TransferOwnershipForm({
  member,
  onClose,
  transition,
}: {
  member: User;
  onClose: () => void;
  transition: PopupTransition;
}) {
  const { signOut } = useAuth();
  const mutation = useUsersControllerTransferOwnership({
    mutation: {
      onSuccess: () => {
        Toast.show('所有权已转移，请重新登录');
        signOut();
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  return (
    <ResponsivePopup
      {...transition}
      formLayout
      label={`将所有权转移给 ${member.username}`}
      onClose={mutation.isPending ? undefined : onClose}
    >
      <Form
        onFinish={({ password }: { password: string }) => {
          if (!mutation.isPending)
            mutation.mutate({ id: member.id, data: { password } });
        }}
        footer={
          <Form.Submit
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            确认交接
          </Form.Submit>
        }
      >
        <p>交接后，你将成为管理员。</p>
        <Form.Item
          name="password"
          label="当前密码"
          rules={[{ required: true }]}
        >
          <Input
            className="field-input"
            type="password"
            autoComplete="current-password"
          />
        </Form.Item>
      </Form>
    </ResponsivePopup>
  );
}
