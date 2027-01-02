import { useState } from 'react';
import * as api from '@rental-hub/api-client';
import {
  Button,
  SettingGroup,
  Drawer,
  Choice,
  FormItem,
  TextInput,
  SecretInput,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';

export const protocols = {
  chat: 'Chat Completions',
  responses: 'Responses',
  anthropic: 'Anthropic Messages',
  gemini: 'Gemini',
  custom: '自定义 JSON',
};
const presets = [
  ['DeepSeek', 'https://api.deepseek.com/chat/completions', 'chat'],
  ['OpenAI', 'https://api.openai.com/v1/responses', 'responses'],
  ['MiniMax', 'https://api.minimax.cn/v1/chat/completions', 'chat'],
  ['智谱 AI', 'https://open.bigmodel.cn/api/paas/v4/chat/completions', 'chat'],
  ['小米 MiMo', 'https://api.xiaomimimo.com/v1/chat/completions', 'chat'],
] as const;

export function ModelServiceForm({
  service,
  used,
  close,
}: {
  service?: api.AiServiceViewDto;
  used: number;
  close: () => void;
}) {
  const [format, setFormat] = useState<api.SaveAiServiceDto['format']>(
    service?.format ?? 'chat',
  );
  const [name, setName] = useState(service?.name ?? '');
  const [url, setUrl] = useState(service?.url ?? '');
  const [picker, pick] = useState(false);
  return (
    <Drawer
      size="large"
      grouped
      title={service ? '编辑服务商' : '添加服务商'}
      onClose={close}
    >
      <Submit
        footer
        label="保存服务商"
        done={close}
        confirm={
          used
            ? '该服务商关联 ' +
              used +
              ' 个模型，修改会影响所有关联模型。确认保存？'
            : undefined
        }
        save={(f) =>
          api.importModelControllerSaveService({
            id: service?.id,
            name: name.trim(),
            format,
            url: url.trim(),
            apiKey: read(f, 'apiKey') || undefined,
            clearKey: f.has('clearKey'),
            ...(format === 'custom'
              ? {
                  requestTemplate: read(f, 'requestTemplate'),
                  responsePath: read(f, 'responsePath'),
                  keyHeader: read(f, 'keyHeader'),
                }
              : {}),
          })
        }
      >
        <SettingGroup
          stack
          title="服务连接"
          action={
            <Button appearance="link" icon="Layers" onClick={() => pick(true)}>
              选择预设
            </Button>
          }
        >
          <TextInput
            label="服务商名称"
            name="name"
            required
            maxLength={180}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如，内部推理服务"
          />
          <FormItem label="接口协议">
            <Choice
              label="接口协议"
              options={Object.entries(protocols).map(([value, label]) => ({
                value,
                label,
              }))}
              value={format}
              onChange={(v) => setFormat(v as typeof format)}
            />
          </FormItem>
          <TextInput
            label="完整接口地址"
            name="url"
            placeholder="https://"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </SettingGroup>
        <SettingGroup title="接口凭证" stack>
          <SecretInput
            name="apiKey"
            label={service?.hasKey ? 'API 密钥 · 留空保留原密钥' : 'API 密钥'}
          />
          {service?.hasKey && (
            <TextInput
              type="checkbox"
              name="clearKey"
              label="清除已保存的密钥"
            />
          )}
          <small>
            同一服务商下的模型共用接口和密钥。更换地址或协议时，请重新填写或清除密钥。
          </small>
        </SettingGroup>
        {format === 'custom' && (
          <SettingGroup title="自定义协议" stack>
            <TextInput
              name="keyHeader"
              label="密钥请求头"
              defaultValue={service?.keyHeader ?? 'Authorization'}
              required
            />
            <TextInput
              name="requestTemplate"
              label="请求模板"
              multiline
              required
              defaultValue={
                service?.requestTemplate ??
                '{"model":"{{model}}","prompt":"{{prompt}}"}'
              }
            />
            <TextInput
              name="responsePath"
              label="响应路径"
              required
              defaultValue={service?.responsePath ?? '$'}
            />
          </SettingGroup>
        )}{' '}
      </Submit>
      {picker && (
        <Drawer title="选择预设" onClose={() => pick(false)}>
          {presets.map(([label, address, protocol]) => (
            <Button
              key={label}
              appearance="plain"
              className="tw:block tw:w-full tw:py-md tw:divider-b tw:text-left"
              onClick={() => {
                setName(label);
                setUrl(address);
                setFormat(protocol);
                pick(false);
              }}
            >
              <strong className="tw:block">{label}</strong>
              <small>
                {new URL(address).hostname} · {protocols[protocol]}
              </small>
            </Button>
          ))}
        </Drawer>
      )}
    </Drawer>
  );
}
