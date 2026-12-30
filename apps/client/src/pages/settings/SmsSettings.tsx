import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { useState } from 'react';
import {
  Card,
  Disclosure,
  FieldStack,
  TextInput,
  LoadingState,
} from '../../components/ui';
import { read } from '../../lib/read';
import { SmsForm } from './SmsForm';
import { Submit } from '../access/Submit';

/** 凭证只写，测试使用已保存配置且需显式确认。 */
export function SmsSettings() {
  const q = api.useSmsSettingsControllerSettings();
  const [version, reset] = useState(0);
  const d = q.data?.data;
  if (!d)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在读取短信设置…</LoadingState>
    );
  return (
    <FieldStack>
      <Card stack>
        <strong>短信服务 · {d.enabled ? '已启用' : '未启用'}</strong>
        <small>
          {d.provider === 'spug' ? 'Spug' : '自定义接口'} ·{' '}
          {d.hasSecret ? '已配置凭证' : '未配置凭证'}
          {d.fromEnvironment ? ' · 环境配置' : ''}
        </small>
        <small>
          {d.enabled
            ? '登录、注册及账号验证使用已保存的配置。'
            : '短信验证暂不可用，仍可使用密码登录。'}
        </small>
      </Card>
      <SmsForm key={version} settings={d} saved={() => reset((v) => v + 1)} />
      {(d.hasSecret || d.fromEnvironment || d.enabled) && (
        <Disclosure card summary="测试已保存的配置">
          <Submit
            label="发送测试短信"
            confirm="使用已保存配置发送真实短信？"
            save={(f) =>
              api.smsSettingsControllerTest({ phone: read(f, 'phone') })
            }
          >
            <TextInput
              label="接收手机号"
              name="phone"
              type="tel"
              pattern="1[3-9][0-9]{9}"
              maxLength={11}
              required
            />
          </Submit>
        </Disclosure>
      )}
    </FieldStack>
  );
}
