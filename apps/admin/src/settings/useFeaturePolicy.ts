import * as api from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useConfirmation, useDrawerBusy, useFeedback } from '@rental-hub/ui';
import { useState } from 'react';

type Change = Partial<api.AiImportPolicyDto>;
export function useFeaturePolicy(
  assistant: boolean,
  data: api.ImportModelListDto,
) {
  const client = useQueryClient();
  const key = api.getImportModelControllerGetQueryKey();
  const field = assistant ? 'assistant' : 'policy';
  const ask = useConfirmation();
  const feedback = useFeedback();
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<Change[]>([]);
  // 两种策略返回同一份模型列表，按顺序更新，避免较早的响应覆盖新设置。
  const save = useMutation({
    scope: { id: 'ai-feature-policy' },
    retry: false,
    onMutate: (change: Change) => {
      setFailed(false);
      setPending((items) => [...items, change]);
    },
    mutationFn: async (change: Change) => {
      await client.cancelQueries({ queryKey: key });
      const current =
        client.getQueryData<api.importModelControllerGetResponse>(key)?.data[
          field
        ];
      if (!current) throw Error('请重新读取 AI 功能');
      const update = assistant
        ? api.importModelControllerAssistant
        : api.importModelControllerPolicy;
      return update({ ...current, ...change });
    },
    onSuccess: async (result, change) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, result);
      if ('enabled' in change)
        feedback(assistant ? '保存助手设置成功' : '保存导入设置成功');
    },
    onError: () => setFailed(true),
    onSettled: (_, __, change) =>
      setPending((items) => items.filter((item) => item !== change)),
  });
  useDrawerBusy(pending.length > 0);
  const policy = pending.reduce<api.AiImportPolicyDto>(
    (value, change) => ({ ...value, ...change }),
    data[field],
  );
  async function change(patch: Change) {
    if (
      patch.enabled ||
      ('modelId' in patch && (policy.enabled || data[field].enabled))
    ) {
      const ok = await ask(
        assistant
          ? '所选模型可接收查询主题、可用功能和执行状态，不接收提问原文或经营数字。确认保存？'
          : '智能识别可向所选模型发送表头业务词和坐标。确认保存？',
      );
      if (!ok) return;
    }
    save.mutate(patch);
  }
  return { policy, change, failed };
}
