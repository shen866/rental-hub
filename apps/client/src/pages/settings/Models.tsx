import { useState } from 'react';
import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import {
  Disclosure,
  FieldStack,
  Card,
  LoadingState,
} from '../../components/ui';
import { Submit } from '../access/Submit';
import { ModelForm } from './ModelForm';

/** 只读角色无权覆盖密钥或切换默认服务。 */
export function Models({ can }: { can: (permission: string) => boolean }) {
  const [revision, reset] = useState(0);
  const q = api.useImportModelControllerGet();
  const d = q.data?.data;
  if (!d)
    return q.error ? (
      <Notice
        retry={() => void q.refetch()}
        busy={q.isFetching}
        error={q.error}
      />
    ) : (
      <LoadingState>正在读取模型…</LoadingState>
    );
  const current = d.models.find((m) => m.isDefault);
  const edit = can('modelEdit');
  return (
    <FieldStack>
      <Card stack>
        <strong>智能导入 · {d.enabled ? '已开启' : '已关闭'}</strong>
        <small className="tw:wrap-anywhere">
          {current
            ? '默认模型 · ' + (current.name || current.model)
            : '暂无默认模型'}
        </small>
        <small>
          {d.enabled
            ? '选择智能识别时使用默认模型，迁入前仍需人工复核。'
            : current
              ? '关闭期间可维护模型，手动导入仍可使用。'
              : edit
                ? '先添加模型，再开启智能导入。'
                : '请联系平台管理员配置模型。'}
        </small>
      </Card>
      {edit && (
        <>
          {current && (
            <Submit
              footer
              label={d.enabled ? '关闭智能导入' : '开启智能导入'}
              save={() =>
                api.importModelControllerToggle({ enabled: !d.enabled })
              }
            />
          )}
          <Disclosure key={'new-' + revision} card summary="新增模型">
            <ModelForm
              probe={can('modelProbe')}
              saved={() => reset((v) => v + 1)}
            />
          </Disclosure>
        </>
      )}
      {d.models.map((m) => (
        <Disclosure
          card
          key={m.id}
          className="tw:wrap-anywhere"
          summary={(m.name || m.model) + (m.isDefault ? ' · 默认' : '')}
        >
          <small className="tw:block tw:mb-sm">
            {m.format} · {m.hasKey ? '已配置密钥' : '未配置密钥'}
          </small>
          {edit ? (
            <>
              <ModelForm d={m} probe={can('modelProbe')} />
              {!m.isDefault && (
                <Submit
                  label="设为默认"
                  save={() => api.importModelControllerSelect(m.id)}
                />
              )}
              <Submit
                label="删除模型"
                confirm={
                  '删除模型「' +
                  (m.name || m.model) +
                  '」？' +
                  (m.isDefault && d.enabled ? '删除后将关闭智能导入。' : '')
                }
                save={() => api.importModelControllerRemove(m.id)}
              />
            </>
          ) : (
            <>
              <p>
                {m.model} · {m.url}
              </p>
              {can('modelProbe') && (
                <Submit
                  label="测试连接"
                  confirm="确认向该模型发起请求？"
                  save={async () => {
                    const { hasKey: _key, isDefault: _default, ...input } = m;
                    if (
                      !(await api.importModelControllerProbe(input)).data
                        .success
                    )
                      throw Error('模型连接失败');
                  }}
                />
              )}
            </>
          )}
        </Disclosure>
      ))}
    </FieldStack>
  );
}
