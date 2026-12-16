import { useState } from 'react';
import { Button, Checkbox, Dialog, Input, SearchBar, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  SaveSystemRoleDtoPermissionsItem,
  type SystemRoleDto,
  type SystemPermissionDto,
  usePlatformControllerSaveRole,
} from '@rental-hub/api-client';
import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import { getErrorMessage } from '../../lib/format';

/** 勾选操作自动附带读取权，撤销读取时同步取消相关操作。 */
export default function SystemRoleEditor({
  role,
  catalog,
  close,
  can,
}: {
  role: Partial<SystemRoleDto>;
  catalog: SystemPermissionDto[];
  close: () => void;
  can: (key: string) => boolean;
}) {
  const cache = useQueryClient();
  const [selected, setSelected] = useState(role.permissions ?? []);
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const save = usePlatformControllerSaveRole({
    mutation: {
      onSuccess: async () => {
        await cache.invalidateQueries();
        close();
        Toast.show('角色已保存');
      },
      onError: (e) => Toast.show(getErrorMessage(e)),
    },
  });
  const groups = [...new Set(catalog.map((p) => p.group))];
  const readonly =
    !can(role.id ? 'roleEdit' : 'roleCreate') ||
    role.permissions?.some((p) => !can(p));
  const delta = catalog
    .filter(
      (p) => !!role.permissions?.includes(p.key) !== selected.includes(p.key),
    )
    .map((p) => (selected.includes(p.key) ? '新增' : '移除') + p.label);
  /** 以权限目录计算联动选择。 */
  function toggle(items: SystemPermissionDto[], checked: boolean) {
    const keys = items.filter((p) => can(p.key)).map((p) => p.key);
    const next = new Set(selected);
    for (const p of catalog) {
      if (checked && keys.includes(p.key)) {
        next.add(p.key);
        p.requires.forEach((k) => next.add(k));
      }
      if (
        !checked &&
        (keys.includes(p.key) || p.requires.some((k) => keys.includes(k)))
      )
        next.delete(p.key);
    }
    setSelected([...next]);
    setDirty(true);
  }
  /** 核对变更影响后一次提交。 */
  async function submit(values: {
    name: string;
    description?: string;
    reason: string;
  }) {
    if (save.isPending || readonly) return;
    if (
      await Dialog.confirm({
        title: '保存角色 · ' + values.name,
        content:
          '影响 ' + (role.assigned ?? 0) + ' 位用户。' + delta.join('、'),
      })
    )
      save.mutate({
        data: {
          ...values,
          id: role.id,
          description: values.description ?? '',
          permissions: Object.values(SaveSystemRoleDtoPermissionsItem).filter(
            (p) => selected.includes(p),
          ),
        },
      });
  }
  return (
    <FullPageTaskLayout
      hasChanges={dirty}
      visible
      label={role.id ? '系统角色 · ' + role.name : '新建系统角色'}
      onClose={save.isPending ? undefined : close}
    >
      <Form
        initialValues={{ name: role.name, description: role.description }}
        onValuesChange={() => setDirty(true)}
        onFinish={(values: Parameters<typeof submit>[0]) => void submit(values)}
        footer={
          !readonly && (
            <Form.Submit
              block
              color="primary"
              loading={save.isPending}
              disabled={save.isPending}
            >
              保存角色
            </Form.Submit>
          )
        }
      >
        <Form.Item
          name="name"
          label="角色名称"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input className="field-input" readOnly={readonly} maxLength={100} />
        </Form.Item>
        <Form.Item name="description" label="角色说明">
          <Input className="field-input" readOnly={readonly} maxLength={300} />
        </Form.Item>
        <div className="grid gap-3 py-3">
          <div className="flex justify-between items-center">
            <strong>
              已选 {selected.length} / {catalog.length} 项
            </strong>
            <Button
              size="small"
              type="button"
              fill="none"
              color="primary"
              onClick={() => setCollapsed(collapsed.length ? [] : groups)}
            >
              {collapsed.length ? '全部展开' : '全部收起'}
            </Button>
          </div>
          <SearchBar
            placeholder="搜索权限"
            value={search}
            onChange={setSearch}
          />
          {groups.map((group) => {
            const items = catalog.filter(
              (p) =>
                p.group === group && (p.label + group).includes(search.trim()),
            );
            if (!items.length) return null;
            const n = items.filter((p) => selected.includes(p.key)).length;
            const expanded = !!search || !collapsed.includes(group);
            return (
              <section key={group} className="card-frame bg-surface p-3">
                <div className="flex justify-between items-center">
                  <Checkbox
                    disabled={readonly || !items.some((p) => can(p.key))}
                    checked={n === items.length}
                    indeterminate={n > 0 && n < items.length}
                    onChange={(v) => toggle(items, v)}
                  >
                    {group} · {n}/{items.length}
                  </Checkbox>
                  <Button
                    size="mini"
                    type="button"
                    fill="none"
                    aria-expanded={expanded}
                    onClick={() => {
                      setSearch('');
                      setCollapsed(
                        expanded
                          ? [...collapsed, group]
                          : collapsed.filter((v) => v !== group),
                      );
                    }}
                  >
                    {expanded ? '收起' : '展开'}
                  </Button>
                </div>
                {expanded && (
                  <div className="grid gap-3 mt-3 md:grid-cols-2">
                    {items.map((p) => (
                      <Checkbox
                        key={p.key}
                        disabled={readonly || !can(p.key)}
                        checked={selected.includes(p.key)}
                        onChange={(v) => toggle([p], v)}
                      >
                        {p.label}
                      </Checkbox>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
          {selected.some((k) =>
            ['assign', 'roleEdit', 'status', 'defaults', 'suspend'].includes(k),
          ) && (
            <p className="supporting-text">
              包含授权、服务状态或默认额度等敏感操作，请核对职责范围。
            </p>
          )}
        </div>
        {!readonly && (
          <Form.Item
            name="reason"
            label="变更原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className="field-input" maxLength={300} />
          </Form.Item>
        )}
      </Form>
    </FullPageTaskLayout>
  );
}
