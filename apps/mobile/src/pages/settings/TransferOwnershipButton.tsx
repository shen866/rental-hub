import { Button, Dialog, Input, Toast } from 'antd-mobile';
import {
  useUsersControllerTransferOwnership,
  type User,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { getErrorMessage } from '../../lib/format';

/** 指定在职管理员接任并重新验证所有者密码。 */
export default function TransferOwnershipButton({ member }: { member: User }) {
  const { signOut } = useAuth();
  const mutation = useUsersControllerTransferOwnership();
  const transfer = () => {
    let password = '';
    Dialog.confirm({
      title: `将所有权转移给 ${member.username}`,
      content: (
        <>
          <p>交接后，你将成为管理员。</p>
          <Input
            type="password"
            placeholder="当前密码"
            onChange={(value) => {
              password = value;
            }}
          />
        </>
      ),
      confirmText: '确认交接',
      onConfirm: async () => {
        try {
          await mutation.mutateAsync({ id: member.id, data: { password } });
          Toast.show('所有权已转移，请重新登录');
          signOut();
        } catch (error) {
          Toast.show(getErrorMessage(error));
          throw error;
        }
      },
    }).catch(() => undefined);
  };
  return (
    <Button size="mini" onClick={transfer}>
      转移所有权
    </Button>
  );
}
