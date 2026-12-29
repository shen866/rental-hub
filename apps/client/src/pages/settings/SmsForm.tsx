import { useState } from 'react';
import {
  smsSettingsControllerSave,
  type SmsSettingsDto,
} from '@rental-hub/api-client';
import {
  Choice,
  Disclosure,
  FieldStack,
  FormItem,
  TextInput,
} from '../../components/ui';
import { read } from '../../lib/read';
import { Submit } from '../access/Submit';

export function SmsForm({
  settings: d,
  saved,
}: {
  settings: SmsSettingsDto;
  saved: () => void;
}) {
  const [enabled, setEnabled] = useState(d.enabled);
  const [expanded, expand] = useState(d.enabled);
  const [provider, select] = useState(d.provider);
  const [method, setMethod] = useState(d.method);
  const custom = provider === 'custom';
  return (
    <Submit
      footer
      label="保存短信设置"
      done={saved}
      confirm={
        (enabled ? '保存短信设置' : '关闭短信服务并保存设置') +
        '后，已发送的验证码将失效。确认继续？'
      }
      save={(f) =>
        smsSettingsControllerSave({
          enabled,
          provider,
          secret: read(f, 'secret') || undefined,
          url: custom ? read(f, 'url') : d.url,
          method: custom ? method : d.method,
          header: custom ? read(f, 'header') : d.header,
          params: custom ? read(f, 'params') : d.params,
          successPath: custom ? read(f, 'successPath') : d.successPath,
          successValue: custom ? read(f, 'successValue') : d.successValue,
        })
      }
    >
      <TextInput
        type="checkbox"
        label="启用短信"
        checked={enabled}
        onChange={(e) => {
          setEnabled(e.target.checked);
          if (e.target.checked) expand(true);
        }}
      />
      <Disclosure
        card
        summary="服务商与接口配置"
        open={expanded}
        onToggle={(e) => expand(e.currentTarget.open)}
      >
        <FieldStack>
          <FormItem label="服务商">
            <Choice
              label="服务商"
              value={provider}
              onChange={(v) => {
                if (v === 'custom' || v === 'spug') select(v);
              }}
              options={[
                { value: 'spug', label: 'Spug' },
                { value: 'custom', label: '自定义' },
              ]}
            />
          </FormItem>
          {custom ? (
            <TextInput
              label="HTTPS 接口地址"
              name="url"
              required
              maxLength={512}
              defaultValue={d.provider === 'custom' ? d.url : ''}
            />
          ) : (
            <small>使用 Spug 固定接口与参数映射，只需填写模板编码。</small>
          )}
          <TextInput
            key={provider}
            label={custom ? '接口密钥' : '模板编码'}
            type="password"
            name="secret"
            autoComplete="new-password"
            maxLength={512}
            required={!custom && !(d.provider === provider && d.hasSecret)}
          />
          {d.hasSecret && d.provider === provider && (
            <small>服务商、地址和密钥请求头均未改变时，留空保留原凭证。</small>
          )}
          {custom && (
            <Disclosure summary="高级参数">
              <FieldStack>
                <FormItem label="请求方式">
                  <Choice
                    label="请求方式"
                    name="method"
                    value={method}
                    onChange={(v) => {
                      if (v === 'GET' || v === 'FORM' || v === 'JSON')
                        setMethod(v);
                    }}
                    options={['GET', 'FORM', 'JSON'].map((value) => ({
                      value,
                      label: value,
                    }))}
                  />
                </FormItem>
                <TextInput
                  label="密钥请求头"
                  name="header"
                  defaultValue={d.header}
                  maxLength={64}
                />
                <TextInput
                  label="参数映射 JSON"
                  multiline
                  rows={4}
                  name="params"
                  required
                  defaultValue={d.params}
                  maxLength={4096}
                />
                <small>
                  {
                    '映射需包含 {phone} 和 {code}，可使用 {minutes} 与 {secret}。'
                  }
                </small>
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
              </FieldStack>
            </Disclosure>
          )}
        </FieldStack>
      </Disclosure>
    </Submit>
  );
}
