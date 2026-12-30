import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { ListEmpty, Notice } from '../../components/business';
import {
  Disclosure,
  FieldStack,
  TextInput,
  SearchField,
  LoadingState,
} from '../../components/ui';
import { read } from '../../lib/read';
import { Submit } from './Submit';
import { reason, type Can } from './platformShared';

/** 逐项展示权限依赖，后端对权限集合做最终校验。 */
export function PlatformRoles({ can }: { can: Can }) {
  const q = api.usePlatformControllerRoles();
  const [revision, refresh] = useState<Record<string, number>>({});
  const [term, set] = useState('');
  if (!q.data)
    return q.error ? (
      <Notice error={q.error} />
    ) : (
      <LoadingState>正在读取角色…</LoadingState>
    );
  const { roles, catalog } = q.data.data;
  const filtered = roles.filter((r) =>
    [
      r.name,
      r.description,
      ...catalog
        .filter((c) => r.permissions.includes(c.key))
        .map((c) => c.label),
    ]
      .join(' ')
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  );
  const editor = (role?: api.SystemRoleDto) => (
    <Submit
      reason
      label="保存角色"
      done={() => {
        const id = role?.id ?? 'new';
        refresh((v) => ({ ...v, [id]: (v[id] ?? 0) + 1 }));
        if (!role) set('');
      }}
      save={(f) =>
        api.platformControllerSaveRole({
          id: role?.id,
          enabled: role && !role.assigned ? !f.has('disabled') : undefined,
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
      {role && !role.assigned && (
        <TextInput
          type="checkbox"
          name="disabled"
          label="停用角色"
          defaultChecked={!role.enabled}
        />
      )}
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
        <Disclosure summary="新建角色" key={revision.new}>
          {editor()}
        </Disclosure>
      )}
      <SearchField label="搜索角色或权限" value={term} onChange={set} />
      {!filtered.length && (
        <ListEmpty
          message="没有匹配的角色"
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {filtered.map((r) => (
        <Disclosure
          card
          key={r.id}
          className="tw:wrap-anywhere"
          summary={
            r.name +
            ' · ' +
            r.assigned +
            ' 人 · ' +
            r.permissions.length +
            ' 项权限' +
            (r.enabled ? '' : ' · 已停用')
          }
        >
          <p>{r.description}</p>
          <p>
            {catalog
              .filter((c) => r.permissions.includes(c.key))
              .map((c) => c.label)
              .join('、') || '暂无权限'}
          </p>
          {can('roleEdit') && r.permissions.every(can) && (
            <Disclosure summary="编辑角色" key={revision[r.id]}>
              {editor(r)}
            </Disclosure>
          )}
          {!r.assigned && can('roleDelete') && r.permissions.every(can) && (
            <Disclosure summary="删除角色">
              <Submit
                reason
                label="删除角色"
                confirm={'删除 ' + r.name + '？'}
                save={(f) =>
                  api.platformControllerRetireRole(r.id, { reason: reason(f) })
                }
              />
            </Disclosure>
          )}
        </Disclosure>
      ))}
    </FieldStack>
  );
}
