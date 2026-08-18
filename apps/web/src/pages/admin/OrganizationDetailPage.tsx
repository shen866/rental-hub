import { useState } from 'react';
import {
  App,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { Link, useParams } from 'react-router-dom';
import {
  AdminUpdateOrganizationDtoStatus,
  useAdminOrganizationsControllerGetOrganizationDetail,
  useAdminOrganizationsControllerListMembers,
  useAdminOrganizationsControllerUpdateOrganization,
  useAdminPlansControllerListPlans,
  type AdminUpdateOrganizationDto,
  type Organization,
} from '@rental-hub/api-client';
import {
  ORGANIZATION_STATUS,
  ORG_MEMBER_STATUS,
  enumTag,
} from '../../constants/enums';
import { formatDate, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 组织详情 = 组织实体 + 用量统计（生成类型 data 为 void，这里与后端返回对齐） */
interface OrganizationUsage {
  memberCount: number;
  apartmentCount: number;
  leaseCount: number;
  billCount: number;
}

type OrganizationDetail = Organization & { usage: OrganizationUsage };

/** 平台视角成员列表项 */
interface AdminMemberItem {
  id: string;
  status: string;
  createdAt: string;
  user: { id: string; phone: string; username: string };
  role: { id: string; code: string; name: string } | null;
}

interface EditFormValues {
  name?: string;
  status?: AdminUpdateOrganizationDto['status'];
  planId?: string | null;
  planExpiresAt?: Dayjs | null;
}

const STATUS_OPTIONS = [
  { label: '正常', value: AdminUpdateOrganizationDtoStatus.ACTIVE },
  { label: '已停用', value: AdminUpdateOrganizationDtoStatus.SUSPENDED },
];

/** 平台组织详情：基础信息 + 用量 + 成员列表，可编辑名称/状态/套餐 */
export default function OrganizationDetailPage() {
  const { id = '' } = useParams();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [editOpen, setEditOpen] = useState(false);
  const [form] = Form.useForm<EditFormValues>();

  const detailQuery = useAdminOrganizationsControllerGetOrganizationDetail(id);
  const detail = detailQuery.data?.data as unknown as
    OrganizationDetail | undefined;

  const membersQuery = useAdminOrganizationsControllerListMembers(id);
  const members = (membersQuery.data?.data ??
    []) as unknown as AdminMemberItem[];

  const plansQuery = useAdminPlansControllerListPlans();
  const planOptions = (plansQuery.data?.data ?? []).map((plan) => ({
    label: plan.name,
    value: plan.id,
  }));

  const updateOrg = useAdminOrganizationsControllerUpdateOrganization({
    mutation: {
      onSuccess: () => {
        message.success('组织已更新');
        setEditOpen(false);
        void detailQuery.refetch();
      },
      onError: showError,
    },
  });

  const openEdit = () => {
    if (!detail) return;
    form.setFieldsValue({
      name: detail.name,
      status: detail.status,
      planId: detail.planId ?? null,
      planExpiresAt: detail.planExpiresAt ? dayjs(detail.planExpiresAt) : null,
    });
    setEditOpen(true);
  };

  const handleSubmit = (values: EditFormValues) => {
    const data: AdminUpdateOrganizationDto = {
      name: values.name,
      status: values.status,
      planId: values.planId ?? null,
      planExpiresAt: values.planExpiresAt
        ? values.planExpiresAt.format('YYYY-MM-DD')
        : null,
    };
    updateOrg.mutate({ id, data });
  };

  const memberColumns: ColumnsType<AdminMemberItem> = [
    {
      title: '用户名',
      key: 'username',
      render: (_, record) => record.user.username,
    },
    {
      title: '手机号',
      key: 'phone',
      render: (_, record) => record.user.phone,
    },
    {
      title: '角色',
      key: 'role',
      render: (_, record) =>
        record.role ? <Tag color="blue">{record.role.name}</Tag> : '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => enumTag(ORG_MEMBER_STATUS, value),
    },
    {
      title: '加入时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => formatDateTime(value),
    },
  ];

  return (
    <>
      <Card
        title="组织详情"
        extra={
          <Space>
            <Link to="/admin/organizations">返回列表</Link>
            <Button type="primary" onClick={openEdit}>
              编辑
            </Button>
          </Space>
        }
        style={{ marginBottom: 16 }}
        loading={detailQuery.isLoading}
      >
        {detail && (
          <Descriptions column={3} bordered size="small">
            <Descriptions.Item label="名称">{detail.name}</Descriptions.Item>
            <Descriptions.Item label="状态">
              {enumTag(ORGANIZATION_STATUS, detail.status)}
            </Descriptions.Item>
            <Descriptions.Item label="套餐">
              {detail.plan?.name ?? '-'}
            </Descriptions.Item>
            <Descriptions.Item label="套餐到期时间">
              {detail.planExpiresAt
                ? formatDate(detail.planExpiresAt)
                : '长期有效'}
            </Descriptions.Item>
            <Descriptions.Item label="创建时间">
              {formatDateTime(detail.createdAt)}
            </Descriptions.Item>
            <Descriptions.Item label="更新时间">
              {formatDateTime(detail.updatedAt)}
            </Descriptions.Item>
            <Descriptions.Item label="成员数">
              {detail.usage.memberCount}
            </Descriptions.Item>
            <Descriptions.Item label="公寓数">
              {detail.usage.apartmentCount}
            </Descriptions.Item>
            <Descriptions.Item label="租约数">
              {detail.usage.leaseCount}
            </Descriptions.Item>
            <Descriptions.Item label="账单数">
              {detail.usage.billCount}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>

      <Card title="成员列表">
        <Table<AdminMemberItem>
          rowKey="id"
          loading={membersQuery.isLoading}
          columns={memberColumns}
          dataSource={members}
          pagination={{ pageSize: 20 }}
        />
      </Card>

      <Modal
        title="编辑组织"
        open={editOpen}
        onCancel={() => setEditOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={updateOrg.isPending}
        destroyOnHidden={false}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item
            name="name"
            label="组织名称"
            rules={[{ required: true, message: '请输入组织名称' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="status" label="状态">
            <Select options={STATUS_OPTIONS} />
          </Form.Item>
          <Form.Item name="planId" label="套餐" extra="清空表示取消订阅">
            <Select allowClear options={planOptions} placeholder="选择套餐" />
          </Form.Item>
          <Form.Item
            name="planExpiresAt"
            label="套餐到期时间"
            extra="清空表示长期有效"
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
