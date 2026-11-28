import { CheckOutline } from 'antd-mobile-icons';
import { Form, Toast } from 'antd-mobile';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { authControllerChangePassword } from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import { Input } from '../../components/FieldControls';
import { useAuth } from '../../auth/AuthContext';
import PageHeader from '../../components/PageHeader';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';

interface PasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmation: string;
}

/** 修改当前用户密码，成功后要求重新登录。 */
export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const { signOut } = useAuth();

  const mutation = useMutation({
    mutationFn: (data: Parameters<typeof authControllerChangePassword>[0]) =>
      authControllerChangePassword(data),
    onSuccess: () => {
      Toast.show({ icon: 'success', content: '密码已修改，请重新登录' });
      signOut();
      void navigate('/login', { replace: true });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });

  const pageHeader = <PageHeader title={'修改密码'} back={'/more'} />;

  const submit = (values: PasswordForm) => {
    if (values.newPassword !== values.confirmation) {
      Toast.show('两次输入的新密码不一致');
      return;
    }
    mutation.mutate({
      oldPassword: values.oldPassword,
      newPassword: values.newPassword,
    });
  };
  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <Section title="账号安全">
        <Form
          onFinish={submit}
          footer={
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              确认修改
            </ActionButton>
          }
        >
          <Form.Item
            name="oldPassword"
            label="当前密码"
            rules={[{ required: true }]}
          >
            <Input type="password" autoComplete="current-password" />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[{ required: true }]}
          >
            <Input type="password" autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirmation"
            label="确认新密码"
            rules={[{ required: true }]}
          >
            <Input type="password" autoComplete="new-password" />
          </Form.Item>
        </Form>
      </Section>
    </div>
  );
}
