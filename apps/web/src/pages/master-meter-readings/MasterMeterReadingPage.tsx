import { useMemo, useState } from 'react';
import {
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
  Tabs,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { type Dayjs } from 'dayjs';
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
import { EnumStatusTag, PageCard, PageHeader } from '../../components';

interface RecordFormValues {
  readingDate: Dayjs;
  waterValue: number;
  powerValue: number;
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
  const [form] = Form.useForm<RecordFormValues>();
  const [recording, setRecording] = useState<MasterLease | null>(null);
  const [historyLeaseId, setHistoryLeaseId] = useState<string>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);

  const masterLeasesQuery = useMasterLeasesControllerList();
  const masterLeases = useMemo(
    () => masterLeasesQuery.data?.data ?? [],
    [masterLeasesQuery.data],
  );
  const activeMasterLeases = useMemo(
    () =>
      // 房东直缴无需抄表，不出现在待抄表列表
      masterLeases.filter(
        (ml) =>
          (ml.status === 'ACTIVE' || ml.status === 'EXPIRED') &&
          ml.utilityBillingMode !== 'LANDLORD_BILL',
      ),
    [masterLeases],
  );

  const readingsQuery = useMeterReadingsControllerList();
  const masterReadings = useMemo(
    () =>
      (readingsQuery.data?.data ?? []).filter(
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
    const rows = new Map<string, HistoryRow>();
    for (const reading of masterReadings) {
      const masterLeaseId = reading.masterLeaseId;
      if (historyLeaseId && masterLeaseId !== historyLeaseId) continue;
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
      row.note = row.note ?? reading.note;
      rows.set(key, row);
    }
    let list = [...rows.values()];
    if (range?.[0] && range?.[1]) {
      const [start, end] = range;
      list = list.filter(
        (row) =>
          !start.isAfter(row.readingDate, 'day') &&
          !end.isBefore(row.readingDate, 'day'),
      );
    }
    return list;
  }, [masterReadings, historyLeaseId, range]);

  const masterLeaseLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const ml of masterLeases) map.set(ml.id, masterLeaseLabel(ml));
    return map;
  }, [masterLeases]);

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
      render: (value: string) => (
        <EnumStatusTag map={LEASE_STATUS} value={value} />
      ),
    },
    {
      title: '最近抄表日',
      key: 'lastDate',
      render: (_, record) =>
        formatDate(lastReadingsMap.get(record.id)?.lastDate),
    },
    {
      title: '最近水表读数',
      key: 'lastWater',
      align: 'right',
      render: (_, record) => lastReadingsMap.get(record.id)?.waterValue ?? '-',
    },
    {
      title: '最近电表读数',
      key: 'lastPower',
      align: 'right',
      render: (_, record) => lastReadingsMap.get(record.id)?.powerValue ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Button type="link" size="small" onClick={() => setRecording(record)}>
          录入读数
        </Button>
      ),
    },
  ];

  const historyColumns: ColumnsType<HistoryRow> = [
    {
      title: '拿房合同',
      dataIndex: 'masterLeaseId',
      render: (id: string) => masterLeaseLabels.get(id) ?? '-',
    },
    {
      title: '抄表日期',
      dataIndex: 'readingDate',
      render: formatDate,
    },
    {
      title: '水表读数',
      dataIndex: 'waterValue',
      align: 'right',
      render: (v: number | undefined) => v ?? '-',
    },
    {
      title: '电表读数',
      dataIndex: 'powerValue',
      align: 'right',
      render: (v: number | undefined) => v ?? '-',
    },
    {
      title: '备注',
      dataIndex: 'note',
      render: (v: string | null | undefined) => v || '-',
    },
  ];

  const recordingLast = recording
    ? lastReadingsMap.get(recording.id)
    : undefined;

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
                  pagination={{ pageSize: 20 }}
                />
              ),
            },
            {
              key: 'history',
              label: '历史读数',
              children: (
                <>
                  <Space wrap style={{ marginBottom: 16 }}>
                    <Select
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      placeholder="拿房合同"
                      style={{ width: 260 }}
                      options={masterLeases.map((ml) => ({
                        label: masterLeaseLabel(ml),
                        value: ml.id,
                      }))}
                      value={historyLeaseId}
                      onChange={(value) => setHistoryLeaseId(value)}
                    />
                    <DatePicker.RangePicker
                      value={range}
                      onChange={(value) => setRange(value)}
                    />
                  </Space>
                  <Table<HistoryRow>
                    rowKey="key"
                    loading={readingsQuery.isLoading}
                    columns={historyColumns}
                    dataSource={historyRows}
                    pagination={{ pageSize: 20 }}
                  />
                </>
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
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
