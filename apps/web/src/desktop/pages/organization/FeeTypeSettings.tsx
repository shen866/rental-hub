import { useState } from 'react';
import { App, Button, Form, Input, Modal, Popconfirm, Typography } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  getFeeTypesControllerListQueryKey,
  useFeeTypesControllerCreate,
  useFeeTypesControllerList,
  useFeeTypesControllerRemove,
  useFeeTypesControllerUpdate,
  type FeeType,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { ResizableTable, type ResizableColumnType } from '../../components';

type FeeTypeForm = { name: string };

/** 附加费类型字典：签约时可选的类型，支持新增、重命名与删除。 */
export default function FeeTypeSettings() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<FeeTypeForm>();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<FeeType | null>(null);

  const { data, isLoading } = useFeeTypesControllerList();
  const feeTypes = data?.data ?? [];

  const invalidate = () =>
    void queryClient.invalidateQueries({
      queryKey: getFeeTypesControllerListQueryKey(),
    });

  const createMutation = useFeeTypesControllerCreate({
    mutation: {
      onSuccess: () => {
        message.success('附加费类型已添加');
        setCreateOpen(false);
        form.resetFields();
        invalidate();
      },
      onError: showError,
    },
  });
  const updateMutation = useFeeTypesControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('附加费类型已更新');
        setEditing(null);
        form.resetFields();
        invalidate();
      },
      onError: showError,
    },
  });
  const removeMutation = useFeeTypesControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('附加费类型已删除');
        invalidate();
      },
      onError: showError,
    },
  });

  /** 新增类型；成功后由 mutation 关闭弹窗并刷新列表。 */
  const handleCreate = async () => {
    const values = await form.validateFields();
    createMutation.mutate({ data: { name: values.name.trim() } });
  };

  /** 重命名当前编辑的类型。 */
  const handleUpdate = async () => {
    if (!editing) return;
    const values = await form.validateFields();
    updateMutation.mutate({
      id: editing.id,
      data: { name: values.name.trim() },
    });
  };

  const columns: ResizableColumnType<FeeType>[] = [
    { title: '类型名称', dataIndex: 'name', width: 200, minWidth: 140 },
    {
      title: '操作',
      key: 'actions',
      width: 160,
      minWidth: 120,
      align: 'right',
      render: (_, record) => (
        <div style={{ display: 'inline-flex', gap: 8 }}>
          <Button
            type="link"
            size="small"
            onClick={() => {
              setEditing(record);
              form.setFieldsValue({ name: record.name });
            }}
          >
            重命名
          </Button>
          <Popconfirm
            title="删除该附加费类型？"
            description="已签约租约保留原名称，不受影响。"
            okText="删除"
            cancelText="取消"
            onConfirm={() => removeMutation.mutate({ id: record.id })}
          >
            <Button type="link" size="small" danger>
              删除
            </Button>
          </Popconfirm>
        </div>
      ),
    },
  ];

  return (
    <>
      <Typography.Paragraph type="secondary">
        签约时可选择的附加费类型。删除类型不影响已签约租约，租约保留签约时的名称。
      </Typography.Paragraph>
      <Button
        type="primary"
        style={{ marginBottom: 16 }}
        onClick={() => setCreateOpen(true)}
      >
        新增类型
      </Button>
      <ResizableTable<FeeType>
        rowKey="id"
        size="small"
        loading={isLoading}
        columns={columns}
        dataSource={feeTypes}
        sticky={tableSticky}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />

      <Modal
        title="新增附加费类型"
        open={createOpen}
        onOk={() => void handleCreate()}
        onCancel={() => {
          setCreateOpen(false);
          form.resetFields();
        }}
        confirmLoading={createMutation.isPending}
        okText="保存"
        cancelText="取消"
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="name"
            label="类型名称"
            rules={[
              { required: true, whitespace: true, message: '请输入类型名称' },
              { max: 20, message: '类型名称不超过 20 个字' },
            ]}
          >
            <Input placeholder="如：宽带费" maxLength={20} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`重命名：${editing?.name ?? ''}`}
        open={editing !== null}
        onOk={() => void handleUpdate()}
        onCancel={() => {
          setEditing(null);
          form.resetFields();
        }}
        confirmLoading={updateMutation.isPending}
        okText="保存"
        cancelText="取消"
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="name"
            label="类型名称"
            rules={[
              { required: true, whitespace: true, message: '请输入类型名称' },
              { max: 20, message: '类型名称不超过 20 个字' },
            ]}
          >
            <Input placeholder="如：宽带费" maxLength={20} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
