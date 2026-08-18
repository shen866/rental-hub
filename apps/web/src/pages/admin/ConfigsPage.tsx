import { useState } from 'react';
import { App, Button, Card, Form, Input, Modal, Space, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  useAdminConfigsControllerListConfigs,
  useAdminConfigsControllerUpsertConfig,
  type SystemConfig,
  type UpsertSystemConfigDto,
} from '@rental-hub/api-client';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface ConfigFormValues {
  key: string;
  /** JSON 文本，提交时解析 */
  value: string;
  description?: string;
}

/** 解析 JSON 文本，返回 { ok, value } */
function parseJson(text: string): { ok: boolean; value?: unknown } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** 系统配置：平台级 key-value 配置的读写 */
export default function ConfigsPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [createOpen, setCreateOpen] = useState(false);
  const [target, setTarget] = useState<SystemConfig | null>(null);
  const [form] = Form.useForm<ConfigFormValues>();

  const configsQuery = useAdminConfigsControllerListConfigs();
  const configs = configsQuery.data?.data ?? [];

  const upsertConfig = useAdminConfigsControllerUpsertConfig({
    mutation: {
      onSuccess: () => {
        message.success('配置已保存');
        setCreateOpen(false);
        setTarget(null);
        form.resetFields();
        void configsQuery.refetch();
      },
      onError: showError,
    },
  });

  const openEdit = (record: SystemConfig) => {
    form.setFieldsValue({
      key: record.key,
      value: JSON.stringify(record.value, null, 2),
      description: record.description ?? undefined,
    });
    setTarget(record);
  };

  const handleSubmit = (values: ConfigFormValues) => {
    const parsed = parseJson(values.value);
    if (!parsed.ok) return; // 已被表单校验拦截
    upsertConfig.mutate({
      key: values.key,
      data: {
        value: parsed.value as UpsertSystemConfigDto['value'],
        description: values.description,
      },
    });
  };

  const columns: ColumnsType<SystemConfig> = [
    { title: '配置键', dataIndex: 'key', key: 'key' },
    {
      title: '配置值',
      dataIndex: 'value',
      key: 'value',
      render: (value: SystemConfig['value']) => (
        <code>{JSON.stringify(value)}</code>
      ),
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => value || '-',
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Button type="link" size="small" onClick={() => openEdit(record)}>
          编辑
        </Button>
      ),
    },
  ];

  const formItems = (editing: boolean) => (
    <>
      <Form.Item
        name="key"
        label="配置键"
        rules={[{ required: true, message: '请输入配置键' }]}
        extra={editing ? '配置键创建后不可修改' : '例如：features.aiAgent'}
      >
        <Input disabled={editing} placeholder="features.aiAgent" />
      </Form.Item>
      <Form.Item
        name="value"
        label="配置值（JSON）"
        rules={[
          { required: true, message: '请输入配置值' },
          {
            validator: (_, value?: string) =>
              value && parseJson(value).ok
                ? Promise.resolve()
                : Promise.reject(new Error('JSON 不合法')),
          },
        ]}
      >
        <Input.TextArea rows={4} placeholder='{"enabled":true}' />
      </Form.Item>
      <Form.Item name="description" label="描述（可选）">
        <Input.TextArea rows={2} maxLength={200} />
      </Form.Item>
    </>
  );

  return (
    <Card title="系统配置">
      <Space style={{ marginBottom: 16 }}>
        <Button
          type="primary"
          onClick={() => {
            form.resetFields();
            setCreateOpen(true);
          }}
        >
          新建配置
        </Button>
      </Space>
      <Table<SystemConfig>
        rowKey="id"
        loading={configsQuery.isLoading}
        columns={columns}
        dataSource={configs}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="新建配置"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={upsertConfig.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          {formItems(false)}
        </Form>
      </Modal>

      <Modal
        title={`编辑配置：${target?.key ?? ''}`}
        open={target !== null}
        onCancel={() => setTarget(null)}
        onOk={() => form.submit()}
        confirmLoading={upsertConfig.isPending}
        destroyOnHidden={false}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          {formItems(true)}
        </Form>
      </Modal>
    </Card>
  );
}
