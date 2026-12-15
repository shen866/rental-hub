import { useNavigate } from 'react-router-dom';
import { Button, Input, Toast } from 'antd-mobile';
import {
  useAccountAccessControllerActivate,
  useAccountAccessControllerCredentialAccount,
} from '@rental-hub/api-client';
import Form from '../../components/Form';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import { getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';

/** 激活和找回使用平台单次凭证，成功后重新登录。 */
export default function ActivatePage() {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const check = useAccountAccessControllerCredentialAccount({
    mutation: { gcTime: 0, onError: (e) => Toast.show(getErrorMessage(e)) },
  });
  const activate = useAccountAccessControllerActivate({
    mutation: {
      gcTime: 0,
      onError: (e) => {
        Toast.show(getErrorMessage(e));
        check.reset();
      },
      onSuccess: () => {
        signOut();
        Toast.show('密码已设置，请重新登录');
        void navigate('/login', { replace: true });
      },
    },
  });
  return (
    <DetailPageLayout title="激活账号或重设密码" back="/login">
      <div className="w-full mx-auto max-w-140 card-frame bg-surface p-4">
        <h2 className="mb-2">
          {check.data ? '设置登录密码' : '核对一次性凭证'}
        </h2>
        <p className="supporting-text mb-3">
          {check.data
            ? '请核对登录账号，再为这个账号设置新密码。'
            : '请使用平台管理员签发的一次性凭证。已有账号加入公寓，请登录后在「我的公寓」接受邀请。'}
        </p>
        {!check.data ? (
          <Form
            className="card-full-width"
            inlineFooter
            key="credential"
            onFinish={({ token }: { token: string }) =>
              check.mutate({ data: { token: token.trim() } })
            }
            footer={
              <Form.Submit
                color="primary"
                block
                loading={check.isPending}
                disabled={check.isPending}
              >
                核对账号
              </Form.Submit>
            }
          >
            <Form.Item
              name="token"
              label="平台一次性凭证"
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: '请粘贴平台一次性凭证',
                },
              ]}
            >
              <Input
                className="field-input"
                type="password"
                autoComplete="off"
                placeholder="粘贴管理员提供的凭证"
              />
            </Form.Item>
          </Form>
        ) : (
          <Form
            className="card-full-width"
            inlineFooter
            key="password"
            onFinish={({
              newPassword,
              confirmPassword,
            }: {
              newPassword: string;
              confirmPassword: string;
            }) => {
              if (newPassword !== confirmPassword) {
                Toast.show('两次密码不一致');
                return;
              }
              activate.mutate({
                data: { token: check.variables.data.token, newPassword },
              });
            }}
            footer={
              <Form.Submit
                block
                color="primary"
                loading={activate.isPending}
                disabled={activate.isPending}
              >
                设置密码
              </Form.Submit>
            }
          >
            <p className="break-all">登录账号 · {check.data.data.account}</p>
            <Button
              disabled={activate.isPending}
              size="small"
              onClick={() => check.reset()}
            >
              更换凭证
            </Button>
            <Form.Item
              name="newPassword"
              label="新密码"
              rules={[{ required: true }]}
            >
              <Input
                className="field-input"
                type="password"
                autoComplete="new-password"
                placeholder="8 至 72 位，包含字母和数字"
              />
            </Form.Item>
            <Form.Item
              name="confirmPassword"
              label="确认密码"
              rules={[{ required: true }]}
            >
              <Input
                className="field-input"
                type="password"
                autoComplete="new-password"
              />
            </Form.Item>
          </Form>
        )}
      </div>
    </DetailPageLayout>
  );
}
