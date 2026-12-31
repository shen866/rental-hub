import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as api from '@rental-hub/api-client';
import Notice from '@rental-hub/frontend/Notice';
import {
  Button,
  Card,
  FieldStack,
  LoadingState,
  Tag,
  useConfirmation,
  useSuccess,
} from '@rental-hub/ui';
import { ModelForm, modelSpec } from './ModelForm';
import { ModelServiceForm, protocols } from './ModelServiceForm';

type Task =
  | { kind: 'service'; service?: api.AiServiceViewDto }
  | {
      kind: 'model';
      service: api.AiServiceViewDto;
      model?: api.ImportModelViewDto;
    };

export default function Models({
  can,
}: {
  can: (permission: string) => boolean;
}) {
  const query = api.useImportModelControllerGet();
  const [task, open] = useState<Task>();
  const close = () => open(undefined);
  const ask = useConfirmation(),
    success = useSuccess(),
    client = useQueryClient();
  const edit = can('modelEdit'),
    probe = can('modelProbe');
  const action = useMutation({
    mutationFn: async ({
      run,
    }: {
      run: () => Promise<unknown>;
      test?: boolean;
    }) => {
      await run();
    },
    retry: false,
    onSuccess: async (_, v) => {
      if (!v.test)
        await client.invalidateQueries({
          queryKey: api.getImportModelControllerGetQueryKey(),
        });
      success(v.test ? '测试连接成功' : '模型设置已更新');
    },
  });

  const data = query.data?.data;
  if (query.error || !data)
    return query.error ? (
      <Notice
        error={query.error}
        retry={() => void query.refetch()}
        busy={query.isFetching}
      />
    ) : (
      <LoadingState>正在读取模型…</LoadingState>
    );
  const { models, services, policy, assistant } = data;
  const chosen = models.find((m) =>
    policy.modelId ? m.id === policy.modelId : m.isDefault,
  );
  const assistantModel =
    assistant.modelId ?? models.find((m) => m.isDefault)?.id;
  const perform = (
    message: string,
    run: () => Promise<unknown>,
    test = false,
  ): void =>
    void ask(message).then((ok) => {
      if (ok) action.mutate({ run, test });
    });
  return (
    <>
      <FieldStack disabled={action.isPending}>
        <div className="tw:flex tw:items-center tw:justify-between tw:gap-sm">
          <span className="tw:text-label tw:text-secondary">
            {services.length} 个服务商 · {models.length} 个模型
          </span>
          {edit && (
            <Button
              size="compact"
              icon="Add"
              onClick={() => open({ kind: 'service' })}
            >
              添加服务商
            </Button>
          )}
        </div>
        {action.error && <Notice error={action.error} />}
        {!services.length && (
          <Card stack>
            <strong>暂无服务商</strong>
            <p>
              {edit
                ? '先填写服务商的接口和密钥，再在服务商下添加模型。'
                : '请联系管理员配置服务商。'}
            </p>
          </Card>
        )}
        {services.map((service) => {
          const children = models.filter((m) => m.serviceId === service.id);
          return (
            <Card key={service.id} flush>
              <div className="tw:flex tw:items-center tw:gap-sm tw:py-md">
                <div className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
                  <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-sm">
                    <h2 className="tw:text-subtitle">{service.name}</h2>
                    <span className="tw:text-caption tw:text-secondary">
                      {service.hasKey ? '已配置密钥' : '无密钥'}
                    </span>
                  </div>
                  <small className="tw:block tw:mt-xs">
                    {protocols[service.format]} ·{' '}
                    {edit ? new URL(service.url).host : service.url}
                  </small>
                </div>
                {edit && (
                  <Button
                    appearance="plain"
                    label="编辑服务商"
                    className="tw:w-hit tw:min-h-hit tw:text-secondary"
                    icon="Set"
                    onClick={() => open({ kind: 'service', service })}
                  />
                )}
              </div>
              {!children.length && (
                <div className="tw:flex tw:items-center tw:justify-between tw:gap-sm">
                  <small>此服务商还没有模型。</small>
                  {edit && (
                    <Button
                      appearance="link"
                      className="tw:text-error-fg"
                      onClick={() =>
                        perform(
                          '删除服务商「' + service.name + '」和已保存的密钥？',
                          () =>
                            api.importModelControllerRemoveService(service.id),
                        )
                      }
                    >
                      删除服务商
                    </Button>
                  )}
                </div>
              )}
              {children.map((m) => {
                const name = m.name || m.model;
                const assistantUsed =
                  assistant.enabled && assistantModel === m.id;
                const inUse = policy.enabled && chosen?.id === m.id;
                return (
                  <div
                    key={m.id}
                    className="tw:min-w-0 tw:divider-t tw:py-md tw:panel:flex tw:panel:items-center tw:panel:gap-md"
                  >
                    <div className="tw:min-w-0 tw:flex-1">
                      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-sm">
                        <strong className="tw:text-label tw:wrap-anywhere">
                          {name}
                        </strong>
                        {inUse && (
                          <Tag compact tone="success">
                            智能导入
                          </Tag>
                        )}
                        {assistantUsed && (
                          <Tag compact tone="success">
                            智能助手
                          </Tag>
                        )}
                        {m.isDefault && (
                          <Tag compact tone="info">
                            默认
                          </Tag>
                        )}
                      </div>
                      {m.name && m.name !== m.model && (
                        <small className="tw:block tw:mt-xs tw:wrap-anywhere">
                          {m.model}
                        </small>
                      )}
                      {!edit && (
                        <small className="tw:block tw:mt-xs">
                          上下文 {m.contextWindow.toLocaleString()} · 输出上限{' '}
                          {m.maxOutputTokens.toLocaleString()}
                        </small>
                      )}
                    </div>
                    {(edit || probe) && (
                      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-x-md tw:max-narrow:gap-x-sm tw:max-panel:mt-xs tw:[&>button]:px-0">
                        {edit && !m.isDefault && (
                          <Button
                            className="tw:max-panel:order-1"
                            appearance="link"
                            onClick={() =>
                              perform(
                                '将「' +
                                  name +
                                  '」设为默认模型？' +
                                  (policy.enabled && !policy.modelId
                                    ? '后续导入将使用此模型。'
                                    : '') +
                                  (assistant.enabled && !assistant.modelId
                                    ? '智能助手将使用此模型。'
                                    : ''),
                                () => api.importModelControllerSelect(m.id),
                              )
                            }
                          >
                            设为默认
                          </Button>
                        )}
                        {probe && (
                          <Button
                            appearance="link"
                            onClick={() =>
                              perform(
                                '向「' + name + '」发送固定测试文本？',
                                async () => {
                                  if (
                                    !(
                                      await api.importModelControllerProbeModel(
                                        modelSpec(m),
                                      )
                                    ).data.success
                                  )
                                    throw Error('测试失败');
                                },
                                true,
                              )
                            }
                          >
                            测试连接
                          </Button>
                        )}
                        {edit && (
                          <>
                            <Button
                              appearance="link"
                              onClick={() =>
                                open({ kind: 'model', service, model: m })
                              }
                            >
                              编辑模型
                            </Button>
                            <Button
                              appearance="plain"
                              className="tw:max-panel:order-2 tw:ml-auto tw:w-hit tw:min-h-hit tw:text-error-fg"
                              label="删除模型"
                              icon="Trash"
                              onClick={() =>
                                perform(
                                  '删除模型「' +
                                    name +
                                    '」？' +
                                    (inUse
                                      ? '删除后将关闭导入的 AI 辅助。'
                                      : '') +
                                    (assistantUsed
                                      ? '删除后将关闭助手的 AI 辅助。'
                                      : ''),
                                  () => api.importModelControllerRemove(m.id),
                                )
                              }
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {edit && (
                <div className="tw:divider-t tw:flex tw:justify-center tw:py-xs">
                  <Button
                    className="tw:w-full"
                    appearance="link"
                    icon="Add"
                    onClick={() => open({ kind: 'model', service })}
                  >
                    添加模型
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </FieldStack>
      {task?.kind === 'service' && (
        <ModelServiceForm
          service={task.service}
          used={models.filter((m) => m.serviceId === task.service?.id).length}
          close={close}
        />
      )}
      {task?.kind === 'model' && (
        <ModelForm
          model={task.model}
          service={task.service}
          probe={probe}
          close={close}
        />
      )}
    </>
  );
}
