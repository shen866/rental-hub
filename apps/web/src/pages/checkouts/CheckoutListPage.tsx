import { useState } from 'react';
import { Button, Card, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from 'react-router-dom';
import {
  useCheckoutsControllerList,
} from '@rental-hub/api-client';
import type {
  Checkout,
  CheckoutsControllerListParams,
} from '@rental-hub/api-client';
import {
  CHECKOUT_STATUS,
  enumTag,
} from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';

/** 退房验收单列表（F-5）：租客侧退租与房东侧退房共用，支持状态筛选 */
export default function CheckoutListPage() {
  const [status, setStatus] = useState<string>();

  const params: CheckoutsControllerListParams = {
    ...(status
      ? { status: status as CheckoutsControllerListParams['status'] }
      : {}),
  };
  const { data, isLoading } = useCheckoutsControllerList(params);
  const checkouts = data?.data ?? [];

  const columns: ColumnsType<Checkout> = [
    {
      title: '类型',
      key: 'type',
      width: 90,
      render: (_, record) =>
        record.leaseId ? (
          <Tag color="blue">租客退租</Tag>
        ) : (
          <Tag color="purple">房东退房</Tag>
        ),
    },
    {
      title: '关联对象',
      key: 'target',
      render: (_, record) => {
        if (record.lease) {
          return `${record.lease.room?.apartment?.name ?? ''}-${record.lease.room?.roomNo ?? ''}（${record.lease.tenant?.name ?? ''}）`;
        }
        if (record.masterLease) {
          return `${record.masterLease.apartment?.name ?? ''}（房东：${record.masterLease.landlord?.name ?? ''}）`;
        }
        return '-';
      },
    },
    {
      title: '退租/退房日期',
      dataIndex: 'terminateDate',
      key: 'terminateDate',
      render: (value: string | null) => formatDate(value),
    },
    {
      title: '损坏扣款',
      dataIndex: 'damageDeduction',
      key: 'damageDeduction',
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => enumTag(CHECKOUT_STATUS, value),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => formatDate(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => <Link to={`/checkouts/${record.id}`}>详情</Link>,
    },
  ];

  return (
    <Card
      title="退房验收单"
      extra={
        <Space>
          <Select
            allowClear
            placeholder="按状态筛选"
            style={{ width: 140 }}
            options={Object.entries(CHECKOUT_STATUS).map(([value, item]) => ({
              label: item.label,
              value,
            }))}
            value={status}
            onChange={(value) => setStatus(value)}
          />
        </Space>
      }
    >
      <Table<Checkout>
        rowKey="id"
        loading={isLoading}
        dataSource={checkouts}
        columns={columns}
        pagination={{ pageSize: 20 }}
      />
    </Card>
  );
}
