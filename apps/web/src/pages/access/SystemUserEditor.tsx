import { useState } from 'react';
import { Checkbox, Dialog, Input, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  type PlatformUserDto,
  type SystemRolesDto,
  usePlatformControllerAssign,
} from '@rental-hub/api-client';
import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import { maskPhone, getErrorMessage } from '../../lib/format';
import SystemUserPermissions from './SystemUserPermissions';

/** 按所选角色预览合并后的权限，提交时整体替换目标用户的角色。 */
export default function SystemUserEditor({
  user,
  roles,
  can,
  close,
}: {
  user: PlatformUserDto;
  roles: SystemRolesDto;
  can: (key: string) => boolean;
  close: () => void;
}) {
  const cache = useQueryClient();
  const [ids, setIds] = useState(user.roleIds);
  const assign = usePlatformControllerAssign({
    mutation: {
      onError: (e) => Toast.show(getErrorMessage(e)),
      onSuccess: async () => {
        await cache.invalidateQueries();
        close();
        Toast.show('系统角色已更新');
      },
    },
  });
  const selected = roles.roles.filter((role) => ids.includes(role.id));
  const added = selected.filter((role) => !user.roleIds.includes(role.id));
  const removed = roles.roles.filter(
    (role) => user.roleIds.includes(role.id) && !ids.includes(role.id),
  );
  const changed = added.length > 0 || removed.length > 0;
  const canSubmit =
    selected.length === ids.length &&
    selected.every((role) => role.permissions.every(can));
  const identity = user.username + ' · ' + maskPhone(user.account);

  /** 提交前按新增与移除核对角色，清空时明确说明结果。 */
  async function submit({ reason }: { reason: string }) {
    if (assign.isPending || !canSubmit) return;
    if (!changed) {
      Toast.show('请先调整系统角色');
      return;
    }
    const confirmed = await Dialog.confirm({
      title: <span className="[overflow-wrap:anywhere]">{identity}</span>,
      content: (
        <div className="grid gap-2 text-left [overflow-wrap:anywhere]">
          {!!added.length && (
            <span>新增 · {added.map((role) => role.name).join('、')}</span>
          )}
          {!!removed.length && (
            <span>移除 · {removed.map((role) => role.name).join('、')}</span>
          )}
          {!ids.length && (
            <strong>保存后该用户将成为普通用户，不再拥有系统角色权限。</strong>
          )}
          <span>变更原因 · {reason}</span>
        </div>
      ),
    });
    if (confirmed)
      assign.mutate({ id: user.id, data: { reason, roleIds: ids } });
  }
  return (
    <FullPageTaskLayout
      visible
      hasChanges={changed}
      label="编辑系统角色"
      onClose={assign.isPending ? undefined : close}
    >
      <Form
        onFinish={(values: Parameters<typeof submit>[0]) => void submit(values)}
        footer={
          <Form.Submit
            block
            color="primary"
            loading={assign.isPending}
            disabled={assign.isPending || !canSubmit}
          >
            保存系统角色
          </Form.Submit>
        }
      >
        <Form.Section title="分配角色" note={identity}>
          <div className="continuous-list [overflow-wrap:anywhere]">
            {roles.roles.map((role) => {
              const allowed = role.permissions.every(can);
              return (
                <div
                  key={role.id}
                  className="continuous-list-row continuous-list-padded"
                >
                  <Checkbox
                    disabled={!allowed || assign.isPending}
                    checked={ids.includes(role.id)}
                    onChange={(checked) =>
                      setIds((current) =>
                        checked
                          ? [...current, role.id]
                          : current.filter((id) => id !== role.id),
                      )
                    }
                  >
                    {role.name}
                  </Checkbox>
                  {!allowed && (
                    <p className="supporting-text">超出你的授权范围</p>
                  )}
                </div>
              );
            })}
          </div>
        </Form.Section>
        <Form.Section
          title="权限预览"
          note={
            canSubmit ? undefined : '可分配的角色已变更，请关闭后重新核对。'
          }
        >
          <div className="p-4">
            <SystemUserPermissions catalog={roles.catalog} roles={selected} />
          </div>
        </Form.Section>
        <Form.Section title="变更记录">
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
