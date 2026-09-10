import { useMemo, useState } from 'react';
import { App, Button, Table, Tabs } from 'antd';
import type { ColumnsType } from 'antd/es/table';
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
import { DEFAULT_PAGE_SIZE } from '../../constants/pagination';
import { buildPagination } from '../../hooks/usePagination';
import { useErrorMessage } from '../../lib/http';
import { mergeReadingsByDate } from '../../lib/meter-reading';
import {
  EmptyState,
  EnumStatusTag,
  MeterReadingHistoryModal,
  MeterReadingRecordModal,
  PageCard,
  PageHeader,
} from '../../components';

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
  const [recording, setRecording] = useState<MasterLease | null>(null);
  const [historyLease, setHistoryLease] = useState<MasterLease | null>(null);
  // 表格为客户端分页（数据源是按状态过滤后的生效合同列表）
  const [pendingPage, setPendingPage] = useState(1);
  const [allLeasesPage, setAllLeasesPage] = useState(1);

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

  const historyRows = useMemo(
    () =>
      mergeReadingsByDate(
        masterReadings.filter(
          (reading) => reading.masterLeaseId === historyLease?.id,
        ),
      ),
    [masterReadings, historyLease],
  );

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
                  pagination={buildPagination(
                    pendingPage,
                    DEFAULT_PAGE_SIZE,
                    setPendingPage,
                  )}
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
                  pagination={buildPagination(
                    allLeasesPage,
                    DEFAULT_PAGE_SIZE,
                    setAllLeasesPage,
                  )}
                />
              ),
            },
          ]}
        />
      </PageCard>

      <MeterReadingRecordModal
        open={!!recording}
        title={`录入总表读数${recording ? `（${masterLeaseLabel(recording)}）` : ''}`}
        confirmLoading={recordMutation.isPending}
        lastWaterValue={recordingLast?.waterValue}
        lastPowerValue={recordingLast?.powerValue}
        descriptionSuffix="；录入后将自动重算待补齐的应付水电。"
        onCancel={() => setRecording(null)}
        onSubmit={(payload) => {
          if (!recording) return;
          recordMutation.mutate({ id: recording.id, data: payload });
        }}
      />
      <MeterReadingHistoryModal
        open={!!historyLease}
        title={`历史读数${historyLease ? `（${masterLeaseLabel(historyLease)}）` : ''}`}
        loading={readingsQuery.isLoading}
        rows={historyRows}
        onCancel={() => setHistoryLease(null)}
      />
    </>
  );
}
