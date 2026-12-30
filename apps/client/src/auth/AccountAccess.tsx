import {
  ApiError,
  authControllerBind,
  authControllerAppeal,
  authControllerChangePassword,
  authControllerChangePasswordBySms,
  authControllerNewCode,
  authControllerOldCode,
  authControllerRecover,
  authControllerRegister,
  authControllerSendAccessCode,
  authControllerSendPasswordCode,
  authControllerSendRegistrationCode,
  authControllerSmsLogin,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  DrawerFooter,
  Button,
  Drawer,
  FieldStack,
  FormStack,
  Grid,
  TextInput,
  useSuccess,
} from '../components/ui';

const titles = {
  register: '注册账号',
  login: '短信登录',
  recover: '找回密码',
  password: '修改密码',
  bind: '绑定或更换手机',
};
export type AccessMode = keyof typeof titles;

/** 验证码按用途申请，改密和换绑后重新登录。敏感字段不持久化。 */
export default function AccountAccess({
  mode,
  onClose,
  onDone,
  bound,
}: {
  mode: AccessMode;
  onClose: () => void;
  onDone: (token?: string) => void;
  bound?: boolean;
}) {
  const [phone, setPhone] = useState('');
  const [notice, setNotice] = useState('');
  const sms = mode === 'password' && bound;
  const success = useSuccess();
  const [appeal, setAppeal] = useState(false);
  const changing = mode === 'bind' && bound;
  const old = changing && !appeal;
  const send = useMutation({
    gcTime: 0,
    mutationFn: (previous: boolean) =>
      sms
        ? authControllerSendPasswordCode()
        : previous
          ? authControllerOldCode()
          : mode === 'register'
            ? authControllerSendRegistrationCode({ phone })
            : mode === 'bind'
              ? authControllerNewCode({ phone })
              : authControllerSendAccessCode({
                  phone,
                  purpose: mode === 'login' ? 'login' : 'recover',
                }),
    onSuccess: (_, previous) =>
      setNotice(previous ? '验证码已发往原手机号' : '验证码已发送，请查收'),
  });
  const submit = useMutation({
    gcTime: 0,
    mutationFn: async (fields: FormData) => {
      const code = fields.get('code') as string;
      const password = fields.get('password') as string;
      const oldPassword = fields.get('oldPassword') as string;
      switch (mode) {
        case 'login':
          return (await authControllerSmsLogin({ phone, code })).data
            .accessToken;
        case 'register':
          await authControllerRegister({
            phone,
            code,
            password,
            username: (fields.get('username') as string).trim(),
          });
          break;
        case 'recover':
          await authControllerRecover({ phone, code, newPassword: password });
          break;
        case 'password':
          if (sms)
            await authControllerChangePasswordBySms({
              code,
              newPassword: password,
            });
          else
            await authControllerChangePassword({
              oldPassword,
              newPassword: password,
            });
          break;
        case 'bind':
          if (changing && appeal) {
            await authControllerAppeal({ phone, code, password: oldPassword });
            return;
          }
          await authControllerBind({
            phone,
            code,
            password: oldPassword,
            oldCode: old ? (fields.get('oldCode') as string) : undefined,
          });
          break;
      }
    },
    onSuccess: (token) => {
      if (changing && appeal) {
        success('换号申诉已提交，审核通过前仍使用原手机号');
        onClose();
      } else onDone(token);
    },
  });
  const busy = submit.isPending || send.isPending;
  const error = submit.error || send.error;
  function request(previous: boolean) {
    setNotice('');
    submit.reset();
    send.mutate(previous);
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!busy) {
      send.reset();
      setNotice('');
      submit.mutate(new FormData(e.currentTarget));
    }
  }
  return (
    <Drawer
      busy={send.isPending || submit.isPending}
      title={titles[mode]}
      onClose={onClose}
    >
      <FormStack className="" onSubmit={save}>
        <FieldStack disabled={busy}>
          {mode === 'register' && (
            <TextInput
              label="姓名"
              name="username"
              maxLength={100}
              required
              pattern=".*\S.*"
            />
          )}
          {changing && (
            <>
              <Button
                type="button"
                appearance="link"
                onClick={() => {
                  setAppeal(!appeal);
                  setNotice('');
                  send.reset();
                  submit.reset();
                }}
              >
                {appeal ? '返回原手机号验证' : '原手机号不可用，申请换号'}
              </Button>
              {appeal && (
                <small>
                  验证新手机号和当前密码后提交管理员审核。通过前仍使用原手机号。
                </small>
              )}
            </>
          )}
          {old && (
            <>
              <Button
                appearance="link"
                type="button"
                onClick={() => request(true)}
              >
                验证原手机号
              </Button>
              <TextInput
                label="原手机验证码"
                name="oldCode"
                inputMode="numeric"
                required
                pattern="[0-9]{6}"
              />
            </>
          )}
          {mode !== 'password' && (
            <>
              <TextInput
                label={changing ? '新手机号' : '手机号'}
                type="tel"
                autoComplete="tel"
                required
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setNotice('');
                  send.reset();
                  submit.reset();
                }}
                maxLength={11}
                pattern="1[3-9][0-9]{9}"
              />
              <Grid columns={2}>
                <TextInput
                  label="短信验证码"
                  name="code"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                />
                <Button
                  appearance="link"
                  type="button"
                  onClick={() => request(false)}
                  disabled={!/^1[3-9]\d{9}$/.test(phone)}
                >
                  发送验证码
                </Button>
              </Grid>
            </>
          )}
          {sms && (
            <>
              <Button
                appearance="link"
                type="button"
                onClick={() => request(false)}
              >
                发送验证码
              </Button>
              <TextInput
                label="短信验证码"
                name="code"
                required
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
              />
            </>
          )}
          {((mode === 'password' && !sms) || mode === 'bind') && (
            <TextInput
              label="当前密码"
              type="password"
              name="oldPassword"
              required
              autoComplete="current-password"
            />
          )}
          {mode !== 'login' && mode !== 'bind' && (
            <TextInput
              label="新密码"
              type="password"
              name="password"
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
              placeholder="8–72 位，含字母和数字"
            />
          )}
          {notice && <small role="status">{notice}</small>}
          {error && (
            <small role="alert">
              {error instanceof ApiError
                ? error.message
                : '网络异常，请核对后重试'}
            </small>
          )}
          {send.isError && (
            <small>
              {mode === 'login'
                ? '可关闭此页，改用账号和密码登录。'
                : mode === 'register'
                  ? '请核对手机号后重试，已有账号可直接使用密码登录。'
                  : '请稍后重试。若原手机号已无法使用，请联系管理员核对账号。'}
            </small>
          )}
          <DrawerFooter>
            <Button type="submit">
              {appeal ? '提交换号申诉' : '确认' + titles[mode]}
            </Button>
          </DrawerFooter>
        </FieldStack>
      </FormStack>
    </Drawer>
  );
}
