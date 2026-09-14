import { SnapshotChanges } from '../../components/SnapshotChanges';
import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useQueryClient } from '@tanstack/react-query';
import {
  useImportsControllerCorrect,
  useImportsControllerCorrectionHistory,
  useImportsControllerRevokePreview,
  useImportsControllerRevoke,
  type Lease,
  type Bill,
  type ImportCorrectionDto,
} from '@rental-hub/api-client';
import { BILL_CATEGORY, RENT_CYCLE, enumOptions } from '../../constants/enums';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 纠错与拆分明确区分；打开表单时固定版本，禁止覆盖新保存的资料。 */
export function ImportCorrectionActions({
  lease,
  bills,
  onRevoked,
}: {
  lease: Pick<
    Lease,
    | 'id'
    | 'importHandover'
    | 'startDate'
    | 'endDate'
    | 'rentAmount'
    | 'rentCycle'
  >;
  bills: Bill[];
  onRevoked: () => void;
}) {
  const [mode, setMode] = useState<'correct' | 'history' | 'revoke' | null>(
    null,
  );
  const [version, setVersion] = useState(0);
  const [form] = Form.useForm();
  const selectedBillId = Form.useWatch('billId', form) as string | undefined;
  const selectedBill = bills.find((bill) => bill.id === selectedBillId);
  const client = useQueryClient();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const history = useImportsControllerCorrectionHistory(lease.id, {
    query: { enabled: mode === 'history' },
  });
  const preview = useImportsControllerRevokePreview(lease.id, {
    query: { enabled: mode === 'revoke', staleTime: 0 },
  });
  const refresh = () => {
    void client.invalidateQueries({
      queryKey: ['/api/v1/staff/imports/history/handover'],
    });
    void client.invalidateQueries({
      queryKey: [`/api/v1/staff/imports/history/handover/${lease.id}/bills`],
    });
  };
  const correct = useImportsControllerCorrect({
    mutation: {
      onError: showError,
      onSuccess: () => {
        message.success(
          '已修正。租金起算、水电计费方式和起算读数需重新确认；金额纠错还需重新核实期初已收。',
        );
        refresh();
        setMode(null);
      },
    },
  });
  const revoke = useImportsControllerRevoke({
    mutation: {
      onError: showError,
      onSuccess: () => {
        message.success('已撤销，来源与版本历史已保留');
        refresh();
        setMode(null);
        onRevoked();
      },
    },
  });
  const openCorrection = () => {
    form.resetFields();
    setVersion(lease.importHandover?.revision ?? 0);
    form.setFieldsValue({
      rentAmount: lease.rentAmount,
      rentCycle: lease.rentCycle,
      startDate: dayjs(lease.startDate),
      endDate: lease.endDate ? dayjs(lease.endDate) : undefined,
      termType: lease.importHandover?.termType,
      occupancy: lease.importHandover?.occupancy,
      billMode: 'SPLIT',
    });
    setMode('correct');
  };
  const submit = (values: {
    reason: string;
    rentAmount: number;
    rentCycle: ImportCorrectionDto['rentCycle'];
    startDate: dayjs.Dayjs;
    endDate?: dayjs.Dayjs;
    termType: ImportCorrectionDto['termType'];
    occupancy: ImportCorrectionDto['occupancy'];
    roomId?: string;
    tenantId?: string;
    billId?: string;
    billMode: 'SPLIT' | 'REPLACE';
    items?: {
      name: string;
      category: NonNullable<
        ImportCorrectionDto['bills']
      >[number]['items'][number]['category'];
      amount: number;
      period: [dayjs.Dayjs, dayjs.Dayjs];
    }[];
  }) => {
    correct.mutate({
      leaseId: lease.id,
      data: {
        version,
        reason: values.reason,
        rentAmount: values.rentAmount,
        rentCycle: values.rentCycle,
        startDate: values.startDate.format('YYYY-MM-DD'),
        endDate: values.endDate?.format('YYYY-MM-DD'),
        termType: values.termType,
        occupancy: values.occupancy,
        ...(values.roomId ? { roomId: values.roomId } : {}),
        ...(values.tenantId ? { tenantId: values.tenantId } : {}),
        bills: values.billId
          ? [
              {
                billId: values.billId,
                mode: values.billMode,
                items: (values.items ?? []).map(({ period, ...item }) => ({
                  ...item,
                  periodStart: period[0].format('YYYY-MM-DD'),
                  periodEnd: period[1].format('YYYY-MM-DD'),
                })),
              },
            ]
          : undefined,
      },
    });
  };
  return (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        {lease.importHandover?.managementStatus === 'STAGED' && (
          <Button onClick={openCorrection}>资料修正／账单拆分</Button>
        )}
        <Button onClick={() => setMode('history')}>变更历史</Button>
        {lease.importHandover?.managementStatus === 'STAGED' && (
          <Button
            danger
            onClick={() => {
              form.resetFields();
              setMode('revoke');
            }}
          >
            撤销导入
          </Button>
        )}
      </Space>
      <Modal
        title="资料修正与账单拆分"
        width={720}
        open={mode === 'correct'}
        onCancel={() => setMode(null)}
        onOk={() => form.submit()}
        confirmLoading={correct.isPending}
        destroyOnHidden
      >
        <Alert
          type="warning"
          showIcon
          title="修正后需重新核实租金起算和水电规则；金额有误请选择金额纠错，期初已收不会自动补零。"
        />
        <Form form={form} layout="vertical" onFinish={submit}>
          <Form.Item
            name="occupancy"
            label="居住情况"
            rules={[{ required: true }]}
          >
            <Select
              options={['在住', '已退租', '待核实'].map((value) => ({
                value,
                label: value,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="termType"
            label="合同期限"
            rules={[{ required: true }]}
          >
            <Select
              options={['固定期限', '不定期', '待核实'].map((value) => ({
                value,
                label: value,
              }))}
            />
          </Form.Item>
          <Space align="start">
            <Form.Item
              name="startDate"
              label="起租日"
              rules={[{ required: true }]}
            >
              <DatePicker />
            </Form.Item>
            <Form.Item name="endDate" label="结束日">
              <DatePicker />
            </Form.Item>
          </Space>
          <Space align="start">
            <Form.Item
              name="rentAmount"
              label="每期租金"
              rules={[{ required: true }]}
            >
              <InputNumber min={0} precision={2} />
            </Form.Item>
            <Form.Item
              name="rentCycle"
              label="付款周期"
              rules={[{ required: true }]}
            >
              <Select
                style={{ width: 160 }}
                options={enumOptions(RENT_CYCLE)}
              />
            </Form.Item>
          </Space>
          <Form.Item name="billId" label="需要拆分或纠错的历史账单">
            <Select
              allowClear
              options={bills
                .filter(
                  (bill) =>
                    bill.source === 'HISTORY' &&
                    !['VOID', 'WRITTEN_OFF'].includes(bill.status),
                )
                .map((bill) => ({
                  value: bill.id,
                  label: `${bill.billingDate.slice(0, 10)} · ${bill.totalAmount} 元`,
                }))}
              onChange={(id) => {
                const bill = bills.find((item) => item.id === id);
                form.setFieldValue(
                  'items',
                  bill?.items?.map((item) => ({
                    name: item.name === '历史费用未拆分' ? '' : item.name,
                    category: item.category,
                    amount: item.amount,
                    period: [dayjs(item.periodStart), dayjs(item.periodEnd)],
                  })) ?? [],
                );
              }}
            />
          </Form.Item>
          {selectedBill && (
            <>
              <Typography.Paragraph>
                原应收 {selectedBill.totalAmount} 元，原期初已收{' '}
                {selectedBill.openingPaidAmount}{' '}
                元。拆分必须保持总额和期初已收不变。
              </Typography.Paragraph>
              <Form.Item name="billMode" label="修改方式">
                <Select
                  options={[
                    { value: 'SPLIT', label: '拆分费用（总额不变）' },
                    { value: 'REPLACE', label: '金额纠错（重新核实期初已收）' },
                  ]}
                />
              </Form.Item>
              <Form.List name="items">
                {(fields, { add, remove }) => (
                  <>
                    {fields.map((field) => (
                      <Space key={field.key} wrap align="start">
                        <Form.Item
                          name={[field.name, 'category']}
                          rules={[{ required: true }]}
                        >
                          <Select
                            aria-label="费用类别"
                            style={{ width: 100 }}
                            options={enumOptions(BILL_CATEGORY).filter(
                              (item) => item.value !== 'DEPOSIT',
                            )}
                          />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'name']}
                          rules={[{ required: true, whitespace: true }]}
                        >
                          <Input
                            aria-label="费用名称"
                            placeholder="费用名称"
                            style={{ width: 120 }}
                          />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'amount']}
                          rules={[{ required: true }]}
                        >
                          <InputNumber
                            aria-label="费用金额"
                            min={0}
                            precision={2}
                          />
                        </Form.Item>
                        <Form.Item
                          name={[field.name, 'period']}
                          rules={[{ required: true }]}
                        >
                          <DatePicker.RangePicker />
                        </Form.Item>
                        <Button danger onClick={() => remove(field.name)}>
                          移除
                        </Button>
                      </Space>
                    ))}
                    <Button onClick={() => add({ amount: 0 })}>增加费用</Button>
                  </>
                )}
              </Form.List>
            </>
          )}
          <Form.Item
            name="reason"
            label="修正原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title="变更历史"
        open={mode === 'history'}
        onCancel={() => setMode(null)}
        footer={null}
      >
        <Table
          rowKey="id"
          loading={history.isLoading}
          dataSource={history.data?.data ?? []}
          expandable={{
            expandedRowRender: (row) => (
              <SnapshotChanges before={row.before} after={row.after} />
            ),
          }}
          columns={[
            { title: '版本', dataIndex: 'version' },
            {
              title: '操作',
              dataIndex: 'action',
              render: (value: string) =>
                value === 'CORRECT'
                  ? '资料修正'
                  : value === 'REVOKE'
                    ? '撤销'
                    : value,
            },
            { title: '原因', dataIndex: 'reason' },
            { title: '时间', dataIndex: 'createdAt', render: formatDateTime },
          ]}
        />
      </Modal>
      <Modal
        title="撤销影响预览"
        open={mode === 'revoke'}
        onCancel={() => setMode(null)}
        confirmLoading={revoke.isPending}
        okButtonProps={{
          danger: true,
          disabled:
            !preview.data ||
            preview.isFetching ||
            !!preview.data.data.blockers.length,
        }}
        onOk={() => {
          void form
            .validateFields(['reason'])
            .then(({ reason }: { reason: string }) => {
              if (preview.data)
                revoke.mutate({
                  leaseId: lease.id,
                  data: {
                    version: preview.data.data.version,
                    scopeToken: preview.data.data.scopeToken,
                    reason,
                  },
                });
            });
        }}
      >
        {preview.data && (
          <>
            <Typography.Paragraph>
              将撤销本租约的 {preview.data.data.billIds.length} 笔账单和{' '}
              {preview.data.data.readingIds.length} 条读数，涉及{' '}
              {preview.data.data.batchIds.length}{' '}
              个批次。房间、租客、来源和历史版本保留。
            </Typography.Paragraph>
            {preview.data.data.blockers.map((reason) => (
              <Alert key={reason} type="error" title={reason} />
            ))}
          </>
        )}
        <Form form={form} layout="vertical">
          <Form.Item
            name="reason"
            label="撤销原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
