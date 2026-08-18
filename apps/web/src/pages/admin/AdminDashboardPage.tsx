import { Card, Col, Row, Statistic, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useAdminStatsControllerGetOverview } from '@rental-hub/api-client';
import { ORGANIZATION_STATUS, enumTag } from '../../constants/enums';

/** 后端 StatsOverview（生成类型为 {[key: string]: unknown}，这里与 admin-stats.service.ts 对齐） */
interface OrganizationUsageRow {
  organizationId: string;
  organizationName: string;
  status: string;
  memberCount: number;
  apartmentCount: number;
  leaseCount: number;
  billCount: number;
}

interface StatsOverview {
  organizationTotal: number;
  organizationActive: number;
  userTotal: number;
  organizations: OrganizationUsageRow[];
}

const columns: ColumnsType<OrganizationUsageRow> = [
  { title: '组织名称', dataIndex: 'organizationName', key: 'organizationName' },
  {
    title: '状态',
    dataIndex: 'status',
    key: 'status',
    render: (value: string) => enumTag(ORGANIZATION_STATUS, value),
  },
  { title: '成员数', dataIndex: 'memberCount', key: 'memberCount' },
  { title: '公寓数', dataIndex: 'apartmentCount', key: 'apartmentCount' },
  { title: '租约数', dataIndex: 'leaseCount', key: 'leaseCount' },
  { title: '账单数', dataIndex: 'billCount', key: 'billCount' },
];

/** 运营概览：平台用量看板 */
export default function AdminDashboardPage() {
  const overviewQuery = useAdminStatsControllerGetOverview();
  const overview = overviewQuery.data?.data as unknown as
    StatsOverview | undefined;

  return (
    <>
      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col span={8}>
          <Card loading={overviewQuery.isLoading}>
            <Statistic title="组织总数" value={overview?.organizationTotal} />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={overviewQuery.isLoading}>
            <Statistic title="活跃组织" value={overview?.organizationActive} />
          </Card>
        </Col>
        <Col span={8}>
          <Card loading={overviewQuery.isLoading}>
            <Statistic title="用户总数" value={overview?.userTotal} />
          </Card>
        </Col>
      </Row>
      <Card title="各组织用量">
        <Table<OrganizationUsageRow>
          rowKey="organizationId"
          loading={overviewQuery.isLoading}
          columns={columns}
          dataSource={overview?.organizations ?? []}
          pagination={{ pageSize: 20 }}
        />
      </Card>
    </>
  );
}
