import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { useQueryClient } from '@tanstack/react-query';
import {
  getAuthControllerGetProfileQueryKey,
  useAuthControllerUpdateProfile,
  type AuthUserDto,
  type UpdateProfileDto,
} from '@rental-hub/api-client';
import { Input, Button, Form, Toast } from 'antd-mobile';
import { CheckOutline, LockOutline } from 'antd-mobile-icons';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';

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
    <ResponsivePopup
      formLayout
      label="个人资料"
      visible={visible}
      onClose={close}
    >
      <div
        className="flex items-center gap-3 py-4 px-4 [margin:var(--space-4)_0_var(--space-12)] rounded-[14px]
        [background:var(--adm-color-wathet)] text-ink [&_strong]:text-ui-body
        [&_strong]:[overflow-wrap:anywhere]"
      >
        <LockOutline className="flex-none text-[22px]" aria-hidden />
        <div>
          <div className="text-muted text-ui-caption mb-1">登录账号</div>
          <strong>{user.account || '账号信息暂未获取'}</strong>
        </div>
      </div>
      <SheetForm
        layout="vertical"
        className="[--border-top:none] [--border-bottom:none] [--border-inner:none] [--field-padding:var(--space-12)]
          [--field-border:var(--line)]"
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
          rules={[{ required: true, whitespace: true, message: '请输入姓名' }]}
        >
          <Input
            className="field-input"
            autoComplete="name"
            maxLength={100}
            placeholder="请输入姓名"
          />
        </Form.Item>
      </SheetForm>
    </ResponsivePopup>
  );
}
