import { useState } from 'react';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Table,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  useAdminPlansControllerCreatePlan,
  useAdminPlansControllerDeletePlan,
  useAdminPlansControllerListPlans,
  useAdminPlansControllerUpdatePlan,
  type Plan,
} from '@rental-hub/api-client';
import { formatAmount } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface PlanFormValues {
  code: string;
  name: string;
  description?: string;
  /** JSON 文本，提交时解析 */
  limits?: string;
  price?: number;
}

/** 解析 limits JSON 文本，返回 null 表示不合法 */
function parseLimits(text: string): Record<string, number> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      Object.values(parsed).some((value) => typeof value !== 'number')
    ) {
      return null;
    }
    return parsed as Record<string, number>;
  } catch {
    return null;
  }
}

/** 套餐管理：平台级订阅方案的增删改 */
export default function PlansPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [createOpen, setCreateOpen] = useState(false);
  const [target, setTarget] = useState<Plan | null>(null);
  const [form] = Form.useForm<PlanFormValues>();

  const plansQuery = useAdminPlansControllerListPlans();
  const plans = plansQuery.data?.data ?? [];

  const invalidate = () => void plansQuery.refetch();

  const createPlan = useAdminPlansControllerCreatePlan({
    mutation: {
      onSuccess: () => {
        message.success('套餐已创建');
        setCreateOpen(false);
        form.resetFields();
        invalidate();
      },
      onError: showError,
    },
  });

  const updatePlan = useAdminPlansControllerUpdatePlan({
    mutation: {
      onSuccess: () => {
        message.success('套餐已更新');
        setTarget(null);
        invalidate();
      },
      onError: showError,
    },
  });

  const deletePlan = useAdminPlansControllerDeletePlan({
    mutation: {
      onSuccess: () => {
        message.success('套餐已删除');
        invalidate();
      },
      onError: showError,
    },
  });

  const openEdit = (record: Plan) => {
    form.setFieldsValue({
      code: record.code,
      name: record.name,
      description: record.description ?? undefined,
      limits:
        Object.keys(record.limits ?? {}).length > 0
          ? JSON.stringify(record.limits, null, 2)
          : undefined,
      price: record.price,
    });
    setTarget(record);
  };

  const handleSubmit = (values: PlanFormValues) => {
    const limits = values.limits?.trim()
      ? (parseLimits(values.limits.trim()) ?? undefined)
      : undefined;
    const data = {
      name: values.name,
      description: values.description,
      limits,
      price: values.price,
    };
    if (target) {
      updatePlan.mutate({ id: target.id, data });
    } else {
      createPlan.mutate({ data: { ...data, code: values.code } });
    }
  };

  const columns: ColumnsType<Plan> = [
    { title: '编码', dataIndex: 'code', key: 'code' },
    { title: '名称', dataIndex: 'name', key: 'name' },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => value || '-',
    },
    {
      title: '额度限制',
      dataIndex: 'limits',
      key: 'limits',
      render: (value: Plan['limits']) =>
        Object.keys(value ?? {}).length > 0 ? (
          <code>{JSON.stringify(value)}</code>
        ) : (
          '-'
        ),
    },
    {
      title: '月价格（元）',
      dataIndex: 'price',
      key: 'price',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Space size="small">
          <Button type="link" size="small" onClick={() => openEdit(record)}>
            编辑
          </Button>
          <Popconfirm
            title="确认删除该套餐？"
            description="仍被组织引用的套餐无法删除。"
            onConfirm={() => deletePlan.mutate({ id: record.id })}
          >
            <Button type="link" size="small" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const formItems = (editing: boolean) => (
    <>
      <Form.Item
        name="code"
        label="套餐编码"
        rules={[
          { required: true, message: '请输入套餐编码' },
          {
            pattern: /^[a-z0-9-]+$/,
            message: '仅限小写字母、数字、中划线',
          },
        ]}
        extra={editing ? '编码创建后不可修改' : undefined}
      >
        <Input disabled={editing} placeholder="例如：standard" />
      </Form.Item>
      <Form.Item
        name="name"
        label="套餐名称"
        rules={[{ required: true, message: '请输入套餐名称' }]}
      >
        <Input maxLength={50} />
      </Form.Item>
      <Form.Item name="description" label="描述（可选）">
        <Input.TextArea rows={2} maxLength={200} />
      </Form.Item>
      <Form.Item
        name="limits"
        label="额度限制（JSON，可选）"
        rules={[
          {
            validator: (_, value?: string) => {
              if (!value?.trim()) return Promise.resolve();
              return parseLimits(value.trim())
                ? Promise.resolve()
                : Promise.reject(
                    new Error('JSON 不合法，需为 { "key": 数字 } 格式'),
                  );
            },
          },
        ]}
        extra='例如：{"maxApartments":50,"maxMembers":5}'
      >
        <Input.TextArea rows={3} placeholder='{"maxApartments":50}' />
      </Form.Item>
      <Form.Item name="price" label="月价格（元）">
        <InputNumber min={0} precision={2} style={{ width: '100%' }} />
      </Form.Item>
    </>
  );

  return (
    <Card title="套餐管理">
      <Space style={{ marginBottom: 16 }}>
        <Button
          type="primary"
          onClick={() => {
            form.resetFields();
            setCreateOpen(true);
          }}
        >
          新建套餐
        </Button>
      </Space>
      <Table<Plan>
        rowKey="id"
        loading={plansQuery.isLoading}
        columns={columns}
        dataSource={plans}
        pagination={false}
      />

      <Modal
        title="新建套餐"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createPlan.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          {formItems(false)}
        </Form>
      </Modal>

      <Modal
        title={`编辑套餐：${target?.name ?? ''}`}
        open={target !== null}
        onCancel={() => setTarget(null)}
        onOk={() => form.submit()}
        confirmLoading={updatePlan.isPending}
        destroyOnHidden={false}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          {formItems(true)}
        </Form>
      </Modal>
    </Card>
  );
}
