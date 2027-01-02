import * as api from '@rental-hub/api-client';
import { SettingGroup, SettingNumber } from '@rental-hub/ui';
import { QuotaField } from './QuotaField';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';

/** 平台默认额度和单栋成员上限。 */
export function PlatformQuota({
  values,
  scope,
  id,
  users,
  onSaved,
}: {
  values: api.QuotaDto;
  scope: 'defaults' | 'apartment';
  id?: string;
  users?: api.PlatformUserDto[];
  onSaved?: () => void;
}) {
  function changes(form: FormData) {
    return (
      '平台默认配额调整为每人 ' +
      read(form, 'apartments') +
      ' 栋公寓、共 ' +
      read(form, 'rooms') +
      ' 间房'
    );
  }
  return (
    <Submit
      footer={!!onSaved}
      done={onSaved}
      validateOnInput
      confirm={
        scope === 'apartment'
          ? undefined
          : (form) => {
              const affected = users?.filter(
                (u) =>
                  !u.grants.includes('admin') &&
                  (['apartments', 'rooms'] as const).some(
                    (k) =>
                      u.overrides[k] === -2 &&
                      Number(read(form, k)) !== values[k],
                  ),
              );
              const over = affected?.filter((u) =>
                (['apartments', 'rooms'] as const).some((k) => {
                  const entered = Number(read(form, k));
                  const cap = u.overrides[k] !== -2 ? u.overrides[k] : entered;
                  return (
                    cap != null &&
                    cap >= 0 &&
                    (k === 'rooms' ? u.ownedRooms : u.owned) > cap
                  );
                }),
              );
              const impact = affected
                ? '涉及 ' + affected.length + ' 个继承默认值的账号。'
                : '将应用于继承默认值的账号。';
              return (
                changes(form) +
                '。' +
                impact +
                (over?.length
                  ? '调整后有 ' + over.length + ' 个账号超额。'
                  : '') +
                '保留已有数据，达到上限后不能继续新增对应资源。确认保存？'
              );
            }
      }
      label="保存配额"
      save={(f) =>
        api.platformControllerQuotas({
          scope,
          id,
          apartments: scope === 'apartment' ? 0 : Number(read(f, 'apartments')),
          rooms: scope === 'apartment' ? -1 : Number(read(f, 'rooms')),
          members:
            scope === 'apartment' ? Number(read(f, 'members')) : values.members,
        })
      }
    >
      {scope === 'defaults' ? (
        <>
          <SettingGroup title="每人默认上限" flush>
            {(['apartments', 'rooms'] as const).map((k) => (
              <SettingNumber
                key={k + ':' + values[k]}
                name={k}
                label={k === 'apartments' ? '公寓数' : '房间总数'}
                unit={k === 'apartments' ? '栋' : '间'}
                inputMode="numeric"
                required
                min={0}
                max={2147483647}
                step={1}
                defaultValue={values[k] < 0 ? '' : values[k]}
                placeholder="非负整数"
              />
            ))}
          </SettingGroup>
          <small>仅对未单独设置的项目生效。填 0 表示禁止新增。</small>
        </>
      ) : (
        <>
          <small>只调整当前公寓的成员上限。</small>
          <QuotaField key={values.members} value={values.members} />
        </>
      )}
    </Submit>
  );
}
