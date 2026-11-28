import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Modal,
  Select,
  Typography,
} from 'antd';
import {
  useRolesControllerInvalidPermissions,
  includePermissionRequirements,
  useRolesControllerPermissionCatalog,
  useRolesControllerRepairPermissions,
  type Role,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useErrorMessage } from '../../lib/http';
import { PERMISSION, enumLabel } from '../../constants/enums';
import { ResizableTable, type ResizableColumnType } from '../../components';

/** 无效旧权限原样展示，由管理员明确选择；保存前不推断替代权限。 */
export function RolePermissionReview({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Role | null>(null);
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const client = useQueryClient();
  const invalid = useRolesControllerInvalidPermissions({ query: { enabled } });
  const catalog = useRolesControllerPermissionCatalog({
    query: { enabled: !!selected },
  });
  const mutation = useRolesControllerRepairPermissions({
    mutation: {
      onError: useErrorMessage(),
      onSuccess: () => {
        message.success('权限已修复，原配置已保存到变更历史');
        setSelected(null);
        void client.invalidateQueries({ queryKey: ['/api/v1/staff/roles'] });
        void invalid.refetch();
      },
    },
  });
  if (!enabled || !invalid.data?.data.length) return null;
  return (
    <>
      <Alert
        type="warning"
        showIcon
        title={`发现 ${invalid.data.data.length} 个角色含无效权限`}
        action={<Button onClick={() => setOpen(true)}>检查权限配置</Button>}
      />
      <Modal
        title="无效权限检查清单"
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
      >
        <ResizableTable
          rowKey="id"
          dataSource={invalid.data.data}
          scroll={{ x: 'max-content' }}
          columns={
            [
              {
                title: '角色',
                dataIndex: 'name',
                width: 140,
                minWidth: 120,
              },
              {
                title: '原配置',
                dataIndex: 'permissions',
                width: 260,
                minWidth: 180,
                ellipsis: true,
                render: (permissions: string[]) => permissions.join('、'),
              },
              {
                title: '操作',
                width: 160,
                minWidth: 140,
                render: (_, role: Role) => (
                  <Button
                    size="small"
                    onClick={() => {
                      form.resetFields();
                      setSelected(role);
                    }}
                  >
                    重新选择有效权限
                  </Button>
                ),
              },
            ] satisfies ResizableColumnType<Role>[]
          }
        />
      </Modal>
      <Modal
        title={`修复 ${selected?.name ?? ''} 的权限`}
        open={!!selected}
        onCancel={() => setSelected(null)}
        onOk={() => form.submit()}
        confirmLoading={mutation.isPending}
      >
        <Typography.Paragraph>
          原配置：{selected?.permissions.join('、')}
          。请明确选择保留的有效权限；不选择任何权限表示取消该角色的业务权限。
        </Typography.Paragraph>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ permissions: [] }}
          onFinish={(data: { permissions: string[]; reason: string }) => {
            if (selected) mutation.mutate({ id: selected.id, data });
          }}
        >
          <Form.Item
            name="permissions"
            normalize={includePermissionRequirements}
            label="有效权限"
          >
            <Select
              mode="multiple"
              loading={catalog.isLoading}
              options={(catalog.data?.data ?? []).map((value) => ({
                value,
                label: enumLabel(PERMISSION, value),
              }))}
            />
          </Form.Item>
          <Form.Item
            name="reason"
            label="修复原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
