import { MeterTransitionFields } from '../../components/MeterTransitionFields';
import type { MeterTransitionDto } from '@rental-hub/api-client';
import { useMemo, useState } from 'react';
import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Table,
  Tabs,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { type Dayjs } from 'dayjs';
import { useNavigate } from 'react-router-dom';
import {
  useMasterLeasesControllerList,
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerList,
  type MasterLease,
  type RecordMasterMeterReadingResultDto,
} from '@rental-hub/api-client';
import { LEASE_STATUS } from '../../constants/enums';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  EmptyState,
  EnumStatusTag,
  PageCard,
  PageHeader,
} from '../../components';

interface RecordFormValues {
  readingDate: Dayjs;
  waterValue: number;
  powerValue: number;
  waterTransition?: MeterTransitionDto;
  powerTransition?: MeterTransitionDto;
  note?: string;
}

/** 历史读数按 拿房合同+日期 合并水电两条记录 */
interface HistoryRow {
  key: string;
  masterLeaseId: string;
  readingDate: string;
  waterValue?: number;
  powerValue?: number;
  note?: string | null;
}

/** 每份拿房合同的最近一次总表读数（列表按日期倒序，首个命中即最新） */
interface LastReadings {
  waterValue?: number;
  powerValue?: number;
  lastDate?: string;
}

function masterLeaseLabel(masterLease: MasterLease): string {
  const apartment = masterLease.apartment?.name ?? '未知公寓';
  const landlord = masterLease.landlord?.name ?? '未知房东';
  return `${apartment} - ${landlord}`;
}

