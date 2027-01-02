import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import * as api from '@rental-hub/api-client';
import {
  Button,
  Drawer,
  Choice,
  FormItem,
  TextInput,
  SettingNumber,
  SettingGroup,
  useConfirmation,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import Notice from '@rental-hub/frontend/Notice';
import { Submit } from '@rental-hub/frontend/Submit';
import { read } from '@rental-hub/frontend/read';

export const modelSpec = (m: api.ImportModelViewDto): api.SaveAiModelDto => ({
  id: m.id,
  serviceId: m.serviceId,
  name: m.name,
  model: m.model,
  contextWindow: m.contextWindow,
  maxOutputTokens: m.maxOutputTokens,
});
export function ModelForm({
  model,
  service,
  probe,
  close,
}: {
  model?: api.ImportModelViewDto;
  service: api.AiServiceViewDto;
  probe: boolean;
  close: () => void;
}) {
  const [code, setCode] = useState(model?.model ?? '');
  const [context, setContext] = useState(String(model?.contextWindow ?? 32768));
  const [output, setOutput] = useState(String(model?.maxOutputTokens ?? 4096));
  const ask = useConfirmation(),
    success = useSuccess();
  const catalog = useMutation({
    mutationFn: (s: api.AiServiceViewDto) =>
      api.importModelControllerCatalog({ url: s.url, serviceId: s.id }),
    retry: false,
  });
  const test = useMutation({
    mutationFn: async (input: api.SaveAiModelDto) => {
      if (!(await api.importModelControllerProbeModel(input)).data.success)
        throw Error('模型连接失败');
    },
    onSuccess: () => success('测试连接成功'),
    retry: false,
  });
  const busy = catalog.isPending || test.isPending;
  useDrawerBusy(busy);
  const models = catalog.data?.data.models;
  const draft = {
    id: model?.id,
    serviceId: service.id,
    model: code.trim(),
    contextWindow: Number(context),
    maxOutputTokens: Number(output),
  };
  return (
    <Drawer
      size="large"
      grouped
      title={model ? '编辑模型' : '添加模型'}
      onClose={close}
    >
      <Submit
        footer
        disabled={busy}
        label="保存模型"
        done={close}
        save={(f) =>
          api.importModelControllerSaveModel({
            ...draft,
            name: read(f, 'name'),
          })
        }
      >
        <SettingGroup stack title="模型信息">
          <div className="tw:flex tw:items-center tw:justify-between tw:gap-sm">
            <div className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
              <small>服务商</small>
              <h3>{service.name}</h3>
            </div>
            {probe && service.supportsCatalog && (
              <Button
                disabled={busy}
                appearance="soft"
                icon="Loop"
                onClick={() =>
                  void ask('向「' + service.name + '」请求可用模型列表？').then(
                    (ok) => {
                      if (ok) catalog.mutate(service);
                    },
                  )
                }
              >
                {catalog.isPending ? '正在获取…' : '获取模型列表'}
              </Button>
            )}
          </div>
          {catalog.error && <Notice error={catalog.error} />}
          {models &&
            (models.length ? (
              <FormItem label="可用模型">
                <Choice
                  label="可用模型"
                  value={models.some((m) => m.id === code) ? code : ''}
                  options={[
                    { label: '手动填写', value: '' },
                    ...models.map((m) => ({ label: m.id, value: m.id })),
                  ]}
                  onChange={(v) => {
                    const selected = models.find((m) => m.id === v);
                    setCode(v);
                    setContext(String(selected?.contextWindow ?? 32768));
                    setOutput(
                      String(
                        Math.min(
                          selected?.maxOutputTokens ?? 4096,
                          (selected?.contextWindow ?? 32768) - 1024,
                        ),
                      ),
                    );
                  }}
                />
              </FormItem>
            ) : (
              <small>未获取到可用模型，请手动填写模型 ID。</small>
            ))}
          <TextInput
            name="model"
            label="模型 ID"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <TextInput
            name="name"
            label="显示名称"
            maxLength={60}
            defaultValue={model?.name}
            placeholder="留空显示模型 ID"
          />
        </SettingGroup>
        <SettingGroup title="模型容量" flush>
          <SettingNumber
            name="contextWindow"
            label="上下文长度"
            unit="tokens"
            required
            min={2048}
            max={4000000}
            value={context}
            onChange={(e) => setContext(e.target.value)}
          />
          <SettingNumber
            name="maxOutputTokens"
            label="输出上限"
            unit="tokens"
            min={128}
            max={Number(context) - 1024}
            required
            value={output}
            onChange={(e) => setOutput(e.target.value)}
          />
        </SettingGroup>
        {probe && (
          <Button
            appearance="soft"
            disabled={busy || !code.trim()}
            onClick={() =>
              void ask(
                '使用当前参数发送固定测试文本，不保存配置。确认测试？',
              ).then((ok) => {
                if (ok) test.mutate(draft);
              })
            }
          >
            {test.isPending ? '正在测试…' : '测试连接'}
          </Button>
        )}
        {test.error && <Notice error={test.error} />}
      </Submit>
    </Drawer>
  );
}
