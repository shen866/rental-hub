import * as api from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { Disclosure, FieldStack, TextInput } from '../../components/ui';
import { read } from '../../lib/read';
import { Submit } from './Submit';
import { reason, type Can } from './platformShared';

/** 逐项展示权限依赖，后端对权限集合做最终校验。 */
export function PlatformRoles({ can }: { can: Can }) {
  const q = api.usePlatformControllerRoles();
  if (!q.data)
    return (
      <Notice error={q.error} message={q.error ? undefined : '正在读取角色…'} />
    );
  const { roles, catalog } = q.data.data;
  const editor = (role?: api.SystemRoleDto) => (
    <Submit
      reason
      label="保存角色"
      save={(f) =>
        api.platformControllerSaveRole({
          id: role?.id,
          name: read(f, 'name'),
          description: read(f, 'description'),
          permissions: f.getAll(
            'permissions',
          ) as api.SaveSystemRoleDto['permissions'],
          reason: reason(f),
        })
      }
    >
      <TextInput
        label="角色名称"
        name="name"
        required
        defaultValue={role?.name}
      />
      <TextInput
        label="说明"
        name="description"
        defaultValue={role?.description}
      />
      {catalog
        .filter((c) => can(c.key))
        .map((c) => (
          <TextInput
            type="checkbox"
            name="permissions"
            key={c.key}
            defaultChecked={role?.permissions.includes(c.key)}
            value={c.key}
            label={
              c.label +
              (c.requires.length
                ? ' · 需要' +
                  c.requires
                    .map((k) => catalog.find((p) => p.key === k)?.label)
                    .join('、')
                : '')
            }
          />
        ))}
    </Submit>
  );
  return (
    <FieldStack>
      {can('roleCreate') && (
        <Disclosure summary="新建角色">{editor()}</Disclosure>
      )}
      {roles.map((r) => (
        <Disclosure
          card
          key={r.id}
          summary={r.name + ' · ' + r.assigned + ' 人'}
        >
          <p>{r.description}</p>
          {can('roleEdit') && r.permissions.every(can)
            ? editor(r)
            : catalog
                .filter((c) => r.permissions.includes(c.key))
                .map((c) => c.label)
                .join('、')}
          {!r.assigned && can('roleDelete') && r.permissions.every(can) && (
            <Submit
              reason
              label="删除角色"
              confirm={'删除 ' + r.name + '？'}
              save={(f) =>
                api.platformControllerRetireRole(r.id, { reason: reason(f) })
              }
            />
          )}
        </Disclosure>
      ))}
    </FieldStack>
  );
}
