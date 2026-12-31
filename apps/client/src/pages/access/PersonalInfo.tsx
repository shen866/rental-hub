import {
  authControllerUpdateProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';
import { Drawer, TextInput } from '../../components/ui';
import { read } from '../../lib/read';
import { Submit } from './Submit';

export function PersonalInfo({
  close,
  user,
}: {
  close: () => void;
  user: Pick<AuthUserDto, 'username'>;
}) {
  return (
    <Drawer size="compact" title="编辑个人信息" onClose={close}>
      <Submit
        footer
        label="保存"
        done={close}
        save={(f) =>
          authControllerUpdateProfile({
            username: read(f, 'username'),
          })
        }
      >
        <TextInput
          label="用户名"
          maxLength={100}
          name="username"
          defaultValue={user.username}
          required
        />
      </Submit>
    </Drawer>
  );
}
