import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useLocation } from 'react-router-dom';
import { CheckOutline } from 'antd-mobile-icons';
import { Input, Card, Toast } from 'antd-mobile';
import SmsCodeField from '../../../auth/SmsCodeField';
import {
  useAuthControllerChangePassword,
  useAuthControllerChangePasswordBySms,
  useAuthControllerSendPasswordCode,
  useSetupControllerGetStatus,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import { useAuth } from '../../../auth/AuthContext';
import usePageBack from '../../../hooks/usePageBack';
import { maskPhone, getErrorMessage } from '../../../lib/format';

interface PasswordForm {
  oldPassword: string;
  code: string;
  newPassword: string;
  confirmation: string;
}

/** 修改当前用户密码，成功后要求重新登录。 */
export default function ChangePasswordPage() {
  const goBack = usePageBack();
  const location = useLocation();
  const { signOut, user } = useAuth();

  const status = useSetupControllerGetStatus();
  const send = useAuthControllerSendPasswordCode();
  const options = {
    mutation: {
      gcTime: 0,
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '密码已修改，请重新登录' });
        signOut();
      },
      onError: (error: unknown) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  };
  const password = useAuthControllerChangePassword(options);
  const sms = useAuthControllerChangePasswordBySms(options);
  const bySms = user?.smsRegistered && status.data?.data.smsEnabled;
  const pending = password.isPending || sms.isPending;

  const submit = (values: PasswordForm) => {
    if (values.newPassword !== values.confirmation) {
      Toast.show('两次输入的新密码不一致');
      return;
    }
    if (pending) return;
    if (bySms) {
      sms.mutate({
        data: { code: values.code, newPassword: values.newPassword },
      });
      return;
    }
    password.mutate({
      data: {
        oldPassword: values.oldPassword,
        newPassword: values.newPassword,
      },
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
            修改「{maskPhone(user?.account)}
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

              loading={pending}
              disabled={pending}
            >
              <CheckOutline aria-hidden="true" />
              确认修改
            </Form.Submit>
          }
        >
          {bySms ? (
            <>
              <p className="supporting-text">
                验证码将发送至注册手机号 {maskPhone(user.account)}
              </p>
              <SmsCodeField
                pending={send.isPending}
                send={() => send.mutateAsync()}
              />
            </>
          ) : (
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
          )}
          <Form.Item
            name="newPassword"
            label="新密码"
            description="8–72 位，包含字母和数字"
            rules={[{ required: true }]}
          >
            <Input
              className="field-input"
              type="password"
              autoComplete="new-password"
              placeholder="请输入新密码"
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
