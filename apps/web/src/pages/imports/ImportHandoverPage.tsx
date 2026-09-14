import { ImportBulkHistory } from './ImportBulkHistory';
import { useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Form,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  getImportsControllerHandoversQueryKey,
  useImportsControllerHandovers,
  useImportsControllerBulkPublish,
  useImportsControllerBulkHandover,
} from '@rental-hub/api-client';
import type {
  ImportHandoverItemDto,
  ImportBulkItemDto,
  ImportHandoverDto,
} from '@rental-hub/api-client';
import {
  EmptyState,
  PageCard,
  PageHeader,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
} from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useErrorMessage } from '../../lib/http';
import { LeaseHandoverDrawer } from './LeaseHandoverDrawer';
import { ImportBulkSaveModal } from './ImportBulkSaveModal';
import { ImportOpeningBillsModal } from './ImportOpeningBillsModal';

type Segment = 'pending' | 'ready' | 'managed' | 'all';
const LABELS: Record<Segment, string> = {
  pending: '待完善',
  ready: '可启用',
  managed: '已启用 / 已归档',
  all: '全部',
};

function matchesSegment(item: ImportHandoverItemDto, segment: Segment) {
  if (segment === 'ready') return item.canPublish;
  if (segment === 'managed')
    return item.lease.importHandover?.managementStatus === 'MANAGED';
  if (segment === 'pending') return item.blockers.length > 0;
  return true;
}

