import { Form, Input, Toast } from 'antd-mobile';
import { useAuthControllerChangePassword } from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';

type PasswordDraft = { oldPassword: string; newPassword: string };

/** 修改当前账号密码，成功后按后端会话规则退出并重新登录。 */
export default function ChangePasswordForm({
  open,
  onClose,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [form] = Form.useForm<PasswordDraft>();
  const change = useAuthControllerChangePassword({
    mutation: {
      onSuccess() {
        Toast.show('密码已修改，请重新登录');
        onChanged();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <FormSheet
      open={open}
      form={form}
      title="修改密码"
      submitText="确认修改"
      loading={change.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(values: PasswordDraft) => change.mutate({ data: values })}
      >
        <Form.Item
          name="oldPassword"
          label="原密码"
          rules={[{ required: true }]}
        >
          <Input type="password" />
        </Form.Item>
        <Form.Item
          name="newPassword"
          label="新密码"
          rules={[
            {
              required: true,
              pattern: /^(?=.*[A-Za-z])(?=.*\d).{12,72}$/,
              message: '12–72 位，须含字母和数字',
            },
          ]}
        >
          <Input type="password" />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
