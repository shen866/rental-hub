import { CheckOutline } from 'antd-mobile-icons';
import { Input, Button, Card, Form, Toast, NavBar } from 'antd-mobile';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { authControllerChangePassword } from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import usePageBack from '../../../hooks/usePageBack';
import { getErrorMessage } from '../../../lib/format';
import cardStyles from '../../../styles/card.module.css';
import fieldStyles from '../../../styles/fields.module.css';
import headerStyles from '../../../styles/page-header.module.css';
import layoutStyles from '../../../styles/layout.module.css';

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
    <header className={headerStyles.pageHeader}>
      <NavBar
        className={headerStyles.pageHeaderNav}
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
    <div className={layoutStyles.formPage}>
      {pageHeader}
      <Card
        className={cardStyles.card}
        headerClassName={cardStyles.sectionHeading}
        title={<h2>账号安全</h2>}
      >
        <Form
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
              className={fieldStyles.fieldInput}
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
              className={fieldStyles.fieldInput}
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
              className={fieldStyles.fieldInput}
              type="password"
              autoComplete="new-password"
            />
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
}
