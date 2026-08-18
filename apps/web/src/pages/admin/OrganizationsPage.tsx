import { useState } from 'react';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link, useNavigate } from 'react-router-dom';
import {
  AdminOrganizationsControllerListOrganizationsStatus,
  useAdminOrganizationsControllerCreateOrganization,
  useAdminOrganizationsControllerListOrganizations,
  useAdminPlansControllerListPlans,
  type AdminCreateOrganizationDto,
  type AdminOrganizationsControllerListOrganizationsParams,
} from '@rental-hub/api-client';
import { ORGANIZATION_STATUS, enumTag } from '../../constants/enums';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 后端 AdminOrganizationListItem（生成类型为 {[key: string]: unknown}，这里与 admin-organizations.service.ts 对齐） */
interface AdminOrgListItem {
  id: string;
  name: string;
  status: string;
  plan: { id: string; code: string; name: string } | null;
  planExpiresAt: string | null;
  memberCount: number;
  apartmentCount: number;
  createdAt: string;
}

const STATUS_OPTIONS = [
  {
    label: '正常',
    value: AdminOrganizationsControllerListOrganizationsStatus.ACTIVE,
  },
  {
    label: '已停用',
    value: AdminOrganizationsControllerListOrganizationsStatus.SUSPENDED,
  },
];

/** 平台组织管理：列表 + 搜索过滤 + 代建组织 */
export default function OrganizationsPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<string>();
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm<AdminCreateOrganizationDto>();

  const params: AdminOrganizationsControllerListOrganizationsParams = {
    keyword: keyword || undefined,
    status:
      (status as AdminOrganizationsControllerListOrganizationsParams['status']) ??
      undefined,
  };
  const orgsQuery = useAdminOrganizationsControllerListOrganizations(params);
  const organizations = (orgsQuery.data?.data ??
    []) as unknown as AdminOrgListItem[];

  const plansQuery = useAdminPlansControllerListPlans();
  const planOptions = (plansQuery.data?.data ?? []).map((plan) => ({
    label: plan.name,
    value: plan.id,
  }));

  const createOrg = useAdminOrganizationsControllerCreateOrganization({
    mutation: {
      onSuccess: () => {
        message.success('组织已创建');
        setCreateOpen(false);
        form.resetFields();
        void orgsQuery.refetch();
      },
      onError: showError,
    },
  });

  const columns: ColumnsType<AdminOrgListItem> = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      render: (value: string, record) => (
        <Link to={`/admin/organizations/${record.id}`}>{value}</Link>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => enumTag(ORGANIZATION_STATUS, value),
    },
    {
      title: '套餐',
      key: 'plan',
      render: (_, record) => record.plan?.name ?? '-',
    },
    { title: '成员数', dataIndex: 'memberCount', key: 'memberCount' },
    { title: '公寓数', dataIndex: 'apartmentCount', key: 'apartmentCount' },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          onClick={() => void navigate(`/admin/organizations/${record.id}`)}
        >
          详情
        </Button>
      ),
    },
  ];

  return (
    <Card title="组织管理">
      <Space style={{ marginBottom: 16 }} wrap>
        <Input.Search
          allowClear
          placeholder="按名称搜索"
          style={{ width: 240 }}
          onSearch={(value) => setKeyword(value.trim())}
        />
        <Select
          allowClear
          placeholder="状态"
          style={{ width: 140 }}
          options={STATUS_OPTIONS}
          value={status}
          onChange={(value) => setStatus(value)}
        />
        <Button type="primary" onClick={() => setCreateOpen(true)}>
          新建组织
        </Button>
      </Space>
      <Table<AdminOrgListItem>
        rowKey="id"
        loading={orgsQuery.isLoading}
        columns={columns}
        dataSource={organizations}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="新建组织"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createOrg.isPending}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => createOrg.mutate({ data: values })}
        >
          <Form.Item
            name="name"
            label="组织名称"
            rules={[{ required: true, message: '请输入组织名称' }]}
          >
            <Input placeholder="例如：某某公寓管理公司" />
          </Form.Item>
          <Form.Item
            name="ownerPhone"
            label="owner 手机号"
            rules={[{ required: true, message: '请输入 owner 手机号' }]}
            extra="手机号未注册时将自动开户"
          >
            <Input maxLength={11} />
          </Form.Item>
          <Form.Item name="ownerUsername" label="owner 用户名（选填）">
            <Input placeholder="仅自动开户时生效，默认为手机号" />
          </Form.Item>
          <Form.Item
            name="ownerPassword"
            label="初始密码（选填）"
            rules={[{ min: 6, message: '至少 6 位' }]}
          >
            <Input.Password placeholder="仅自动开户时生效，默认 123456" />
          </Form.Item>
          <Form.Item name="planId" label="套餐（选填）">
            <Select allowClear options={planOptions} placeholder="选择套餐" />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
