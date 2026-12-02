import { useQueryClient } from '@tanstack/react-query';
import {
  getAuthControllerGetProfileQueryKey,
  useAuthControllerUpdateProfile,
  type AuthUserDto,
  type UpdateProfileDto,
} from '@rental-hub/api-client';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import { CheckOutline, LockOutline } from 'antd-mobile-icons';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';
import styles from './ProfileEditorPopup.module.css';

/** 展示只读账号，编辑用户姓名。 */
export default function ProfileEditorPopup({
  user,
  visible,
  onClose,
}: {
  user: AuthUserDto;
  visible: boolean;
  onClose: () => void;
}) {
  const cache = useQueryClient();
  const update = useAuthControllerUpdateProfile({
    mutation: {
      onSuccess: async () => {
        await cache.invalidateQueries({
          queryKey: getAuthControllerGetProfileQueryKey(),
        });
        onClose();
        Toast.show({ icon: 'success', content: '资料已保存' });
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const close = () => {
    if (!update.isPending) onClose();
  };
  return (
    <Popup
      visible={visible}
      bodyClassName={popupStyles.bottomSheetBody}
      onClose={close}
      onMaskClick={close}
      destroyOnClose
    >
      <SheetFormLayout title="个人资料" onClose={close}>
        <div className={styles.account}>
          <LockOutline className={styles.lock} aria-hidden />
          <div>
            <div className={styles.caption}>登录账号</div>
            <strong>{user.account || '账号信息暂未获取'}</strong>
          </div>
        </div>
        <SheetForm
          layout="vertical"
          className={styles.form}
          initialValues={{ username: user.username }}
          onFinish={({ username }: Pick<UpdateProfileDto, 'username'>) =>
            update.mutate({
              data: { username: username.trim() },
            })
          }
          submitAction={
            <Button
              size="small"
              type="submit"
              color="primary"
              loading={update.isPending}
              disabled={update.isPending}
            >
              <CheckOutline aria-hidden="true" />
              保存资料
            </Button>
          }
        >
          <Form.Item
            name="username"
            label="姓名"
            rules={[
              { required: true, whitespace: true, message: '请输入姓名' },
            ]}
          >
            <Input
              className={fieldStyles.fieldInput}
              autoComplete="name"
              maxLength={100}
              placeholder="请输入姓名"
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
