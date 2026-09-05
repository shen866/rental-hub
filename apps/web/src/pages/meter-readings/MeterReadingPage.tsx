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
import { useQueryClient } from '@tanstack/react-query';
import {
  getMeterReadingsControllerListRoomsQueryKey,
  useMeterReadingsControllerList,
  useMeterReadingsControllerListRooms,
  useMeterReadingsControllerRecord,
  useTenantsControllerList,
} from '@rental-hub/api-client';
import type { MeterReading, MeterReadingRoomDto } from '@rental-hub/api-client';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { EmptyState, PageCard, PageHeader } from '../../components';

interface RecordFormValues {
  readingDate: Dayjs;
  waterValue: number;
  powerValue: number;
  waterTransition?: MeterTransitionDto;
  powerTransition?: MeterTransitionDto;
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
    row.note = [row.note, reading.note].filter(Boolean).join('；');
    rows.set(key, row);
  }
  return [...rows.values()];
}

export default function MeterReadingPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<RecordFormValues>();
  const [recording, setRecording] = useState<MeterReadingRoomDto | null>(null);
  const [historyRoom, setHistoryRoom] = useState<MeterReadingRoomDto | null>(
    null,
  );

  const pendingQuery = useMeterReadingsControllerListRooms();
  const pendingRooms: MeterReadingRoomDto[] = pendingQuery.data?.data ?? [];

  /** 待抄表：已到出账日或未来 3 天内出账且读数未齐全的房间（录完读数自动消失） */
  const upcomingRooms = useMemo(
    () => pendingRooms.filter((room) => room.upcoming && !room.readingsReady),
    [pendingRooms],
  );

  const historyQuery = useMeterReadingsControllerList(
    historyRoom ? { roomId: historyRoom.roomId, pageSize: 1000 } : undefined,
    { query: { enabled: !!historyRoom } },
  );
  const historyRows = useMemo(
    () => mergeReadings(historyQuery.data?.data?.items ?? []),
    [historyQuery.data],
  );

  const tenantsQuery = useTenantsControllerList({ pageSize: 1000 });
  const tenantNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const tenant of tenantsQuery.data?.data?.items ?? []) {
      map.set(tenant.id, tenant.name);
    }
    return map;
  }, [tenantsQuery.data]);

  const recordMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('抄表读数已录入');
        setRecording(null);
        void queryClient.invalidateQueries({
          queryKey: getMeterReadingsControllerListRoomsQueryKey(),
        });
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

  /** 距出账天数文案：0 天显示「今天出账」 */
  const upcomingDaysText = (date: string | null): string => {
    const days = dayjs(date).startOf('day').diff(dayjs().startOf('day'), 'day');
    return days <= 0 ? '今天出账' : `${days} 天后`;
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
      width: 100,
      render: (tenantId: string) => tenantNames.get(tenantId) ?? '-',
    },
    {
      title: '预计出账日',
      dataIndex: 'nextBillingDate',
      width: 115,
      render: formatDate,
    },
    {
      title: '距今',
      key: 'days',
      width: 90,
      render: (_, row) => upcomingDaysText(row.nextBillingDate),
    },
    {
      title: '上期水表读数',
      dataIndex: 'lastWaterValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '上期电表读数',
      dataIndex: 'lastPowerValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      fixed: 'right',
      render: (_, row) => (
        <Button type="link" size="small" onClick={() => setRecording(row)}>
          录入读数
        </Button>
      ),
    },
  ];

  const allRoomsColumns: ColumnsType<MeterReadingRoomDto> = [
    {
      title: '公寓-房间',
      key: 'room',
      render: (_, row) => `${row.apartmentName}-${row.roomNo}`,
    },
    {
      title: '租客',
      dataIndex: 'tenantId',
      width: 100,
      render: (tenantId: string) => tenantNames.get(tenantId) ?? '-',
    },
    {
      title: '最近抄表日',
      key: 'lastReadingDate',
      width: 115,
      render: (_, row) => {
        const dates = [row.lastWaterReadingDate, row.lastPowerReadingDate]
          .filter((d): d is string => !!d)
          .sort();
        return dates.length ? formatDate(dates[dates.length - 1]) : '-';
      },
    },
    {
      title: '最近水表读数',
      dataIndex: 'lastWaterValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '最近电表读数',
      dataIndex: 'lastPowerValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      fixed: 'right',
      render: (_, row) => (
        <>
          <Button type="link" size="small" onClick={() => setRecording(row)}>
            录入读数
          </Button>
          <Button type="link" size="small" onClick={() => setHistoryRoom(row)}>
            查看历史
          </Button>
        </>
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

  const pendingTab = (
    <Table<MeterReadingRoomDto>
      rowKey="leaseId"
      loading={pendingQuery.isLoading}
      columns={pendingColumns}
      dataSource={upcomingRooms}
      scroll={{ x: 'max-content' }}
      locale={{
        emptyText: <EmptyState icon="✅" text="当前没有待抄表的房间" />,
      }}
      pagination={{ pageSize: 20 }}
    />
  );

  const allRoomsTab = (
    <Table<MeterReadingRoomDto>
      rowKey="leaseId"
      loading={pendingQuery.isLoading}
      columns={allRoomsColumns}
      dataSource={pendingRooms}
      scroll={{ x: 'max-content' }}
      locale={{
        emptyText: (
          <EmptyState
            icon="🏠"
            text="还没有房间，先创建公寓和房间"
            action={
              <Button
                type="primary"
                onClick={() => void navigate('/apartments')}
              >
                去创建
              </Button>
            }
          />
        ),
      }}
      pagination={{ pageSize: 20 }}
    />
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
            { key: 'allRooms', label: '全部房间', children: allRoomsTab },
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
          <MeterTransitionFields name="waterTransition" label="水表" />
          <MeterTransitionFields name="powerTransition" label="电表" />
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={`历史读数${historyRoom ? `（${historyRoom.apartmentName}-${historyRoom.roomNo}）` : ''}`}
        open={!!historyRoom}
        onCancel={() => setHistoryRoom(null)}
        footer={null}
        destroyOnHidden
        width={640}
      >
        <Table<HistoryRow>
          rowKey="key"
          size="small"
          loading={historyQuery.isLoading}
          columns={historyModalColumns}
          dataSource={historyRows}
          pagination={{ pageSize: 10 }}
        />
      </Modal>
    </>
  );
}
