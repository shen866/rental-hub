import { RoleRow } from './RoleRow';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SettingsHeading } from './SettingsHeading';
import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { ListEmpty } from '@rental-hub/frontend/ListEmpty';
import Notice from '@rental-hub/frontend/Notice';
import {
  Drawer,
  Card,
  Tag,
  useConfirmation,
  useSuccess,
  useDrawerBusy,
  FieldStack,
  TextInput,
  LoadingState,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';
import type { Can } from './platformShared';

/** 逐项展示权限依赖，后端对权限集合做最终校验。 */
export function PlatformRoles({ can }: { can: Can }) {
  const q = api.usePlatformControllerRoles();
  const [revision, refresh] = useState(0);
  const [active, activate] = useState<string | null>(null);
  const [panel, show] = useState<{ id: string; editing: boolean }>();
  const ask = useConfirmation();
  const success = useSuccess();
  const client = useQueryClient();
  const retire = useMutation({
    mutationFn: (id: string) => api.platformControllerRetireRole(id, {}),
    retry: false,
    onSuccess: async () => {
      activate(null);
      await client.invalidateQueries();
      success('删除角色成功');
    },
  });
  useDrawerBusy(retire.isPending);
  const [term, set] = useState('');
  if (q.error || !q.data)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在读取角色…</LoadingState>
    );
  const { roles, catalog } = q.data.data;
  const selected = roles.find((r) => r.id === panel?.id);
  const editable = (r: api.SystemRoleDto) =>
    can('roleEdit') && r.permissions.every(can);
  const permissions = catalog.filter((c) =>
    selected?.permissions.includes(c.key),
  );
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
      footer={!!role}
      label="保存角色"
      done={() => {
        if (role) show(undefined);
        else {
          refresh((v) => v + 1);
          set('');
        }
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
      {Array.from(
        new Set(catalog.filter((c) => can(c.key)).map((c) => c.group)),
      ).map((group) => (
        <FieldStack
          key={group}
          variant="compact"
          className="tw:divider-t tw:pt-md"
        >
          <strong className="tw:text-accent tw:text-label">{group}</strong>
          {catalog
            .filter((c) => c.group === group && can(c.key))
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
        </FieldStack>
      ))}
    </Submit>
  );
  return (
    <FieldStack>
      <SettingsHeading
        key={revision}
        title="角色列表"
        count={filtered.length}
        search="搜索角色或权限"
        term={term}
        setTerm={(v) => {
          activate(null);
          set(v);
        }}
        create={can('roleCreate') ? '新建角色' : undefined}
      >
        {editor()}
      </SettingsHeading>
      {!filtered.length && (
        <ListEmpty
          message="没有匹配的角色"
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {retire.error && <Notice error={retire.error} />}
      {filtered.map((r) => (
        <RoleRow
          key={r.id}
          role={r}
          active={active === r.id}
          activate={activate}
          busy={retire.isPending}
          view={() => {
            activate(null);
            show({ id: r.id, editing: false });
          }}
          edit={
            editable(r)
              ? () => {
                  activate(null);
                  show({ id: r.id, editing: true });
                }
              : undefined
          }
          remove={
            !r.assigned && can('roleDelete') && r.permissions.every(can)
              ? () => {
                  void ask('删除 ' + r.name + '？').then((ok) => {
                    if (ok) retire.mutate(r.id);
                  });
                }
              : undefined
          }
        />
      ))}
      {selected &&
        (panel?.editing && editable(selected) ? (
          <Drawer title="编辑角色" size="large" onClose={() => show(undefined)}>
            {editor(selected)}
          </Drawer>
        ) : (
          <Drawer title="角色权限" grouped onClose={() => show(undefined)}>
            <FieldStack>
              <Card stack>
                <div className="tw:flex tw:items-center tw:justify-between tw:gap-sm">
                  <h3 className="tw:wrap-anywhere">{selected.name}</h3>
                  <Tag compact tone={selected.enabled ? 'success' : 'neutral'}>
                    {selected.enabled ? '启用中' : '已停用'}
                  </Tag>
                </div>
                {selected.description && (
                  <p className="tw:text-secondary tw:wrap-anywhere">
                    {selected.description}
                  </p>
                )}
                <p className="tw:text-label tw:text-secondary">
                  {selected.assigned} 人 · {selected.permissions.length} 项权限
                </p>
              </Card>
              {Array.from(new Set(permissions.map((c) => c.group))).map(
                (group) => (
                  <Card stack key={group}>
                    <strong className="tw:text-accent tw:text-label">
                      {group}
                    </strong>
                    <div className="tw:flex tw:flex-wrap tw:gap-sm tw:[&>span]:max-w-full tw:[&>span]:whitespace-normal tw:[&>span]:wrap-anywhere">
                      {permissions
                        .filter((c) => c.group === group)
                        .map((c) => (
                          <Tag key={c.key} tone="neutral">
                            {c.label}
                          </Tag>
                        ))}
                    </div>
                  </Card>
                ),
              )}
              {!selected.permissions.length && <p>暂无权限</p>}
            </FieldStack>
          </Drawer>
        ))}
    </FieldStack>
  );
}
