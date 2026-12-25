import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Disclosure, FieldStack } from '../../components/ui';
import { Submit } from '../access/Submit';
import { ModelForm } from './ModelForm';

/** 只读角色无权覆盖密钥或切换默认服务。 */
export function Models({ can }: { can: (permission: string) => boolean }) {
  const q = api.useImportModelControllerGet();
  const d = q.data?.data;
  if (!d)
    return (
      <Notice error={q.error} message={q.error ? undefined : '正在读取模型…'} />
    );
  const edit = can('modelEdit');
  return (
    <FieldStack>
      <strong>智能导入 · {d.enabled ? '已开启' : '已关闭'}</strong>
      {edit && (
        <>
          <Submit
            footer
            label={d.enabled ? '关闭智能导入' : '开启智能导入'}
            save={() =>
              api.importModelControllerToggle({ enabled: !d.enabled })
            }
          />
          <Disclosure summary="新增模型">
            <ModelForm probe={can('modelProbe')} />
          </Disclosure>
        </>
      )}
      {d.models.map((m) => (
        <Disclosure
          card
          key={m.id}
          summary={(m.name || m.model) + (m.isDefault ? ' · 默认' : '')}
        >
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
                confirm="确认删除此模型？"
                save={() => api.importModelControllerRemove(m.id)}
              />
            </>
          ) : (
            <>
              <p>
                {m.model} · {m.format} · {m.url}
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
