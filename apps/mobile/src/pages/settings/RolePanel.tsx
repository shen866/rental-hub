import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  rolesControllerCreateRole,
  rolesControllerUpdateRole,
  useRolesControllerListRoles,
  useRolesControllerPermissionCatalog,
} from '@rental-hub/api-client';
import type { Role } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';

interface RoleForm {
  name: string;
  description?: string;
  permissions: string[];
}

/** 创建角色并配置权限，也可编辑非预置角色。 */
export default function RolePanel() {
  const [editing, setEditing] = useState<Role | null>(null);
  const [visible, setVisible] = useState(false);
  const queryClient = useQueryClient();
  const roles = useRolesControllerListRoles({ pageSize: 100 });
  const catalog = useRolesControllerPermissionCatalog();
  const mutation = useMutation({
    mutationFn: (values: RoleForm): Promise<unknown> =>
      editing
        ? rolesControllerUpdateRole(editing.id, values)
        : rolesControllerCreateRole(values),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '角色权限已保存' });
      setVisible(false);
      await queryClient.invalidateQueries({
        queryKey: ['/api/v1/staff/roles'],
      });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const items = roles.data?.data.items ?? [];
  const options = (catalog.data?.data ?? []).map((permission) => ({
    label: permission,
    value: permission,
  }));
  const open = (role: Role | null) => {
    setEditing(role);
    setVisible(true);
  };

  return (
    <>
      <Section
        title="角色权限"
        extra={
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => open(null)}
          >
            <AddOutline /> 新建
          </Button>
        }
      >
        <AsyncContent
          loading={roles.isLoading}
          error={roles.error}
          empty={!items.length}
          onRetry={() => void roles.refetch()}
        >
          <div className="record-list">
            {items.map((role) => (
              <div className="record-row" key={role.id}>
                <div className="record-row-main">
                  <div>
                    <div className="record-row-title">{role.name}</div>
                    <div className="record-row-description">
                      {role.description ??
                        (role.system ? '系统预置角色' : '自定义角色')}
                    </div>
                  </div>
                  {!role.system && (
                    <Button size="small" fill="none" onClick={() => open(role)}>
                      编辑
                    </Button>
                  )}
                </div>
                <div className="record-row-description">
                  {role.permissions.includes('*')
                    ? '全部权限'
                    : `${role.permissions.length} 项权限`}
                </div>
              </div>
            ))}
          </div>
        </AsyncContent>
      </Section>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">{editing ? '编辑角色' : '新建角色'}</h2>
          <Form
            initialValues={{
              name: editing?.name ?? '',
              description: editing?.description ?? '',
              permissions: editing?.permissions ?? [],
            }}
            onFinish={(values: RoleForm) => mutation.mutate(values)}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={mutation.isPending}
              >
                保存角色
              </Button>
            }
          >
            <Form.Item
              name="name"
              label="角色名称"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="description" label="角色说明">
              <Input />
            </Form.Item>
            <Form.Item
              name="permissions"
              label="权限配置"
              rules={[{ required: true, message: '请选择权限' }]}
            >
              <Selector
                className="mobile-selector"
                multiple
                options={options}
              />
            </Form.Item>
          </Form>
        </div>
      </Popup>
    </>
  );
}
