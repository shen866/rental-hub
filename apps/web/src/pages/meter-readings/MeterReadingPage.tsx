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
  useApartmentsControllerList,
  useMeterReadingsControllerList,
  useMeterReadingsControllerListRooms,
  useMeterReadingsControllerRecord,
  useRoomsControllerList,
  useTenantsControllerList,
} from '@rental-hub/api-client';
import type {
  MeterReading,
  MeterReadingRoomDto,
  MeterReadingsControllerListParams,
} from '@rental-hub/api-client';
import { enumOptions, METER_TYPE } from '../../constants/enums';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { PageCard, PageHeader } from '../../components';

interface RecordFormValues {
  readingDate: Dayjs;
  waterValue: number;
  powerValue: number;
  note?: string;
}

/** 历史读数按 房间+日期 合并水电两条记录 */
interface HistoryRow {
  key: string;
  roomId: string | null;
  readingDate: string;
  waterValue?: number;
  powerValue?: number;
  note?: string | null;
}

function mergeReadings(readings: MeterReading[]): HistoryRow[] {
  const rows = new Map<string, HistoryRow>();
  for (const reading of readings) {
    const roomId = reading.meter?.roomId ?? null;
    const key = `${roomId ?? ''}|${reading.readingDate}`;
    const row =
      rows.get(key) ??
      ({ key, roomId, readingDate: reading.readingDate } satisfies HistoryRow);
    if (reading.meter?.type === 'WATER') {
      row.waterValue = reading.value;
    } else if (reading.meter?.type === 'POWER') {
      row.powerValue = reading.value;
    }
    row.note = row.note ?? reading.note;
    rows.set(key, row);
  }
  return [...rows.values()];
}

export default function MeterReadingPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<RecordFormValues>();
  const [recording, setRecording] = useState<MeterReadingRoomDto | null>(null);
  const [filters, setFilters] = useState<MeterReadingsControllerListParams>({});

  const pendingQuery = useMeterReadingsControllerListRooms();
  const pendingRooms: MeterReadingRoomDto[] = pendingQuery.data?.data ?? [];

  const historyQuery = useMeterReadingsControllerList(filters);
  const historyRows = useMemo(
    () => mergeReadings(historyQuery.data?.data ?? []),
    [historyQuery.data],
  );

  const tenantsQuery = useTenantsControllerList();
  const tenantNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const tenant of tenantsQuery.data?.data ?? []) {
      map.set(tenant.id, tenant.name);
    }
    return map;
  }, [tenantsQuery.data]);

  const roomsQuery = useRoomsControllerList();
  const apartmentsQuery = useApartmentsControllerList();
  const roomLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const room of roomsQuery.data?.data ?? []) {
      map.set(room.id, `${room.apartment?.name ?? ''}-${room.roomNo}`);
    }
    return map;
  }, [roomsQuery.data]);

  const recordMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('抄表读数已录入');
        setRecording(null);
        void pendingQuery.refetch();
        void historyQuery.refetch();
      },
      onError: showError,
    },
  });

  const handleRecord = async () => {
    const values = await form.validateFields();
    if (!recording) return;
    recordMutation.mutate({
      data: {
        roomId: recording.roomId,
        readingDate: values.readingDate.format('YYYY-MM-DD'),
        waterValue: values.waterValue,
        powerValue: values.powerValue,
        note: values.note || undefined,
      },
    });
  };

  const pendingColumns: ColumnsType<MeterReadingRoomDto> = [
    {
      title: '公寓-房间',
      key: 'room',
      render: (_, row) => `${row.apartmentName}-${row.roomNo}`,
    },
    {
      title: '租客',
      dataIndex: 'tenantId',
      render: (tenantId: string) => tenantNames.get(tenantId) ?? '-',
    },
    {
      title: '最近抄表日',
      key: 'lastReadingDate',
      render: (_, row) => {
        const dates = [row.lastWaterReadingDate, row.lastPowerReadingDate]
          .filter((d): d is string => !!d)
          .sort();
        return formatDate(dates[dates.length - 1]);
      },
    },
    {
      title: '最近水表读数',
      dataIndex: 'lastWaterValue',
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '最近电表读数',
      dataIndex: 'lastPowerValue',
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      render: (_, row) => (
        <Button type="link" size="small" onClick={() => setRecording(row)}>
          录入读数
        </Button>
      ),
    },
  ];

  const historyColumns: ColumnsType<HistoryRow> = [
    {
      title: '房间',
      dataIndex: 'roomId',
      render: (roomId: string | null) =>
        (roomId && roomLabels.get(roomId)) ?? '-',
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

  const pendingTab = (
    <Table<MeterReadingRoomDto>
      rowKey="leaseId"
      loading={pendingQuery.isLoading}
      columns={pendingColumns}
      dataSource={pendingRooms}
      pagination={{ pageSize: 20 }}
    />
  );

  const historyTab = (
    <>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="房间"
          style={{ width: 220 }}
          options={(roomsQuery.data?.data ?? []).map((room) => ({
            label: `${room.apartment?.name ?? ''}-${room.roomNo}`,
            value: room.id,
          }))}
          onChange={(roomId: string | undefined) =>
            setFilters((prev) => ({ ...prev, roomId: roomId ?? undefined }))
          }
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="公寓"
          style={{ width: 200 }}
          options={(apartmentsQuery.data?.data ?? []).map((apt) => ({
            label: apt.name,
            value: apt.id,
          }))}
          onChange={(apartmentId: string | undefined) =>
            setFilters((prev) => ({
              ...prev,
              apartmentId: apartmentId ?? undefined,
            }))
          }
        />
        <Select
          allowClear
          placeholder="表类型"
          style={{ width: 140 }}
          options={enumOptions(METER_TYPE)}
          onChange={(meterType) =>
            setFilters((prev) => ({
              ...prev,
              meterType:
                (meterType as MeterReadingsControllerListParams['meterType']) ??
                undefined,
            }))
          }
        />
        <DatePicker.RangePicker
          onChange={(range) =>
            setFilters((prev) => ({
              ...prev,
              startDate: range?.[0]?.format('YYYY-MM-DD'),
              endDate: range?.[1]?.format('YYYY-MM-DD'),
            }))
          }
        />
      </Space>
      <Table<HistoryRow>
        rowKey="key"
        loading={historyQuery.isLoading}
        columns={historyColumns}
        dataSource={historyRows}
        pagination={{ pageSize: 20 }}
      />
    </>
  );

  return (
    <>
      <PageHeader
        title="抄表管理"
        sub="记录各房间水/电表读数，本月抄表数据将用于生成租客水电账单。"
      />
      <PageCard>
        <Tabs
          items={[
            { key: 'pending', label: '待抄表', children: pendingTab },
            { key: 'history', label: '历史读数', children: historyTab },
          ]}
        />
      </PageCard>
      <Modal
        title={`录入读数${recording ? `（${recording.apartmentName}-${recording.roomNo}）` : ''}`}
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
            上次读数：水表 {recording.lastWaterValue ?? '-'} / 电表{' '}
            {recording.lastPowerValue ?? '-'}
          </Typography.Paragraph>
        )}
        <Form<RecordFormValues>
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{
            readingDate: dayjs(),
            waterValue: recording?.lastWaterValue ?? undefined,
            powerValue: recording?.lastPowerValue ?? undefined,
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
                  recording?.lastWaterValue != null &&
                  value < recording.lastWaterValue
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
                  recording?.lastPowerValue != null &&
                  value < recording.lastPowerValue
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
