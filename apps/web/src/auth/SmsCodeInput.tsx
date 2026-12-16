import { useEffect, useState, type ComponentProps } from 'react';
import { Button, Input, Toast } from 'antd-mobile';
import { getErrorMessage } from '../lib/format';

export type SmsSendProps = {
  send: () => Promise<unknown>;
  pending: boolean;
};

const RESEND_SECONDS = 60;

/** 按钮和输入框共用一行，标签和校验信息不参与居中。 */
export default function SmsCodeInput({
  send,
  pending,
  ...input
}: SmsSendProps & ComponentProps<typeof Input>) {
  const [deadline, setDeadline] = useState(0);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  async function handleSend() {
    if (pending || remaining) return;
    try {
      await send();
      setDeadline(Date.now() + RESEND_SECONDS * 1000);
      setRemaining(RESEND_SECONDS);
      Toast.show('请查收验证码，10 分钟内有效');
    } catch (error) {
      Toast.show(getErrorMessage(error));
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <Input
        {...input}
        className="field-input"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="六位数字"
      />
      <Button
        type="button"
        size="small"
        fill="none"
        color="primary"
        loading={pending}
        disabled={pending || remaining > 0}
        onClick={handleSend}
      >
        {remaining ? `${remaining} 秒后重发` : '获取验证码'}
      </Button>
    </div>
  );
}
