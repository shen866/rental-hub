import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Choice, FieldStack, TextInput } from '../../components/ui';
import { read } from '../../lib/read';
import { Submit } from '../access/Submit';

/** 凭证只写，测试使用已保存配置且需显式确认。 */
export function SmsSettings() {
  const q = api.useSmsSettingsControllerSettings();
  const d = q.data?.data;
  if (!d)
    return (
      <Notice
        error={q.error}
        message={q.error ? undefined : '正在读取短信设置…'}
      />
    );
  return (
    <FieldStack>
      <Submit
        footer
        label="保存短信设置"
        save={(f) =>
          api.smsSettingsControllerSave({
            enabled: f.has('enabled'),
            provider: read(f, 'provider') as api.SaveSmsSettingsDto['provider'],
            method: read(f, 'method') as api.SaveSmsSettingsDto['method'],
            url: read(f, 'url'),
            secret: read(f, 'secret') || undefined,
            params: read(f, 'params'),
            header: read(f, 'header'),
            successPath: read(f, 'successPath'),
            successValue: read(f, 'successValue'),
          })
        }
      >
        <TextInput
          type="checkbox"
          name="enabled"
          label="启用短信"
          defaultChecked={d.enabled}
        />
        <Choice
          label="服务商"
          name="provider"
          defaultValue={d.provider}
          options={[
            { value: 'spug', label: 'Spug' },
            { value: 'custom', label: '自定义' },
          ]}
        />
        <TextInput label="接口地址" name="url" defaultValue={d.url} />
        <Choice
          label="请求方式"
          name="method"
          defaultValue={d.method}
          options={[
            ...['GET', 'FORM', 'JSON'].map((m) => ({ value: m, label: m })),
          ]}
        />
        <TextInput
          label={
            d.hasSecret ? '模板编码或密钥 · 同接口留空保留' : '模板编码或密钥'
          }
          type="password"
          name="secret"
          autoComplete="new-password"
        />
        <TextInput label="密钥请求头" name="header" defaultValue={d.header} />
        <TextInput
          label="参数映射 JSON"
          multiline
          name="params"
          defaultValue={d.params}
        />
        <TextInput
          label="成功字段"
          name="successPath"
          defaultValue={d.successPath}
          required
        />
        <TextInput
          label="成功值"
          name="successValue"
          defaultValue={d.successValue}
          required
        />
      </Submit>
      {d.enabled && (
        <Submit
          label="发送测试短信"
          confirm="使用已保存配置发送真实短信？"
          save={(f) =>
            api.smsSettingsControllerTest({ phone: read(f, 'phone') })
          }
        >
          <TextInput label="接收手机号" name="phone" required />
        </Submit>
      )}
    </FieldStack>
  );
}
