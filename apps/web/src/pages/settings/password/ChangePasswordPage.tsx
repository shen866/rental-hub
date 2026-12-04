import { CheckOutline } from 'antd-mobile-icons';
import { Input, Button, Card, Form, Toast, NavBar } from 'antd-mobile';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { authControllerChangePassword } from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import usePageBack from '../../../hooks/usePageBack';
import { getErrorMessage } from '../../../lib/format';

interface PasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmation: string;
}

/** 修改当前用户密码，成功后要求重新登录。 */
export default function ChangePasswordPage() {
  const goBack = usePageBack();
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

  const pageHeader = (
    <header className="page-header">
      <NavBar
        className="[--height:var(--page-header-nav-height)]"
        onBack={() => goBack('/more')}
      >
        <h1>修改密码</h1>
      </NavBar>
    </header>
  );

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
    <div className="flex flex-col gap-(--section-gap) w-full [&>:not(header)]:w-full [&>:not(header)]:max-w-205 [&>:not(header)]:mx-auto">
      {pageHeader}
      <Card
        className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
        headerClassName="section-heading"
        title={<h2>账号安全</h2>}
      >
        <Form
          className="card-full-width"
          layout="vertical"
          onFinish={submit}
          footer={
            <Button
              size="middle"
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              <CheckOutline aria-hidden="true" />
              确认修改
            </Button>
          }
        >
          <Form.Item
            name="oldPassword"
            label="当前密码"
            rules={[{ required: true }]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="current-password"
            />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[{ required: true }]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="new-password"
            />
          </Form.Item>
          <Form.Item
            name="confirmation"
            label="确认新密码"
            rules={[{ required: true }]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="new-password"
            />
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
}
