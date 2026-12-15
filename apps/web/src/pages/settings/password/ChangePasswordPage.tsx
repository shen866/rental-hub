import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useLocation } from 'react-router-dom';
import { CheckOutline } from 'antd-mobile-icons';
import { Input, Card, Toast } from 'antd-mobile';
import { useMutation } from '@tanstack/react-query';
import { authControllerChangePassword } from '@rental-hub/api-client';
import Form from '../../../components/Form';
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
  const location = useLocation();
  const { signOut, user } = useAuth();

  const mutation = useMutation({
    mutationFn: (data: Parameters<typeof authControllerChangePassword>[0]) =>
      authControllerChangePassword(data),
    onSuccess: () => {
      Toast.show({ icon: 'success', content: '密码已修改，请重新登录' });
      signOut();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });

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
    <DetailPageLayout
      desktopDrawer
      title="修改密码"
      back={() =>
        goBack(location.pathname === '/account/password' ? '/account' : '/more')
      }
    >
      <Card
        className="card-frame"
        headerClassName="section-heading"
        title={<h2>账号安全</h2>}
      >
        {location.pathname === '/account/password' && (
          <p className="supporting-text break-all">
            修改「{user?.account}
            」的登录密码后，需要重新登录。所有公寓共用这一密码。
          </p>
        )}
        <Form
          className="card-full-width"
          onFinish={submit}
          footer={
            <Form.Submit
              size="middle"
              block
              color="primary"

              loading={mutation.isPending}
            >
              <CheckOutline aria-hidden="true" />
              确认修改
            </Form.Submit>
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
    </DetailPageLayout>
  );
}
