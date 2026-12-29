import * as api from '@rental-hub/api-client';
import { QuotaField } from './QuotaField';
import { read } from '../../lib/read';
import { Submit } from './Submit';
import { reason } from './platformShared';

/** 额度表单区分默认值、个人继承和单个公寓。 */
export function PlatformQuota({
  values,
  scope,
  id,
}: {
  values: api.QuotaDto;
  scope: api.SaveQuotaDto['scope'];
  id?: string;
}) {
  return (
    <Submit
      validateOnInput
      footer={scope === 'defaults'}
      reason
      label="保存配额"
      save={(f) =>
        api.platformControllerQuotas({
          scope,
          id,
          apartments: scope === 'apartment' ? 0 : Number(read(f, 'apartments')),
          rooms: Number(read(f, 'rooms')),
          members: Number(read(f, 'members')),
          reason: reason(f),
        })
      }
    >
      <small>
        {scope === 'defaults'
          ? '默认配额用于未单独设定的账号，已有公寓的成员与房间上限保持不变。'
          : scope === 'user'
            ? '继承默认的项目将随平台默认配额变更。'
            : '调整当前公寓的成员与房间上限。'}
      </small>
      {(['apartments', 'members', 'rooms'] as const).map((k) =>
        scope === 'apartment' && k === 'apartments' ? null : (
          <QuotaField
            key={k + ':' + values[k]}
            name={k}
            value={values[k]}
            inheritable={scope === 'user'}
          />
        ),
      )}
    </Submit>
  );
}
