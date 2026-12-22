import { useState } from 'react';
import * as api from '@rental-hub/api-client';
import { Choice, Disclosure, TextInput } from '../../components/ui';
import { read } from '../../lib/operations';
import { Submit } from '../access/Submit';

/** 配置表单和连接测试共享协议字段，测试不会保存更改。 */
function options(f: FormData, id?: number): api.SaveImportModelDto {
  return {
    id,
    name: read(f, 'name'),
    format: read(f, 'format') as api.SaveImportModelDto['format'],
    url: read(f, 'url'),
    model: read(f, 'model'),
    apiKey: read(f, 'apiKey') || undefined,
    clearKey: f.has('clearKey'),
    manual: f.has('manual'),
    requestTemplate: read(f, 'requestTemplate') || undefined,
    responsePath: read(f, 'responsePath') || undefined,
    keyHeader: read(f, 'keyHeader') || undefined,
    contextWindow: Number(read(f, 'contextWindow')),
    maxOutputTokens: Number(read(f, 'maxOutputTokens')),
    timeoutSeconds: Number(read(f, 'timeoutSeconds')),
    maxCalls: Number(read(f, 'maxCalls')),
  };
}
/** 只有显式选择测试时才请求外部服务。 */
export function ModelForm({
  d,
  probe,
}: {
  d?: api.ImportModelViewDto;
  probe: boolean;
}) {
  const [testing, setTesting] = useState(false);
  return (
    <Submit
      confirm={
        testing ? '仅测试连接，将向该地址发起真实请求。确认？' : undefined
      }
      label={testing ? '测试连接' : '保存模型'}
      save={async (f) => {
        const v = options(f, d?.id);
        if (f.has('probe')) {
          if (!(await api.importModelControllerProbe(v)).data.success)
            throw Error('模型连接失败');
          return;
        }
        return api.importModelControllerSave(v);
      }}
    >
      <TextInput label="名称" name="name" defaultValue={d?.name} />
      <Choice
        label="协议"
        name="format"
        defaultValue={d?.format ?? 'chat'}
        options={[
          ...['chat', 'responses', 'anthropic', 'gemini', 'custom'].map(
            (m) => ({ value: m, label: m }),
          ),
        ]}
      />
      <TextInput label="HTTPS 接口" name="url" defaultValue={d?.url} required />
      <TextInput
        label="模型 ID"
        name="model"
        defaultValue={d?.model}
        required
      />
      <TextInput
        label={d?.hasKey ? '密钥 · 留空保留' : '密钥'}
        type="password"
        name="apiKey"
        autoComplete="new-password"
      />
      {d?.hasKey && (
        <TextInput name="clearKey" label="清除已有密钥" type="checkbox" />
      )}
      <TextInput
        type="number"
        label="上下文长度"
        name="contextWindow"
        defaultValue={d?.contextWindow ?? 32768}
        required
      />
      <TextInput
        type="number"
        label="输出上限"
        name="maxOutputTokens"
        defaultValue={d?.maxOutputTokens ?? 4096}
        required
      />
      <TextInput
        type="number"
        label="超时秒数"
        name="timeoutSeconds"
        defaultValue={d?.timeoutSeconds ?? 30}
        required
      />
      <TextInput
        type="number"
        label="调用次数上限"
        name="maxCalls"
        defaultValue={d?.maxCalls ?? 1}
        required
      />
      <Disclosure summary="自定义请求">
        <TextInput
          type="checkbox"
          label="手动配置"
          name="manual"
          defaultChecked={d?.manual}
        />
        <TextInput
          label="请求模板"
          multiline
          name="requestTemplate"
          defaultValue={d?.requestTemplate}
        />
        <TextInput
          label="响应路径"
          name="responsePath"
          defaultValue={d?.responsePath}
        />
        <TextInput
          label="密钥请求头"
          name="keyHeader"
          defaultValue={d?.keyHeader}
        />
      </Disclosure>
      {probe && (
        <TextInput
          type="checkbox"
          name="probe"
          checked={testing}
          onChange={(e) => setTesting(e.target.checked)}
          label="仅测试连接，不保存"
        />
      )}
    </Submit>
  );
}
