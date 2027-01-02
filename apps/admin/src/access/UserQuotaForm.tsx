import {
  platformControllerQuotas,
  type PlatformUserDto,
  type QuotaDto,
} from '@rental-hub/api-client';
import { SettingNumber } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { quotaLabel } from './platformLabels';
import { Submit } from '@rental-hub/frontend/Submit';

const resources = [
  ['apartments', '公寓数', '栋', 'owned'],
  ['rooms', '房间总数', '间', 'ownedRooms'],
] as const;

/** 空值随系统变化。显式输入即使与当前默认值相同，也要保存个人值。 */
export function UserQuotaForm({
  user,
  defaults,
  footer,
}: {
  user: PlatformUserDto;
  defaults?: QuotaDto;
  footer?: boolean;
}) {
  function limits(form: FormData) {
    function value(key: 'apartments' | 'rooms') {
      const input = read(form, key);
      if (input) return Number(input);
      // 旧版单独设置的不限额度，在未填写新数字时保留。
      return user.overrides[key] === -1 ? -1 : -2;
    }
    return { apartments: value('apartments'), rooms: value('rooms') };
  }
  function hint(key: 'apartments' | 'rooms', unit: string) {
    if (user.overrides[key] === -1) return '当前不限，留空保持不变';
    const base =
      defaults?.[key] ?? (user.overrides[key] === -2 ? user[key] : undefined);
    return base == null
      ? '使用系统默认值'
      : '系统默认 ' + quotaLabel(base) + (base >= 0 ? ' ' + unit : '');
  }
  function summary(form: FormData) {
    const next = limits(form);
    return resources
      .map(([key, label, unit]) => {
        const val = next[key];
        if (val !== -2)
          return label + ' ' + quotaLabel(val) + (val >= 0 ? unit : '');
        const base = defaults?.[key];
        return (
          label +
          '使用系统默认值' +
          (base == null
            ? ''
            : '（' + quotaLabel(base) + (base >= 0 ? unit : '') + '）')
        );
      })
      .join('，');
  }
  return (
    <Submit
      footer={footer}
      validateOnInput
      label="保存配额"
      confirm={(form) => {
        const next = limits(form);
        const over = resources.some(([key, , , usage]) => {
          const n = next[key] === -2 ? defaults?.[key] : next[key];
          return n != null && n >= 0 && user[usage] > n;
        });
        return (
          user.username +
          ' · ' +
          summary(form) +
          '。' +
          (over ? '调整后用量将超额，已有数据保留，超额项暂停新增。' : '') +
          '确认保存？'
        );
      }}
      save={(form) =>
        platformControllerQuotas({
          scope: 'user',
          id: user.id,
          ...limits(form),
          members: user.overrides.members,
        })
      }
    >
      {resources.map(([key, label, unit]) => (
        <SettingNumber
          key={key + ':' + user.overrides[key]}
          label={label}
          unit={unit}
          name={key}
          min={0}
          max={2147483647}
          step={1}
          inputMode="numeric"
          defaultValue={user.overrides[key] < 0 ? '' : user.overrides[key]}
          help={hint(key, unit)}
          placeholder={user.overrides[key] === -1 ? '不限' : '默认'}
        />
      ))}
      <small>留空使用系统默认值，填 0 表示禁止新增。</small>
    </Submit>
  );
}
