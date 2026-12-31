import { useState } from 'react';
import * as api from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  Choice,
  FieldStack,
  FormItem,
  TextInput,
  Toggle,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';
export function FeatureSettings({
  feature,
  data,
  edit,
  configure,
}: {
  feature: 'assistant' | 'import';
  data: api.ImportModelListDto;
  edit: boolean;
  configure: () => void;
}) {
  const { models } = data;
  const assistant = feature === 'assistant';
  const policy = assistant ? data.assistant : data.policy;
  const save = assistant
    ? api.importModelControllerAssistant
    : api.importModelControllerPolicy;
  const client = useQueryClient();
  const [enabled, toggle] = useState(policy.enabled);
  const current = models.find((m) => m.isDefault);
  const title = (m: api.ImportModelViewDto) =>
    (m.name || m.model) +
    ' · ' +
    data.services.find((s) => s.id === m.serviceId)?.name;
  return (
    <Submit
      footer
      preserveDraft
      disabled={!edit || !models.length}
      label={assistant ? '保存助手设置' : '保存导入设置'}
      confirm={
        enabled
          ? assistant
            ? '启用后，所选模型可接收查询主题、可用功能和执行状态，不接收提问原文或经营数字。确认保存？'
            : '启用后，智能识别可向所选模型发送表头业务词和坐标。确认保存？'
          : undefined
      }
      save={async (f) => {
        const result = await save({
          enabled,
          modelId: Number(read(f, 'modelId')) || undefined,
          timeoutSeconds: Number(read(f, 'timeoutSeconds')),
          maxCalls: Number(read(f, 'maxCalls')),
        });
        client.setQueryData(api.getImportModelControllerGetQueryKey(), result);
      }}
    >
      <Card stack>
        <Toggle
          checked={enabled}
          disabled={!edit || !current}
          label="启用 AI 辅助"
          onChange={toggle}
          className="tw:w-full tw:flex-row-reverse tw:justify-between tw:px-0 tw:font-semibold"
        />
        <small>
          {!current
            ? edit
              ? '请先添加模型。'
              : '请联系管理员添加模型。'
            : enabled
              ? assistant
                ? '小栖 AI 可查询待收账款、空房和今日待办，生成经营简报。仅向模型发送本轮和近期查询主题、可用功能及执行状态。'
                : '本地识别后，按需向模型请求字段匹配建议。导入前仍需人工复核。'
              : assistant
                ? '关闭后仅保留本地快捷查询，不向模型发送数据。'
                : '仅使用本地识别与历史模板，不调用外部模型。'}
        </small>
        {!current && edit && (
          <Button appearance="link" onClick={configure}>
            前往模型配置
          </Button>
        )}
      </Card>
      <Card stack>
        <h3>{assistant ? '助手模型' : '导入模型'}</h3>
        <FieldStack disabled={!edit || !current}>
          <FormItem label="选用模型">
            <Choice
              label="选用模型"
              name="modelId"
              defaultValue={String(policy.modelId ?? '')}
              options={[
                {
                  value: '',
                  label: current ? '默认模型 · ' + title(current) : '暂无模型',
                },
                ...models.map((m) => ({
                  value: String(m.id),
                  label: title(m),
                })),
              ]}
            />
          </FormItem>
          <TextInput
            name="maxCalls"
            type="number"
            label={
              assistant ? '每次提问最多调用（次）' : '每次导入最多调用（次）'
            }
            required
            min={1}
            max={3}
            defaultValue={policy.maxCalls}
          />
          <TextInput
            name="timeoutSeconds"
            type="number"
            label="总等待时长（秒）"
            required
            min={2}
            max={60}
            defaultValue={policy.timeoutSeconds}
          />
        </FieldStack>
      </Card>
    </Submit>
  );
}
