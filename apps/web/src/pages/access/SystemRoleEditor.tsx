import { useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  Empty,
  Input,
  SearchBar,
  TextArea,
  Toast,
} from 'antd-mobile';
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
import SystemPermissionLabel from './SystemPermissionLabel';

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
  const keyword = search.trim();
  const matches = catalog.filter((p) => (p.label + p.group).includes(keyword));
  const groups = [...new Set(matches.map((p) => p.group))];
  const canGrant = (p: SystemPermissionDto) =>
    can(p.key) && p.requires.every(can);
  const added = catalog.filter(
    (p) => selected.includes(p.key) && !role.permissions?.includes(p.key),
  );
  const removed = catalog.filter(
    (p) => !selected.includes(p.key) && role.permissions?.includes(p.key),
  );
  const canSubmit = selected.every(can);
  /** 以权限目录计算联动选择。 */
  function toggle(items: SystemPermissionDto[], checked: boolean) {
    const keys = items.filter(canGrant).map((p) => p.key);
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
    if (save.isPending || !canSubmit) return;
    if (
      await Dialog.confirm({
        title: (
          <span className="[overflow-wrap:anywhere]">
            保存角色 · {values.name}
          </span>
        ),
        content: (
          <div className="grid gap-2 text-left [overflow-wrap:anywhere]">
            <strong>
              影响 {(role.assigned ?? 0).toLocaleString('zh-CN')} 位用户
            </strong>
            {[
              { title: '新增', items: added },
              { title: '移除', items: removed },
            ].map(
              ({ title, items }) =>
                items.length > 0 && (
                  <div key={title} className="grid gap-1">
                    <strong>
                      {title} {items.length} 项
                    </strong>
                    {items.map((p) => (
                      <SystemPermissionLabel key={p.key} permission={p} />
                    ))}
                  </div>
                ),
            )}
            {!added.length && !removed.length && (
              <span>{role.id ? '权限未变更' : '未授予权限'}</span>
            )}
            <span>变更原因 · {values.reason}</span>
          </div>
        ),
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
      label={role.id ? '编辑角色' : '新建系统角色'}
      onClose={save.isPending ? undefined : close}
    >
      <Form
        initialValues={{ name: role.name, description: role.description }}
        onValuesChange={() => setDirty(true)}
        onFinish={(values: Parameters<typeof submit>[0]) => void submit(values)}
        footer={
          <Form.Submit
            block
            color="primary"
            loading={save.isPending}
            disabled={save.isPending || !canSubmit}
          >
            保存角色
          </Form.Submit>
        }
      >
        <Form.Section title="基本信息">
          <Form.Item
            name="name"
            label="角色名称"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className="field-input" maxLength={100} />
          </Form.Item>
          <Form.Item name="description" label="角色说明">
            <TextArea
              className="field-textarea"
              rows={2}
              showCount
              maxLength={300}
            />
          </Form.Item>
        </Form.Section>
        <Form.Section
          title="功能权限"
          note="勾选操作会自动补齐查看权限，取消查看也会移除依赖它的操作。"
        >
          <div className="grid gap-3 p-4">
            <div className="flex justify-between items-center">
              <strong aria-live="polite">
                已选 {selected.length} / {catalog.length} 项
              </strong>
              {!keyword && (
                <Button
                  size="small"
                  type="button"
                  fill="none"
                  color="primary"
                  onClick={() => setCollapsed(collapsed.length ? [] : groups)}
                >
                  {collapsed.length ? '全部展开' : '全部收起'}
                </Button>
              )}
            </div>
            <SearchBar
              placeholder="搜索权限"
              value={search}
              onChange={setSearch}
            />
            {!groups.length && (
              <Empty
                description={keyword ? '没有匹配的权限' : '暂无系统权限'}
              />
            )}
            {groups.map((group) => {
              const items = matches.filter((p) => p.group === group);
              const available = items.filter(canGrant);
              const n = available.filter((p) =>
                selected.includes(p.key),
              ).length;
              const expanded = !!keyword || !collapsed.includes(group);
              return (
                <section key={group} className="card-frame bg-surface p-3">
                  <div className="flex justify-between items-center">
                    <Checkbox
                      disabled={!available.length}
                      checked={n > 0 && n === available.length}
                      indeterminate={n > 0 && n < available.length}
                      onChange={(v) => toggle(items, v)}
                    >
                      {group} · {n}/{available.length}
                      {keyword ? ' 匹配项' : ''}
                    </Checkbox>
                    {!keyword && (
                      <Button
                        size="mini"
                        type="button"
                        fill="none"
                        aria-expanded={expanded}
                        onClick={() => {
                          setCollapsed(
                            expanded
                              ? [...collapsed, group]
                              : collapsed.filter((v) => v !== group),
                          );
                        }}
                      >
                        {expanded ? '收起' : '展开'}
                      </Button>
                    )}
                  </div>
                  {expanded && (
                    <div className="grid gap-3 mt-3 md:grid-cols-2">
                      {items.map((p) => (
                        <Checkbox
                          key={p.key}
                          disabled={!canGrant(p)}
                          checked={selected.includes(p.key)}
                          onChange={(v) => toggle([p], v)}
                        >
                          <SystemPermissionLabel permission={p} />
                        </Checkbox>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </Form.Section>
        <Form.Section
          title="变更记录"
          note={
            canSubmit
              ? undefined
              : '所选权限已超出你的授权范围，请关闭后重新打开。'
          }
        >
          <Form.Item
            name="reason"
            label="变更原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className="field-input" maxLength={300} />
          </Form.Item>
        </Form.Section>
      </Form>
    </FullPageTaskLayout>
  );
}
