import { FieldPair } from '../components/ui/Layout';
import { Button } from '../components/ui/Controls';
import { TextInput } from '../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  ApiError,
  authControllerRegister,
  authControllerSendRegistrationCode,
  authControllerSendAccessCode,
  authControllerSmsLogin,
  authControllerRecover,
  authControllerChangePassword,
  authControllerSendPasswordCode,
  authControllerChangePasswordBySms,
  authControllerOldCode,
  authControllerNewCode,
  authControllerBind,
} from '@rental-hub/api-client';
import Drawer from '../components/ui/Drawer';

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
  const old = mode === 'bind' && bound;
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
          await authControllerBind({
            phone,
            code,
            password: oldPassword,
            oldCode: old ? (fields.get('oldCode') as string) : undefined,
          });
          break;
      }
    },
    onSuccess: (token) => onDone(token),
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
    <Drawer title={titles[mode]} onClose={onClose}>
      <form onSubmit={save}>
        <fieldset className="stack" disabled={busy}>
          {mode === 'register' && (
            <label>
              姓名
              <TextInput
                name="username"
                maxLength={100}
                required
                pattern=".*\S.*"
              />
            </label>
          )}
          {old && (
            <>
              <Button
                variant="link"
                type="button"
                onClick={() => request(true)}
              >
                验证原手机号
              </Button>
              <label>
                原手机验证码
                <TextInput
                  name="oldCode"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{6}"
                />
              </label>
            </>
          )}
          {mode !== 'password' && (
            <>
              <label>
                {old ? '新手机号' : '手机号'}
                <TextInput
                  type="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  maxLength={11}
                  pattern="1[3-9][0-9]{9}"
                />
              </label>
              <FieldPair>
                <label>
                  短信验证码
                  <TextInput
                    name="code"
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                  />
                </label>
                <Button
                  variant="link"
                  type="button"
                  onClick={() => request(false)}
                  disabled={!/^1[3-9]\d{9}$/.test(phone)}
                >
                  发送验证码
                </Button>
              </FieldPair>
            </>
          )}
          {sms && (
            <>
              <Button
                variant="link"
                type="button"
                onClick={() => request(false)}
              >
                发送验证码
              </Button>
              <label>
                短信验证码
                <TextInput
                  name="code"
                  required
                  pattern="[0-9]{6}"
                  autoComplete="one-time-code"
                />
              </label>
            </>
          )}
          {((mode === 'password' && !sms) || mode === 'bind') && (
            <label>
              当前密码
              <TextInput
                type="password"
                name="oldPassword"
                required
                autoComplete="current-password"
              />
            </label>
          )}
          {mode !== 'login' && mode !== 'bind' && (
            <label>
              新密码
              <TextInput
                type="password"
                name="password"
                required
                minLength={8}
                maxLength={72}
                autoComplete="new-password"
                placeholder="8–72 位，含字母和数字"
              />
            </label>
          )}
          {notice && <small role="status">{notice}</small>}
          {error && (
            <small role="alert">
              {error instanceof ApiError
                ? error.message
                : '网络异常，请核对后重试'}
            </small>
          )}
          <Button type="submit">确认{titles[mode]}</Button>
        </fieldset>
      </form>
    </Drawer>
  );
}
