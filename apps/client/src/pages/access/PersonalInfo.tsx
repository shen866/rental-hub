import {
  authControllerUpdateProfile,
  type AuthUserDto,
} from '@rental-hub/api-client';
import { Drawer, TextInput } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';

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
