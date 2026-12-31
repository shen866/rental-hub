import { useState } from 'react';
import { useImportModelControllerGet } from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import {
  Card,
  Drawer,
  FieldStack,
  LoadingState,
  Tag,
} from '../../components/ui';
import { AiConfigRow } from './AiConfigRow';
import { FeatureSettings } from './FeatureSettings';

export function AiFeatures({
  edit,
  configure,
}: {
  edit: boolean;
  configure: () => void;
}) {
  const [feature, open] = useState<'import' | 'assistant'>();
  const q = useImportModelControllerGet();
  const data = q.data?.data;
  if (!data)
    return q.error ? (
      <Notice
        error={q.error}
        retry={() => void q.refetch()}
        busy={q.isFetching}
      />
    ) : (
      <LoadingState>正在读取 AI 功能…</LoadingState>
    );
  const { models, services } = data;
  const features = [
    { id: 'import', title: '智能导入', icon: 'File', policy: data.policy },
    { id: 'assistant', title: '智能助手', icon: 'App', policy: data.assistant },
  ] as const;
  const close = () => open(undefined);
  return (
    <>
      <FieldStack>
        <section>
          <h2 className="tw:mb-sm tw:text-label tw:text-secondary">
            AI 功能配置
          </h2>
          <Card flush>
            {features.map(({ id, title, icon, policy }, index) => {
              const selected = models.find((m) =>
                policy.modelId ? m.id === policy.modelId : m.isDefault,
              );
              const service = services.find(
                (s) => s.id === selected?.serviceId,
              );
              return (
                <div key={id} className={index ? 'tw:divider-t' : undefined}>
                  <AiConfigRow
                    title={title}
                    icon={icon}
                    onClick={() => open(id)}
                    status={
                      <Tag
                        compact
                        tone={
                          !selected
                            ? 'warning'
                            : policy.enabled
                              ? 'success'
                              : 'neutral'
                        }
                      >
                        {!selected
                          ? '未配置'
                          : policy.enabled
                            ? '已启用'
                            : '已关闭'}
                      </Tag>
                    }
                  >
                    {selected ? (
                      <>
                        {selected.name || selected.model}
                        {service && ' · ' + service.name}
                      </>
                    ) : (
                      '尚未添加模型'
                    )}
                  </AiConfigRow>
                </div>
              );
            })}
          </Card>
        </section>
        <section>
          <h2 className="tw:mb-sm tw:text-label tw:text-secondary">模型配置</h2>
          <Card flush>
            <AiConfigRow title="服务商与模型" icon="Layers" onClick={configure}>
              {services.length} 个服务商 · {models.length} 个模型
            </AiConfigRow>
          </Card>
        </section>
      </FieldStack>
      {feature && (
        <Drawer
          title={feature === 'import' ? '智能导入' : '智能助手'}
          grouped
          size="large"
          onClose={close}
        >
          <FeatureSettings
            key={feature}
            feature={feature}
            data={data}
            edit={edit}
            configure={configure}
          />
        </Drawer>
      )}
    </>
  );
}
