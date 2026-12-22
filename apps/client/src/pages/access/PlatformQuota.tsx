import * as api from '@rental-hub/api-client';
import { TextInput } from '../../components/ui';
import { read } from '../../lib/operations';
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
      footer={scope === 'defaults'}
      reason
      label="保存配额"
      save={(f) =>
        api.platformControllerQuotas({
          scope,
          id,
          apartments: Number(read(f, 'apartments')),
          rooms: Number(read(f, 'rooms')),
          members: Number(read(f, 'members')),
          reason: reason(f),
        })
      }
    >
      <small>
        {scope === 'defaults' ? '默认配额 · ' : ''}−1 表示不限，成员不能为 0
        {scope === 'user' ? '，−2 继承默认值' : ''}
      </small>
      {(['apartments', 'members', 'rooms'] as const).map((k, i) =>
        scope === 'apartment' && !i ? null : (
          <TextInput
            key={k}
            type="number"
            name={k}
            label={['公寓数', '每寓成员', '每寓房间'][i]}
            defaultValue={values[k]}
            min={scope === 'user' ? -2 : -1}
            required
          />
        ),
      )}
    </Submit>
  );
}
