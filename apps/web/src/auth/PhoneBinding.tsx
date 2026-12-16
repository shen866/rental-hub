import { useState } from 'react';
import { Checkbox, Input, Toast } from 'antd-mobile';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useAuthControllerAppeal,
  useAccountAccessControllerSelf,
  useAuthControllerOldCode,
  useAuthControllerNewCode,
  useAuthControllerBind,
  type BindPhoneDto,
} from '@rental-hub/api-client';
import Form from '../components/Form';
import FullPageTaskLayout from '../components/FullPageTaskLayout';
import usePageBack from '../hooks/usePageBack';
import { maskPhone, getErrorMessage } from '../lib/format';
import { useAuth } from './AuthContext';
import SmsCodeField from './SmsCodeField';

/** 更换登录号码需同时核对新旧号码，旧账号首次绑定只验证新号码。 */
export default function PhoneBinding() {
  const { state } = useLocation() as { state: { afterLogin?: boolean } | null };
  const navigate = useNavigate();
  const goBack = usePageBack();
  const { user, signOut } = useAuth();
  const [form] = Form.useForm<BindPhoneDto>();
  const [dirty, setDirty] = useState(false);
  const self = useAccountAccessControllerSelf();
  const [manual, setManual] = useState(false);
  const appeal = useAuthControllerAppeal({
    mutation: {
      gcTime: 0,
      onError: (e) => Toast.show(getErrorMessage(e)),
      onSuccess: () => {
        Toast.show('已提交申请，请在 24 小时内联系系统管理员核验身份');
        returnToAccount();
      },
    },
  });
  const old = useAuthControllerOldCode({ mutation: { gcTime: 0 } });
  const next = useAuthControllerNewCode({ mutation: { gcTime: 0 } });
  const bind = useAuthControllerBind({
    mutation: {
      gcTime: 0,
      onError: (e) => Toast.show(getErrorMessage(e)),
      onSuccess: () => {
        signOut();
        Toast.show('手机号已更新，请重新登录');
      },
    },
  });
  const busy = bind.isPending || appeal.isPending;
  function returnToAccount() {
    if (state?.afterLogin) {
      void navigate('/account', {
        replace: true,
        state: { returnToParent: true },
      });
    } else {
      goBack('/account');
    }
  }
  async function send() {
    const phone: unknown = form.getFieldValue('phone');
    if (typeof phone !== 'string' || !/^1[3-9]\d{9}$/.test(phone))
      throw new Error('请输入正确的手机号');
    await next.mutateAsync({ data: { phone } });
  }
  return (
    <FullPageTaskLayout
      hasChanges={dirty}
      visible
      routePage
      label={user?.smsRegistered ? '更换手机号' : '绑定手机号'}
      onClose={busy ? undefined : returnToAccount}
    >
      <p className="review-summary">
        当前账号 <strong>{maskPhone(user?.account)}</strong>
      </p>
      <p className="supporting-text mt-2">
        变更后需重新登录，公寓与角色保持不变。
      </p>
      <p className="meta-text">原号码无法使用时，请联系系统管理员核验身份。</p>
      <Form
        form={form}
        onValuesChange={() => setDirty(true)}
        onFinish={(data: BindPhoneDto) => {
          if (busy) return;
          if (manual) appeal.mutate({ data });
          else bind.mutate({ data });
        }}
        footer={
          <Form.Submit block color="primary" disabled={busy} loading={busy}>
            {manual ? '提交换号申诉' : '确认绑定'}
          </Form.Submit>
        }
      >
        <Form.Item
          label="当前密码"
          name="password"
          rules={[{ required: true }]}
        >
          <Input
            className="field-input"
            type="password"
            autoComplete="current-password"
          />
        </Form.Item>
        {user?.smsRegistered &&
          self.data &&
          !self.data.data.grants.includes('admin') && (
            <div className="py-3">
              <Checkbox
                checked={manual}
                onChange={(v) => {
                  setManual(v);
                  setDirty(true);
                }}
              >
                原号码不可用，申请人工核验
              </Checkbox>
              {manual && (
                <p className="supporting-text">
                  验证新号码后，请联系系统管理员。24
                  小时内核验通过才会换号，重新申请将替换旧申请。
                </p>
              )}
            </div>
          )}
        {user?.smsRegistered && !manual && (
          <SmsCodeField
            label="原手机号验证码"
            name="oldCode"
            pending={old.isPending}
            send={() => old.mutateAsync()}
          />
        )}
        <Form.Item
          label="新手机号"
          name="phone"
          rules={[
            {
              required: true,
              pattern: /^1[3-9]\d{9}$/,
              message: '请输入正确的手机号',
            },
          ]}
        >
          <Input className="field-input" type="tel" maxLength={11} />
        </Form.Item>
        <SmsCodeField
          label="新手机号验证码"
          pending={next.isPending}
          send={send}
        />
      </Form>
    </FullPageTaskLayout>
  );
}
