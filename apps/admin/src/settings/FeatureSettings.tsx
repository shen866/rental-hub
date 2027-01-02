import type * as api from '@rental-hub/api-client';
import {
  Button,
  SettingGroup,
  Choice,
  FieldStack,
  PreferenceNumber,
  SettingToggle,
} from '@rental-hub/ui';
import { useFeaturePolicy } from './useFeaturePolicy';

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
  const { policy, change, failed } = useFeaturePolicy(assistant, data);
  const { enabled } = policy;
  const current = models.find((m) => m.isDefault);
  const title = (m: api.ImportModelViewDto) =>
    (m.name || m.model) +
    ' · ' +
    data.services.find((s) => s.id === m.serviceId)?.name;
  const disabled = !edit || !current;
  return (
    <FieldStack>
      {failed && (
        <p role="alert" className="tw:text-error-fg">
          设置保存失败，已恢复原值
        </p>
      )}
      <SettingGroup title="功能开关">
        <SettingToggle
          checked={enabled}
          disabled={disabled}
          label="启用 AI 辅助"
          onChange={(enabled) => void change({ enabled })}
          description={
            !current
              ? edit
                ? '请先添加模型。'
                : '请联系管理员添加模型。'
              : enabled
                ? assistant
                  ? '小栖 AI 可查询待收账款、空房和今日待办，生成经营简报。仅向模型发送本轮和近期查询主题、可用功能及执行状态。'
                  : '本地识别后，按需向模型请求字段匹配建议。导入前仍需人工复核。'
                : assistant
                  ? '关闭后仅保留本地快捷查询，不向模型发送数据。'
                  : '仅使用本地识别与历史模板，不调用外部模型。'
          }
        />
        {!current && edit && (
          <Button appearance="link" onClick={configure}>
            前往模型配置
          </Button>
        )}
      </SettingGroup>
      <SettingGroup title={assistant ? '助手模型' : '导入模型'}>
        <Choice
          label="选用模型"
          name="modelId"
          disabled={disabled}
          onChange={(v) => void change({ modelId: Number(v) || undefined })}
          value={String(policy.modelId ?? '')}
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
      </SettingGroup>
      <SettingGroup title="调用限制" flush>
        <PreferenceNumber
          disabled={disabled}
          name="maxCalls"
          label={assistant ? '每次提问最多调用' : '每次导入最多调用'}
          unit="次"
          min={1}
          max={3}
          value={policy.maxCalls}
          onSave={(maxCalls) => void change({ maxCalls })}
        />
        <PreferenceNumber
          disabled={disabled}
          name="timeoutSeconds"
          label="总等待时长"
          unit="秒"
          min={2}
          max={60}
          value={policy.timeoutSeconds}
          onSave={(timeoutSeconds) => void change({ timeoutSeconds })}
        />
      </SettingGroup>
    </FieldStack>
  );
}