/** 同一任务内处理缺失项、应用共用规则并逐份启用；保留失败项以便继续处理。 */
export function ImportHandoverPanel({
  batchId,
  initialLeaseId,
}: {
  batchId?: string;
  initialLeaseId?: string | null;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [segment, setSegment] = useState<Segment | null>(null);
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    initialLeaseId ?? null,
  );
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const { setPage, pagination } = usePagination();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [openingOpen, setOpeningOpen] = useState(false);
  const [results, setResults] = useState<ImportBulkItemDto[]>([]);
  const [rulesForm] = Form.useForm<ImportHandoverDto>();
  const { data, isLoading, isError, refetch } = useImportsControllerHandovers(
    batchId ? { batchId } : undefined,
  );
  const items = useMemo(() => data?.data ?? [], [data]);
  const counts = {
    pending: items.filter((item) => matchesSegment(item, 'pending')).length,
    ready: items.filter((item) => matchesSegment(item, 'ready')).length,
    managed: items.filter((item) => matchesSegment(item, 'managed')).length,
    all: items.length,
  };
  const allManaged = items.length > 0 && counts.managed === items.length;
  const activeSegment =
    segment ??
    (counts.pending
      ? 'pending'
      : counts.ready
        ? 'ready'
        : counts.managed
          ? 'managed'
          : 'all');
  const filtered = items.filter(
    (item) =>
      matchesSegment(item, activeSegment) &&
      `${item.lease.room?.apartment?.name} ${item.lease.room?.roomNo} ${item.lease.tenant?.name} ${item.lease.importHandover?.leaseRef}`.includes(
        keyword.trim(),
      ),
  );
  const selected = items.filter((item) => selectedKeys.includes(item.lease.id));
  const ready = (selected.length ? selected : items)
    .filter((item) => item.canPublish)
    .slice(0, 100);
  const editable = selected.filter(
    (item) =>
      item.lease.importHandover?.managementStatus !== 'MANAGED' &&
      item.lease.importHandover?.occupancy === '在住',
  );
  const selectedItem = items.find((item) => item.lease.id === selectedId);
  const unverifiedTotal = items.reduce(
    (sum, item) => sum + item.unverifiedBillCount,
    0,
  );
  const pendingSelected = selected.filter(
    (item) =>
      matchesSegment(item, 'pending') &&
      item.lease.importHandover?.managementStatus !== 'MANAGED',
  );
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: getImportsControllerHandoversQueryKey(),
    });

  const finish = (response: { data: ImportBulkItemDto[] }) => {
    setResults(response.data);
    setSegment(null);
    setPage(1);
    setSelectedKeys(
      response.data.filter((item) => !item.success).map((item) => item.leaseId),
    );
    setRulesOpen(false);
    setPublishOpen(false);
    setSaveOpen(false);
    void refresh();
    message.info(
      `成功 ${response.data.filter((item) => item.success).length} 份，失败 ${response.data.filter((item) => !item.success).length} 份`,
    );
  };
  const publishMutation = useImportsControllerBulkPublish({
    mutation: {
      onSuccess: finish,
      onError: showError,
      onSettled: () => {
        void refresh();
      },
    },
  });
  const rulesMutation = useImportsControllerBulkHandover({
    mutation: {
      onSuccess: finish,
      onError: showError,
      onSettled: () => {
        void refresh();
      },
    },
  });
  const busy = publishMutation.isPending || rulesMutation.isPending;

  /** 表单先验证再提交，失败字段保留在原位，不丢失用户选择。 */
  const applyRules = async () => {
    try {
      const values = await rulesForm.validateFields();
      if (!values.waterBillingMode && !values.powerBillingMode) {
        message.warning('请至少选择一项水电规则');
        return;
      }
      rulesMutation.mutate({
        data: {
          leaseIds: editable.map((item) => item.lease.id),
          values: { ...values, confirmed: true },
        },
      });
    } catch {
      /* antd 在字段旁展示校验错误。 */
    }
  };

  /** 保存后重新读取任务，跳过已处理项；没有其他待处理租约时关闭抽屉。 */
  const nextLease = async () => {
    const response = await refetch();
    const next = response.data?.data.find(
      (item) => item.lease.id !== selectedId && item.blockers.length > 0,
    );
    setSelectedId(next?.lease.id ?? null);
  };

  const columns: ColumnsType<ImportHandoverItemDto> = [
    {
      title: '房间 · 租客',
      key: 'room',
      render: (_, item) => (
        <RoomTenantCell
          title={item.lease.room?.roomNo ?? '-'}
          tenant={item.lease.tenant?.name ?? '待补录租客'}
          sub={item.lease.room?.apartment?.name ?? ''}
        />
      ),
    },
    {
      title: '来源编号',
      key: 'ref',
      render: (_, item) => item.lease.importHandover?.leaseRef,
    },
    {
      title: '待处理事项',
      key: 'blockers',
      render: (_, item) => (
        <Space wrap>
          {item.blockers.length ? (
            item.blockers.map((blocker) => (
              <Tag color="gold" key={blocker}>
                {blocker}
              </Tag>
            ))
          ) : (
            <Tag color="green">
              {item.canPublish
                ? '可启用'
                : item.lease.importHandover?.occupancy === '已退租'
                  ? '已归档'
                  : '已启用'}
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      render: (_, item) => (
        <Button disabled={busy} onClick={() => setSelectedId(item.lease.id)}>
          {item.blockers.length ? '补充资料' : '查看资料'}
        </Button>
      ),
    },
  ];

  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      {isError && (
        <Alert
          type="error"
          showIcon
          title="任务数据加载失败"
          action={<Button onClick={() => void refetch()}>重试</Button>}
        />
      )}
      <Alert
        type={allManaged ? 'success' : 'info'}
        showIcon
        title={
          allManaged
            ? `本任务已保存的 ${counts.managed} 份租约均已启用或归档`
            : `共 ${counts.all} 份租约，${counts.ready} 份可启用，${counts.pending} 份待完善，${counts.managed} 份已启用或归档`
        }
        description={
          allManaged
            ? '这些资料已进入日常管理。原文件中未通过校验的行仍需修正后补传。'
            : '已保存的数据可稍后继续处理。只有确认启用的数据才会进入租约、账单和日常管理。'
        }
        action={
          allManaged && (
            <Link to="/leases">
              <Button>查看租约</Button>
            </Link>
          )
        }
      />
      {results.length > 0 && (
        <Alert
          type={results.some((item) => !item.success) ? 'warning' : 'success'}
          showIcon
          title={`本次成功 ${results.filter((item) => item.success).length} 份，失败 ${results.filter((item) => !item.success).length} 份`}
          description={results
            .filter((item) => !item.success)
            .map((result) => (
              <Typography.Paragraph key={result.leaseId}>
                {items.find((item) => item.lease.id === result.leaseId)?.lease
                  .room?.roomNo ?? result.leaseId}
                ：{result.error}
              </Typography.Paragraph>
            ))}
        />
      )}
      <Space wrap>
        <SegmentedFilter
          items={(Object.keys(LABELS) as Segment[]).map((key) => ({
            key,
            label: LABELS[key],
            count: counts[key],
          }))}
          value={activeSegment}
          onChange={(key) => {
            setSegment(key as Segment);
            setPage(1);
            setSelectedKeys([]);
          }}
        />
        <SearchInput
          placeholder="搜索公寓、房间、租客或来源编号"
          value={keyword}
          onChange={(value) => {
            setKeyword(value);
            setPage(1);
            setSelectedKeys([]);
          }}
        />
      </Space>
      <Space wrap>
        {activeSegment === 'pending' && (
          <Button
            disabled={
              !pendingSelected.length ||
              pendingSelected.length > 100 ||
              busy ||
              isLoading ||
              isError
            }
            onClick={() => setSaveOpen(true)}
          >
            批量保存资料（{pendingSelected.length}）
          </Button>
        )}
        <Button
          disabled={!editable.length || editable.length > 100 || busy}
          onClick={() => setRulesOpen(true)}
        >
          批量填写水电规则（{editable.length}）
        </Button>
        <Button
          disabled={isLoading || isError}
          onClick={() => setOpeningOpen(true)}
        >
          批量核实期初已收（{unverifiedTotal}）
        </Button>
        <Button
          type="primary"
          disabled={!ready.length || isLoading || isError || busy}
          onClick={() => setPublishOpen(true)}
        >
          确认启用 {ready.length} 份
        </Button>
        {selected.length > 0 && (
          <Button onClick={() => setSelectedKeys([])}>
            取消选择 {selected.length} 份
          </Button>
        )}
        <Typography.Text type="secondary">
          每次最多处理 100 份；已确认的水电规则保留。
        </Typography.Text>
      </Space>
      <Table
        rowKey={(item) => item.lease.id}
        columns={columns}
        dataSource={filtered}
        loading={isLoading}
        rowSelection={{
          selectedRowKeys: selectedKeys,
          onChange: setSelectedKeys,
          getCheckboxProps: (item) => ({
            disabled:
              busy || item.lease.importHandover?.managementStatus === 'MANAGED',
          }),
        }}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <EmptyState text="此分类暂无租约" /> }}
        pagination={{
          ...pagination,
          total: filtered.length,
          showTotal: (total) => `共 ${total} 份`,
        }}
      />
      <LeaseHandoverDrawer
        key={selectedId ?? 'closed'}
        lease={selectedItem?.lease ?? null}
        blockers={selectedItem?.blockers}
        summary={selectedItem?.summary}
        onClose={() => setSelectedId(null)}
        onSavedNext={() => void nextLease()}
      />
      {saveOpen && (
        <ImportBulkSaveModal
          items={pendingSelected}
          onClose={() => setSaveOpen(false)}
          onFinish={finish}
        />
      )}
      {openingOpen && (
        <ImportOpeningBillsModal
          leases={items}
          batchId={batchId}
          onClose={() => setOpeningOpen(false)}
        />
      )}
      <Modal
        title={`确认启用 ${ready.length} 份租约`}
        open={publishOpen}
        onCancel={() => !busy && setPublishOpen(false)}
        confirmLoading={publishMutation.isPending}
        okText="确认启用"
        onOk={() =>
          publishMutation.mutate({
            data: { leaseIds: ready.map((item) => item.lease.id) },
          })
        }
      >
        <Typography.Paragraph>
          请核对旧账覆盖范围、首个新租金账期和水电起算读数。确认后，这些租约及关联账单将进入日常管理；已退租租约将归档。
        </Typography.Paragraph>
        <Typography.Paragraph>
          尚待完善的 {items.filter((item) => item.blockers.length).length}{' '}
          份租约继续保存在当前任务中。
        </Typography.Paragraph>
        <Table
          size="small"
          rowKey={(item) => item.lease.id}
          dataSource={ready}
          pagination={{ pageSize: 5 }}
          columns={[
            {
              title: '房间',
              render: (_, item) =>
                `${item.lease.room?.apartment?.name ?? ''} ${item.lease.room?.roomNo ?? ''}`,
            },
            {
              title: '已确认收费范围',
              render: (_, item) => (
                <Space orientation="vertical">
                  {item.summary.map((line) => (
                    <Typography.Text key={line}>{line}</Typography.Text>
                  ))}
                </Space>
              ),
            },
          ]}
        />
      </Modal>
      <Modal
        title={`为 ${editable.length} 份租约补充水电规则`}
        open={rulesOpen}
        onCancel={() => !busy && setRulesOpen(false)}
        confirmLoading={rulesMutation.isPending}
        okText="确认应用"
        onOk={() => void applyRules()}
      >
        <Alert
          type="info"
          showIcon
          title="只填未确认的项目。按表计费需逐房核实起算读数，请在补充资料中办理。"
          style={{ marginBottom: 16 }}
        />
        <Form form={rulesForm} layout="vertical">
          {(['water', 'power'] as const).map((prefix) => (
            <div key={prefix}>
              <Form.Item
                name={`${prefix}BillingMode`}
                label={`${prefix === 'water' ? '水' : '电'}费方式`}
              >
                <Select
                  allowClear
                  placeholder="本次不修改"
                  options={[
                    { value: 'INCLUDED', label: '包含在租金内' },
                    { value: 'FIXED', label: '固定费用' },
                  ]}
                />
              </Form.Item>
              <Form.Item noStyle shouldUpdate>
                {() =>
                  rulesForm.getFieldValue(`${prefix}BillingMode`) ===
                    'FIXED' && (
                    <Form.Item
                      name={`${prefix}FixedAmount`}
                      label="每租金账期固定金额"
                      rules={[{ required: true, message: '请输入固定金额' }]}
                    >
                      <InputNumber
                        min={0}
                        max={99999999}
                        precision={2}
                        prefix="￥"
                      />
                    </Form.Item>
                  )
                }
              </Form.Item>
            </div>
          ))}
        </Form>
      </Modal>
    </Space>
  );
}

/** 独立入口与导入任务复用同一检查面板。 */
export default function ImportHandoverPage() {
  const [params] = useSearchParams();
  return (
    <div>
      <ImportBulkHistory />
      <PageHeader
        title="检查并启用"
        sub="集中补齐缺失资料，确认后开始日常管理。"
        actions={
          <Link to="/imports/history">
            <Button>返回数据导入</Button>
          </Link>
        }
      />
      <PageCard>
        <ImportHandoverPanel
          batchId={params.get('batchId') ?? undefined}
          initialLeaseId={params.get('leaseId')}
        />
      </PageCard>
    </div>
  );
}