export default function MasterMeterReadingPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const [form] = Form.useForm<RecordFormValues>();
  const [recording, setRecording] = useState<MasterLease | null>(null);
  const [historyLease, setHistoryLease] = useState<MasterLease | null>(null);

  const masterLeasesQuery = useMasterLeasesControllerList({ pageSize: 1000 });
  const masterLeases = useMemo(
    () => masterLeasesQuery.data?.data?.items ?? [],
    [masterLeasesQuery.data],
  );
  const activeMasterLeases = useMemo(
    () =>
      masterLeases.filter(
        (ml) =>
          (ml.status === 'ACTIVE' || ml.status === 'EXPIRED') &&
          ml.utilityBillingMode !== 'LANDLORD_BILL',
      ),
    [masterLeases],
  );

  const readingsQuery = useMeterReadingsControllerList({ pageSize: 1000 });
  const masterReadings = useMemo(
    () =>
      (readingsQuery.data?.data?.items ?? []).filter(
        (reading) => reading.masterLeaseId != null,
      ),
    [readingsQuery.data],
  );

  const lastReadingsMap = useMemo(() => {
    const map = new Map<string, LastReadings>();
    for (const reading of masterReadings) {
      const masterLeaseId = reading.masterLeaseId;
      const entry = map.get(masterLeaseId) ?? {};
      if (reading.meter?.type === 'WATER' && entry.waterValue === undefined) {
        entry.waterValue = reading.value;
      }
      if (reading.meter?.type === 'POWER' && entry.powerValue === undefined) {
        entry.powerValue = reading.value;
      }
      if (!entry.lastDate) entry.lastDate = reading.readingDate;
      map.set(masterLeaseId, entry);
    }
    return map;
  }, [masterReadings]);

  const historyRows = useMemo(() => {
    if (!historyLease) return [];
    const rows = new Map<string, HistoryRow>();
    for (const reading of masterReadings) {
      const masterLeaseId = reading.masterLeaseId;
      if (masterLeaseId !== historyLease.id) continue;
      const key = `${masterLeaseId}|${reading.readingDate}`;
      const row =
        rows.get(key) ??
        ({
          key,
          masterLeaseId,
          readingDate: reading.readingDate,
        } satisfies HistoryRow);
      if (reading.meter?.type === 'WATER') row.waterValue = reading.value;
      if (reading.meter?.type === 'POWER') row.powerValue = reading.value;
      row.note = [row.note, reading.note].filter(Boolean).join('；');
      rows.set(key, row);
    }
    return [...rows.values()];
  }, [masterReadings, historyLease]);

  const recordMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: (result) => {
        const detail = result.data as
          RecordMasterMeterReadingResultDto | undefined;
        const completed = detail?.completedExpenseIds?.length ?? 0;
        message.success(
          completed > 0
            ? `总表读数已录入，${completed} 笔应付水电已完成出账`
            : '总表读数已录入',
        );
        setRecording(null);
        void readingsQuery.refetch();
      },
      onError: showError,
    },
  });

  const handleRecord = async () => {
    if (!recording) return;
    const values = await form.validateFields();
    recordMutation.mutate({
      id: recording.id,
      data: {
        readingDate: values.readingDate.format('YYYY-MM-DD'),
        waterValue: values.waterValue,
        powerValue: values.powerValue,
        waterTransition: values.waterTransition?.kind
          ? values.waterTransition
          : undefined,
        powerTransition: values.powerTransition?.kind
          ? values.powerTransition
          : undefined,
        note: values.note || undefined,
      },
    });
  };

  const pendingColumns: ColumnsType<MasterLease> = [
    {
      title: '拿房合同',
      key: 'masterLease',
      render: (_, record) => masterLeaseLabel(record),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (value: string) => (
        <EnumStatusTag map={LEASE_STATUS} value={value} />
      ),
    },
    {
      title: '最近抄表日',
      key: 'lastDate',
      width: 115,
      render: (_, record) =>
        formatDate(lastReadingsMap.get(record.id)?.lastDate),
    },
    {
      title: '最近水表读数',
      key: 'lastWater',
      width: 110,
      align: 'right',
      render: (_, record) => lastReadingsMap.get(record.id)?.waterValue ?? '-',
    },
    {
      title: '最近电表读数',
      key: 'lastPower',
      width: 110,
      align: 'right',
      render: (_, record) => lastReadingsMap.get(record.id)?.powerValue ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      fixed: 'right',
      render: (_, record) => (
        <Button type="link" size="small" onClick={() => setRecording(record)}>
          录入读数
        </Button>
      ),
    },
  ];

  const allLeasesColumns: ColumnsType<MasterLease> = [
    {
      title: '拿房合同',
      key: 'masterLease',
      render: (_, record) => masterLeaseLabel(record),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (value: string) => (
        <EnumStatusTag map={LEASE_STATUS} value={value} />
      ),
    },
    {
      title: '最近抄表日',
      key: 'lastDate',
      width: 115,
      render: (_, record) =>
        formatDate(lastReadingsMap.get(record.id)?.lastDate),
    },
    {
      title: '最近水表读数',
      key: 'lastWater',
      width: 110,
      align: 'right',
      render: (_, record) => lastReadingsMap.get(record.id)?.waterValue ?? '-',
    },
    {
      title: '最近电表读数',
      key: 'lastPower',
      width: 110,
      align: 'right',
      render: (_, record) => lastReadingsMap.get(record.id)?.powerValue ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      fixed: 'right',
      render: (_, record) => (
        <Button
          type="link"
          size="small"
          onClick={() => setHistoryLease(record)}
        >
          查看历史
        </Button>
      ),
    },
  ];

  const historyModalColumns: ColumnsType<HistoryRow> = [
    {
      title: '抄表日期',
      dataIndex: 'readingDate',
      width: 115,
      render: formatDate,
    },
    {
      title: '水表读数',
      dataIndex: 'waterValue',
      width: 110,
      align: 'right',
      render: (v: number | undefined) => v ?? '-',
    },
    {
      title: '电表读数',
      dataIndex: 'powerValue',
      width: 110,
      align: 'right',
      render: (v: number | undefined) => v ?? '-',
    },
    {
      title: '备注',
      dataIndex: 'note',
      ellipsis: true,
      render: (v: string | null | undefined) => v || '-',
    },
  ];

  const recordingLast = recording
    ? lastReadingsMap.get(recording.id)
    : undefined;

  // 两个 Tab 数据源相同，共用同一份空态引导
  const emptyState = (
    <EmptyState
      icon="⚡"
      text="暂无总表；总表在拿房合同签约后配置"
      action={
        <Button type="primary" onClick={() => void navigate('/master-leases')}>
          查看拿房合同
        </Button>
      }
    />
  );

  return (
    <>
      <PageHeader
        title="总表抄表"
        sub="记录各拿房合同的水/电总表读数，用于生成房东水电应付账单。"
      />
      <PageCard>
        <Tabs
          items={[
            {
              key: 'pending',
              label: '待抄表',
              children: (
                <Table<MasterLease>
                  rowKey="id"
                  loading={masterLeasesQuery.isLoading}
                  columns={pendingColumns}
                  dataSource={activeMasterLeases}
                  scroll={{ x: 'max-content' }}
                  locale={{ emptyText: emptyState }}
                  pagination={{ pageSize: 20 }}
                />
              ),
            },
            {
              key: 'allLeases',
              label: '全部合同',
              children: (
                <Table<MasterLease>
                  rowKey="id"
                  loading={masterLeasesQuery.isLoading}
                  columns={allLeasesColumns}
                  dataSource={activeMasterLeases}
                  scroll={{ x: 'max-content' }}
                  locale={{ emptyText: emptyState }}
                  pagination={{ pageSize: 20 }}
                />
              ),
            },
          ]}
        />
      </PageCard>

      <Modal
        title={`录入总表读数${recording ? `（${masterLeaseLabel(recording)}）` : ''}`}
        open={!!recording}
        onOk={() => void handleRecord()}
        onCancel={() => setRecording(null)}
        confirmLoading={recordMutation.isPending}
        destroyOnHidden
        okText="提交"
        cancelText="取消"
      >
        {recording && (
          <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
            上次读数：水表 {recordingLast?.waterValue ?? '-'} / 电表{' '}
            {recordingLast?.powerValue ?? '-'}
            ；录入后将自动重算待补齐的应付水电。
          </Typography.Paragraph>
        )}
        <Form<RecordFormValues>
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{
            readingDate: dayjs(),
            waterValue: recordingLast?.waterValue ?? undefined,
            powerValue: recordingLast?.powerValue ?? undefined,
          }}
        >
          <Form.Item
            name="readingDate"
            label="抄表日期"
            rules={[{ required: true, message: '请选择抄表日期' }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="waterValue"
            label="水表读数"
            rules={[
              { required: true, message: '请输入水表读数' },
              {
                warningOnly: true,
                validator: (_, value: number | undefined) =>
                  value !== undefined &&
                  recordingLast?.waterValue != null &&
                  value < recordingLast.waterValue
                    ? Promise.reject(
                        new Error('小于最近水表读数，请确认是否录入错误'),
                      )
                    : Promise.resolve(),
              },
            ]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="powerValue"
            label="电表读数"
            rules={[
              { required: true, message: '请输入电表读数' },
              {
                warningOnly: true,
                validator: (_, value: number | undefined) =>
                  value !== undefined &&
                  recordingLast?.powerValue != null &&
                  value < recordingLast.powerValue
                    ? Promise.reject(
                        new Error('小于最近电表读数，请确认是否录入错误'),
                      )
                    : Promise.resolve(),
              },
            ]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <MeterTransitionFields name="waterTransition" label="水表" />
          <MeterTransitionFields name="powerTransition" label="电表" />
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={`历史读数${historyLease ? `（${masterLeaseLabel(historyLease)}）` : ''}`}
        open={!!historyLease}
        onCancel={() => setHistoryLease(null)}
        footer={null}
        destroyOnHidden
        width={640}
      >
        <Table<HistoryRow>
          rowKey="key"
          size="small"
          loading={readingsQuery.isLoading}
          columns={historyModalColumns}
          dataSource={historyRows}
          pagination={{ pageSize: 10 }}
        />
      </Modal>
    </>
  );
}
