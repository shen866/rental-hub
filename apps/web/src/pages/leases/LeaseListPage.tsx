import { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Switch,
  Table,
  Tooltip,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useBillsControllerList,
  useLeasePaymentsControllerRecordLeasePayment,
  useLeasesControllerCreate,
  useLeasesControllerList,
  useRoomsControllerList,
  useTenantsControllerCreate,
  useTenantsControllerList,
  BillSource,
  BillStatus,
  type Bill,
  type CreateLeaseDto,
  type Lease,
  type LeaseDetailResponseDto,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatAmount, formatDate } from '../../lib/format';
import {
  depositBillName,
  isOverdueBill,
  isUnsettled,
  renderBillContent,
} from '../../lib/bill';
import {
  enumOptions,
  FEE_TYPE,
  LEASE_STATUS,
  RENT_CYCLE,
} from '../../constants/enums';
import {
  EmptyState,
  EnumStatusTag,
  MoneyText,
  PageHeader,
  PaymentModal,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
  StatusTag,
} from '../../components';

interface CreateLeaseForm {
  roomId: string;
  tenantId: string;
  startDate: Dayjs;
  endDate: Dayjs;
  rentCycle: string;
  rentAmount: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  roomDepositAmount?: number;
  keyDepositAmount?: number;
  initialWaterReading?: number;
  initialPowerReading?: number;
  status: 'DRAFT' | 'ACTIVE';
  /** 到期是否自动续租（缺省开启，到期自动转入不定期） */
  autoRenew?: boolean;
  note?: string;
  fees?: { type: string; name: string; amount: number }[];
}

interface NewTenantForm {
  name: string;
  phone: string;
  idNumber?: string;
}

type Segment = 'ACTIVE' | 'EXPIRING' | 'DRAFT' | 'EXPIRED' | 'TERMINATED';
type LeaseWithFlag = Lease & { hasExpired?: boolean };

/** 判断租约是否即将到期（30 天内；自动续租中的不定期租约无结束日，恒不判为到期） */
function isExpiring(record: LeaseWithFlag): boolean {
  if (record.status !== 'ACTIVE' || record.hasExpired) return false;
  if (record.endDate === null || record.endDate === undefined) return false;
  return dayjs(record.endDate).diff(dayjs(), 'day') <= 30;
}

/** 自动续租中的「不定期」租约（无固定结束日） */
function isOpenEnded(record: LeaseWithFlag): boolean {
  return record.status === 'ACTIVE' && record.endDate === null;
}

/** 判断租约是否已到期（含 ACTIVE 但已过结束日） */
function isExpired(record: LeaseWithFlag): boolean {
  return record.status === 'EXPIRED' || record.hasExpired;
}

/** 判断租约是否已终止/续租 */
function isTerminated(record: LeaseWithFlag): boolean {
  return record.status === 'TERMINATED' || record.status === 'RENEWED';
}

/** 按租约聚合待收金额与逾期标记 */
interface LeasePending {
  pending: number;
  hasOverdue: boolean;
  overdueDays: number;
}

function computePendingByLease(bills: Bill[]): Map<string, LeasePending> {
  const map = new Map<string, LeasePending>();
  for (const bill of bills) {
    if (!bill.leaseId) continue;
    const remaining = bill.totalAmount - bill.paidAmount;
    if (remaining <= 0) continue;
    const existing = map.get(bill.leaseId) ?? {
      pending: 0,
      hasOverdue: false,
      overdueDays: 0,
    };
    existing.pending += remaining;
    if (isOverdueBill(bill)) {
      existing.hasOverdue = true;
      const days = dayjs().diff(dayjs(bill.dueDate), 'day');
      existing.overdueDays = Math.max(existing.overdueDays, days);
    }
    map.set(bill.leaseId, existing);
  }
  return map;
}

const SEG_LABELS: Record<Segment, string> = {
  ACTIVE: '生效中',
  EXPIRING: '即将到期',
  DRAFT: '草稿',
  EXPIRED: '已到期',
  TERMINATED: '已终止',
};

export default function LeaseListPage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const [searchParams, setSearchParams] = useSearchParams();

  const [segment, setSegment] = useState<Segment>('ACTIVE');
  const [keyword, setKeyword] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newTenantOpen, setNewTenantOpen] = useState(false);
  const [selectedApartmentId, setSelectedApartmentId] = useState<string | null>(
    null,
  );
  const [page, setPage] = useState(1);
  const [paymentLeaseId, setPaymentLeaseId] = useState<string | null>(null);
  const pageSize = 20;

  const [form] = Form.useForm<CreateLeaseForm>();
  const [tenantForm] = Form.useForm<NewTenantForm>();
  const watchedRentAmount = Form.useWatch('rentAmount', form);
  const watchedDeposit = Form.useWatch('roomDepositAmount', form);
  const watchedRoomId = Form.useWatch('roomId', form);

  const {
    data: leasesData,
    isLoading,
    refetch,
  } = useLeasesControllerList({ pageSize: 1000 });
  const leases = leasesData?.data?.items ?? [];

  const { data: billsData, refetch: refetchBills } = useBillsControllerList({
    pageSize: 1000,
  });
  const allBills = billsData?.data?.items ?? [];
  const pendingMap = useMemo(
    () => computePendingByLease(allBills),
    [billsData],
  );

  const paymentLease = leases.find((l) => l.id === paymentLeaseId);
  const paymentGroup = useMemo(() => {
    if (!paymentLeaseId || !paymentLease) return null;
    const unsettled = allBills.filter(
      (b) => b.leaseId === paymentLeaseId && isUnsettled(b),
    );
    let collectible = 0;
    let pendingCount = 0;
    let maxOverdueDays = 0;
    let hasOverdue = false;
    for (const b of unsettled) {
      const remaining = b.totalAmount - b.paidAmount;
      if (b.status === BillStatus.PENDING) {
        pendingCount++;
      } else {
        collectible += remaining;
      }
      if (isOverdueBill(b)) {
        hasOverdue = true;
        maxOverdueDays = Math.max(
          maxOverdueDays,
          dayjs().diff(dayjs(b.dueDate), 'day'),
        );
      }
    }
    return {
      leaseId: paymentLeaseId,
      roomNo: paymentLease.room?.roomNo ?? '',
      apartmentName: paymentLease.room?.apartment?.name ?? '',
      tenantName: paymentLease.tenant?.name ?? '',
      unsettled,
      collectibleRemaining: collectible,
      pendingCount,
      hasOverdue,
      maxOverdueDays,
    };
  }, [paymentLeaseId, paymentLease, allBills]);

  const collectibleLeaseIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of allBills) {
      if (b.leaseId && b.status === BillStatus.UNPAID) {
        const remaining = b.totalAmount - b.paidAmount;
        if (remaining > 0) set.add(b.leaseId);
      }
    }
    return set;
  }, [allBills]);

  const roomsQuery = useRoomsControllerList();
  const rooms = roomsQuery.data?.data ?? [];

  const tenantsQuery = useTenantsControllerList({ pageSize: 1000 });
  const tenants = tenantsQuery.data?.data?.items ?? [];

  const createMutation = useLeasesControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        const lease = resp.data as LeaseDetailResponseDto & {
          warning?: string;
        };
        message.success('签约成功');
        setCreateOpen(false);
        void refetch();
        const goDetail = () => void navigate(`/leases/${lease.id}`);
        if (lease.warning) {
          modal.warning({
            title: '租金覆盖度提醒',
            content: lease.warning,
            onOk: goDetail,
            afterClose: goDetail,
          });
        } else {
          goDetail();
        }
      },
      onError: showError,
    },
  });

  const createTenantMutation = useTenantsControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        message.success('租客创建成功');
        setNewTenantOpen(false);
        tenantForm.resetFields();
        void tenantsQuery.refetch().then(() => {
          if (resp.status === 201) {
            form.setFieldValue('tenantId', resp.data.id);
          }
        });
      },
      onError: showError,
    },
  });

  const paymentMutation = useLeasePaymentsControllerRecordLeasePayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功，已按账期自动分摊销账');
        setPaymentLeaseId(null);
        void refetch();
        void refetchBills();
      },
      onError: showError,
    },
  });

  const onCreate = (values: CreateLeaseForm) => {
    const dto: CreateLeaseDto = {
      roomId: values.roomId,
      tenantId: values.tenantId,
      startDate: values.startDate.format('YYYY-MM-DD'),
      endDate: values.endDate.format('YYYY-MM-DD'),
      rentCycle: values.rentCycle as CreateLeaseDto['rentCycle'],
      rentAmount: values.rentAmount,
      waterUnitPrice: values.waterUnitPrice,
      powerUnitPrice: values.powerUnitPrice,
      status: values.status,
      autoRenew: values.autoRenew ?? true,
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      ...(values.roomDepositAmount !== undefined &&
      values.roomDepositAmount !== null
        ? { roomDepositAmount: values.roomDepositAmount }
        : {}),
      ...(values.keyDepositAmount !== undefined &&
      values.keyDepositAmount !== null
        ? { keyDepositAmount: values.keyDepositAmount }
        : {}),
      ...(values.initialWaterReading !== undefined &&
      values.initialWaterReading !== null
        ? { initialWaterReading: values.initialWaterReading }
        : {}),
      ...(values.initialPowerReading !== undefined &&
      values.initialPowerReading !== null
        ? { initialPowerReading: values.initialPowerReading }
        : {}),
      ...(values.fees && values.fees.length > 0
        ? {
            fees: values.fees.map((f) => ({
              type: f.type as NonNullable<
                CreateLeaseDto['fees']
              >[number]['type'],
              name: f.name,
              amount: f.amount,
            })),
          }
        : {}),
    };
    createMutation.mutate({ data: dto });
  };

  const openPayment = (leaseId: string) => {
    setPaymentLeaseId(leaseId);
  };

  /** 打开新建租约弹窗（重置公寓选择，让二级选择回到默认第一个公寓） */
  const openCreateModal = () => {
    setSelectedApartmentId(null);
    setCreateOpen(true);
  };

  // 消费顶栏「新建租约」跳转携带的 ?new=1：自动打开弹窗后清除参数，避免刷新重复弹出
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      openCreateModal();
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
    // 仅在首次挂载时消费 URL 参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  // 分段计数
  const counts = useMemo(() => {
    return {
      ACTIVE: leases.filter(
        (l) =>
          l.status === 'ACTIVE' &&
          !isExpiring(l) &&
          !(l as LeaseWithFlag).hasExpired,
      ).length,
      EXPIRING: leases.filter(isExpiring).length,
      DRAFT: leases.filter((l) => l.status === 'DRAFT').length,
      EXPIRED: leases.filter(isExpired).length,
      TERMINATED: leases.filter(isTerminated).length,
    };
  }, [leases]);

  const filtered = useMemo(() => {
    let list = leases;
    switch (segment) {
      case 'ACTIVE':
        list = list.filter(
          (l) =>
            l.status === 'ACTIVE' &&
            !isExpiring(l) &&
            !(l as LeaseWithFlag).hasExpired,
        );
        break;
      case 'EXPIRING':
        list = list.filter(isExpiring);
        break;
      case 'DRAFT':
        list = list.filter((l) => l.status === 'DRAFT');
        break;
      case 'EXPIRED':
        list = list.filter(isExpired);
        break;
      case 'TERMINATED':
        list = list.filter(isTerminated);
        break;
    }
    if (keyword.trim()) {
      const kw = keyword.trim();
      list = list.filter(
        (l) =>
          (l.room?.roomNo ?? '').includes(kw) ||
          (l.room?.apartment?.name ?? '').includes(kw) ||
          (l.tenant?.name ?? '').includes(kw),
      );
    }
    return list;
  }, [leases, segment, keyword]);

  const columns: ColumnsType<Lease> = [
    {
      title: '房间 · 租客',
      key: 'room',
      width: 200,
      render: (_, record) => (
        <RoomTenantCell
          title={record.room?.roomNo ?? record.roomId}
          tenant={record.tenant?.name ?? ''}
          sub={
            <>
              {record.room?.apartment?.name ?? ''}
              {isExpiring(record) && ` · ${formatDate(record.endDate)} 到期`}
            </>
          }
        />
      ),
    },
    {
      title: '租期',
      key: 'period',
      width: 210,
      render: (_, record) => (
        <span className="num-mono" style={{ fontSize: 12.5 }}>
          {formatDate(record.startDate)} ~{' '}
          {record.endDate === null || record.endDate === undefined
            ? '不定期'
            : formatDate(record.endDate)}
        </span>
      ),
    },
    {
      title: '每期租金',
      key: 'rent',
      width: 110,
      align: 'right',
      render: (_, record) => <MoneyText value={record.rentAmount} />,
    },
    {
      title: '押金',
      key: 'deposit',
      width: 110,
      align: 'right',
      render: (_, record) => <MoneyText value={record.depositAmount} />,
    },
    {
      title: '待收',
      key: 'pending',
      width: 130,
      align: 'right',
      render: (_, record) => {
        const pending = pendingMap.get(record.id);
        if (!pending || pending.pending <= 0) {
          return <span className="ux-note">—</span>;
        }
        return (
          <div>
            <MoneyText
              value={pending.pending}
              tone={pending.hasOverdue ? 'red' : 'plain'}
            />
            {pending.hasOverdue && (
              <div style={{ fontSize: 12, color: 'var(--danger)' }}>
                含逾期 {pending.overdueDays} 天
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      align: 'center',
      render: (_, record) => (
        <div
          style={{
            display: 'inline-flex',
            flexDirection: 'column',
            gap: 3,
            alignItems: 'center',
          }}
        >
          {isExpiring(record) ? (
            <StatusTag tone="amber">即将到期</StatusTag>
          ) : isExpired(record) ? (
            <StatusTag tone="amber">已到期</StatusTag>
          ) : isTerminated(record) ? (
            <StatusTag tone="red">已终止</StatusTag>
          ) : isOpenEnded(record) ? (
            <StatusTag tone="blue">自动续租中</StatusTag>
          ) : (
            <EnumStatusTag map={LEASE_STATUS} value={record.status} />
          )}
          {pendingMap.get(record.id)?.hasOverdue && (
            <StatusTag tone="red">逾期</StatusTag>
          )}
        </div>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 150,
      align: 'right',
      fixed: 'right',
      render: (_, record) => (
        <div style={{ display: 'inline-flex', gap: 6 }}>
          {(record.status === 'ACTIVE' ||
            record.status === 'EXPIRED' ||
            record.status === 'TERMINATED') && (
            <Button
              type="primary"
              size="small"
              disabled={!collectibleLeaseIds.has(record.id)}
              title="一键收款该租约全部未结费用"
              onClick={() => openPayment(record.id)}
            >
              一键收款
            </Button>
          )}
          <Link to={`/leases/${record.id}`}>
            <Button size="small">详情</Button>
          </Link>
        </div>
      ),
    },
  ];

  // 押金默认计算与提示
  const expectedDeposit = watchedRentAmount
    ? Math.round(watchedRentAmount * 2 * 100) / 100
    : 0;
  const depositHint =
    watchedRentAmount != null && watchedRentAmount > 0
      ? watchedDeposit != null && watchedDeposit !== expectedDeposit
        ? {
            text: `已手动修改（默认应为 ${formatAmount(expectedDeposit)}）`,
            color: '#d97706',
          }
        : {
            text: `已自动按两个月房租计算：${formatAmount(watchedRentAmount)} × 2 = ${formatAmount(expectedDeposit)}`,
            color: '#4f46e5',
          }
      : null;

  const vacantRooms = rooms.filter((r) => r.status === 'VACANT');
  // 公寓 → 空置房间 二级选择数据（仅列出有空置房的公寓）
  const apartmentsWithVacant = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; rooms: typeof vacantRooms }
    >();
    for (const r of vacantRooms) {
      const id = r.apartment?.id ?? r.apartmentId ?? 'other';
      if (!map.has(id)) {
        map.set(id, {
          id,
          name: r.apartment?.name ?? '未分组公寓',
          rooms: [],
        });
      }
      map.get(id)?.rooms.push(r);
    }
    return [...map.values()];
  }, [vacantRooms]);

  // 当前生效的公寓：未手动选择时默认第一个
  const activeApartmentId = selectedApartmentId
    ? selectedApartmentId
    : (apartmentsWithVacant[0]?.id ?? null);
  const activeApartmentRooms =
    apartmentsWithVacant.find((a) => a.id === activeApartmentId)?.rooms ?? [];

  /** 切换公寓时清空不属于该公寓的房间选择 */
  const handleSelectApartment = (aptId: string) => {
    setSelectedApartmentId(aptId);
    const currentRoomId = form.getFieldValue('roomId') as string | undefined;
    const stillValid = apartmentsWithVacant.some(
      (a) => a.id === aptId && a.rooms.some((r) => r.id === currentRoomId),
    );
    if (!stillValid) {
      form.setFieldValue('roomId', undefined);
    }
  };

  return (
    <div>
      <PageHeader
        title="租约管理"
        sub="押金默认自动带出「两个月房租」，可直接改。续租 / 换房时押金自动结转。"
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={openCreateModal}
          >
            新建租约
          </Button>
        }
      />

      <div className="ux-card">
        <div className="ux-filterbar">
          <SegmentedFilter
            items={(Object.keys(SEG_LABELS) as Segment[]).map((s) => ({
              key: s,
              label: SEG_LABELS[s],
              count: counts[s],
            }))}
            value={segment}
            onChange={(key) => {
              setSegment(key as Segment);
              setPage(1);
            }}
          />
          <SearchInput
            placeholder="请输入房间号或租客姓名"
            value={keyword}
            onChange={(value) => {
              setKeyword(value);
              setPage(1);
            }}
          />
        </div>

        <Table<Lease>
          rowKey="id"
          columns={columns}
          dataSource={filtered}
          loading={isLoading}
          className="ux-list-table"
          scroll={{ x: 'max-content' }}
          rowClassName={(record) =>
            pendingMap.get(record.id)?.hasOverdue ? 'row-overdue' : ''
          }
          locale={{
            emptyText:
              leases.length === 0 && !keyword.trim() ? (
                <EmptyState
                  text="还没有租约，创建第一个租约开始收租"
                  action={
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={openCreateModal}
                    >
                      新建租约
                    </Button>
                  }
                />
              ) : (
                <EmptyState text="没有符合条件的租约" />
              ),
          }}
          pagination={{
            current: page,
            pageSize,
            total: filtered.length,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p) => setPage(p),
          }}
        />
      </div>

      {/* 新建租约弹窗：720px · 公寓→房间 二级选择 */}
      <Modal
        title="新建租约"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
        destroyOnHidden
        width={720}
        okText="✓ 提交签约"
        cancelText="取消"
      >
        <div className="ux-alert info" style={{ marginBottom: 16 }}>
          <span>💡</span>
          <span>
            只需填 3 步：选房间 → 定租金押金 →
            定租期。押金会自动按两个月房租计算，可直接改。
          </span>
        </div>

        <Form<CreateLeaseForm>
          form={form}
          layout="vertical"
          preserve={false}
          onFinish={onCreate}
          initialValues={{
            status: 'DRAFT',
            rentCycle: 'MONTHLY',
            autoRenew: true,
          }}
        >
          {/* ① 选择房间：公寓 → 房间 二级选择 */}
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>
            ① 选择房间
          </div>
          <div className="ux-note" style={{ marginBottom: 10 }}>
            仅显示空置房间：先选公寓，再点选房间卡片
          </div>
          <Form.Item
            name="roomId"
            rules={[{ required: true, message: '请选择房间' }]}
            style={{ marginBottom: 16 }}
          >
            <div style={{ display: 'none' }}>
              <Select />
            </div>
          </Form.Item>
          {apartmentsWithVacant.length === 0 ? (
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 14,
                background: '#fafafa',
                marginBottom: 18,
              }}
            >
              <div className="ux-empty" style={{ padding: 24 }}>
                <div className="e-ic">🏠</div>暂无空置房间
              </div>
            </div>
          ) : (
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 14,
                background: '#fafafa',
                marginBottom: 18,
              }}
            >
              {/* 第一级：公寓选择（含空置数徽标） */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 12,
                }}
              >
                {apartmentsWithVacant.map((apt) => {
                  const active = apt.id === activeApartmentId;
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => handleSelectApartment(apt.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 12px',
                        borderRadius: 999,
                        border: `1.5px solid ${active ? 'var(--primary)' : 'var(--border-2)'}`,
                        background: active ? 'rgba(59,130,246,0.08)' : '#fff',
                        color: active ? 'var(--primary)' : 'var(--text-1)',
                        fontWeight: active ? 700 : 500,
                        fontSize: 13,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      {apt.name}
                      <span
                        style={{
                          display: 'inline-block',
                          minWidth: 18,
                          padding: '0 5px',
                          borderRadius: 999,
                          textAlign: 'center',
                          fontSize: 11,
                          lineHeight: '16px',
                          background: active ? 'var(--primary)' : '#e5e7eb',
                          color: active ? '#fff' : 'var(--text-2)',
                          fontWeight: 600,
                        }}
                      >
                        {apt.rooms.length}
                      </span>
                    </button>
                  );
                })}
              </div>
              {/* 第二级：所选公寓的房间卡片网格 */}
              {activeApartmentRooms.length === 0 ? (
                <div className="ux-empty" style={{ padding: 20, fontSize: 13 }}>
                  该公寓暂无空置房间
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns:
                      'repeat(auto-fill, minmax(128px, 1fr))',
                    gap: 10,
                  }}
                >
                  {activeApartmentRooms.map((r) => {
                    const selected = watchedRoomId === r.id;
                    return (
                      <div
                        key={r.id}
                        onClick={() => {
                          form.setFieldValue('roomId', r.id);
                          if (
                            (r.targetRent ?? 0) > 0 &&
                            !form.getFieldValue('rentAmount')
                          ) {
                            const rr = r.targetRent ?? 0;
                            form.setFieldsValue({
                              rentAmount: rr,
                              roomDepositAmount: Math.round(rr * 2 * 100) / 100,
                            });
                          }
                        }}
                        style={{
                          border: `1.5px solid ${selected ? 'var(--primary)' : 'var(--border-2)'}`,
                          borderRadius: 10,
                          padding: '12px 14px',
                          background: selected
                            ? 'rgba(59,130,246,0.05)'
                            : '#fff',
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                          boxShadow: selected
                            ? '0 0 0 3px rgba(59,130,246,0.12)'
                            : 'none',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 15,
                            fontWeight: 700,
                            color: selected
                              ? 'var(--primary)'
                              : 'var(--text-1)',
                          }}
                        >
                          {r.roomNo}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: 'var(--text-2)',
                            marginTop: 4,
                          }}
                        >
                          {r.floor != null ? `${r.floor}F` : ''}
                          {r.area ? ` · ${r.area}㎡` : ''}
                        </div>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: 'var(--text-1)',
                            fontVariantNumeric: 'tabular-nums',
                            marginTop: 8,
                          }}
                        >
                          {formatAmount(r.targetRent ?? 0)}
                          <span
                            style={{
                              fontSize: 11,
                              color: 'var(--text-3)',
                              fontWeight: 400,
                              marginLeft: 2,
                            }}
                          >
                            /月
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ② 租客 */}
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>
            ② 租客
          </div>
          <div className="ux-note" style={{ marginBottom: 10 }}>
            支持从已有档案选择或新建
          </div>
          <Form.Item
            name="tenantId"
            rules={[{ required: true, message: '请选择租客' }]}
            style={{ marginTop: 2 }}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="请选择租客"
              options={tenants.map((t) => ({
                label: `${t.name}（${t.phone}）`,
                value: t.id,
              }))}
              className="ux-select"
            />
          </Form.Item>
          {!newTenantOpen && (
            <Button
              type="link"
              size="small"
              style={{
                marginBottom: 14,
                marginTop: -4,
                padding: '0 6px',
                height: 26,
              }}
              onClick={() => setNewTenantOpen(true)}
            >
              没有该租客？点击新建租客
            </Button>
          )}
          {newTenantOpen && (
            <div
              className="ux-card"
              style={{
                marginBottom: 16,
                background: '#fafafa',
                padding: 14,
              }}
            >
              <div className="ux-card-head" style={{ marginTop: 0 }}>
                <div className="ux-card-title" style={{ fontSize: 14 }}>
                  新建租客
                </div>
              </div>
              {/* component={false}：不渲染嵌套 <form>，避免原生 submit 冒泡触发外层租约表单 */}
              <Form<NewTenantForm>
                form={tenantForm}
                component={false}
                preserve={false}
                onFinish={(values) =>
                  createTenantMutation.mutate({ data: values })
                }
              >
                <div className="ux-form-grid">
                  <Form.Item
                    name="name"
                    rules={[{ required: true, message: '请输入姓名' }]}
                    style={{ marginBottom: 0 }}
                  >
                    <Input placeholder="请输入姓名" className="ux-input" />
                  </Form.Item>
                  <Form.Item
                    name="phone"
                    rules={[
                      { required: true, message: '请输入手机号' },
                      { pattern: /^1\d{10}$/, message: '手机号格式不正确' },
                    ]}
                    style={{ marginBottom: 0 }}
                  >
                    <Input placeholder="请输入手机号" className="ux-input" />
                  </Form.Item>
                  <Form.Item
                    name="idNumber"
                    style={{ marginBottom: 0, gridColumn: '1 / -1' }}
                  >
                    <Input placeholder="请输入身份证号" className="ux-input" />
                  </Form.Item>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <Button
                    type="primary"
                    size="small"
                    loading={createTenantMutation.isPending}
                    onClick={() => tenantForm.submit()}
                  >
                    创建并选中
                  </Button>
                  <Button size="small" onClick={() => setNewTenantOpen(false)}>
                    取消
                  </Button>
                </div>
              </Form>
            </div>
          )}

          {/* ③ 定租金押金 */}
          <div
            style={{
              fontSize: 15,
              fontWeight: 700,
              marginBottom: 4,
              marginTop: 6,
            }}
          >
            ③ 定租金押金
          </div>
          <div className="ux-note" style={{ marginBottom: 10 }}>
            押金默认 = 租金 × 2，可修改
          </div>
          <div className="ux-form-grid">
            <div className="ux-form-item">
              <label className="ux-form-label">
                每期租金（元）<span className="req">*</span>
              </label>
              <div className="ux-field-with-suffix">
                <Form.Item
                  name="rentAmount"
                  noStyle
                  rules={[{ required: true, message: '请输入租金' }]}
                >
                  <InputNumber
                    min={1}
                    precision={2}
                    style={{ width: '100%' }}
                    className="ux-input mono"
                    onChange={(v) => {
                      if (v != null && v > 0) {
                        const auto = Math.round(v * 2 * 100) / 100;
                        form.setFieldValue('roomDepositAmount', auto);
                      }
                    }}
                  />
                </Form.Item>
                <span className="suffix">元/期</span>
              </div>
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">房租押金（元）</label>
              <div className="ux-field-with-suffix">
                <Form.Item name="roomDepositAmount" noStyle>
                  <InputNumber
                    min={0}
                    precision={2}
                    style={{ width: '100%' }}
                    className="ux-input mono"
                  />
                </Form.Item>
                <span className="suffix">元</span>
              </div>
              {depositHint && (
                <div
                  style={{
                    fontSize: 12,
                    marginTop: 4,
                    color: depositHint.color,
                    fontWeight: 600,
                  }}
                >
                  {depositHint.text}
                </div>
              )}
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">钥匙押金（元）</label>
              <div className="ux-field-with-suffix">
                <Form.Item name="keyDepositAmount" noStyle>
                  <InputNumber
                    min={0}
                    precision={2}
                    style={{ width: '100%' }}
                    className="ux-input mono"
                  />
                </Form.Item>
                <span className="suffix">元</span>
              </div>
            </div>
          </div>

          {/* ④ 定租期与附加费 */}
          <div
            style={{
              fontSize: 15,
              fontWeight: 700,
              marginBottom: 4,
              marginTop: 6,
            }}
          >
            ④ 定租期与附加费
          </div>
          <div className="ux-form-grid">
            <div className="ux-form-item">
              <label className="ux-form-label">
                起租日期<span className="req">*</span>
              </label>
              <Form.Item
                name="startDate"
                noStyle
                rules={[{ required: true, message: '请选择起租日期' }]}
              >
                <DatePicker style={{ width: '100%' }} />
              </Form.Item>
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">
                结束日期<span className="req">*</span>
              </label>
              <Form.Item
                name="endDate"
                noStyle
                rules={[{ required: true, message: '请选择结束日期' }]}
              >
                <DatePicker
                  style={{ width: '100%' }}
                  disabledDate={(d) => {
                    const start = form.getFieldValue('startDate') as
                      Dayjs | undefined;
                    return start ? d.isBefore(dayjs(start)) : false;
                  }}
                />
              </Form.Item>
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">
                付款周期<span className="req">*</span>
              </label>
              <Form.Item name="rentCycle" noStyle rules={[{ required: true }]}>
                <Select
                  style={{ width: '100%' }}
                  options={enumOptions(RENT_CYCLE)}
                />
              </Form.Item>
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">
                水费单价（元/吨）<span className="req">*</span>
              </label>
              <Form.Item
                name="waterUnitPrice"
                noStyle
                rules={[{ required: true, message: '请输入水费单价' }]}
              >
                <InputNumber
                  min={1}
                  precision={2}
                  style={{ width: '100%' }}
                  className="ux-input mono"
                />
              </Form.Item>
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">
                电费单价（元/度）<span className="req">*</span>
              </label>
              <Form.Item
                name="powerUnitPrice"
                noStyle
                rules={[{ required: true, message: '请输入电费单价' }]}
              >
                <InputNumber
                  min={1}
                  precision={2}
                  style={{ width: '100%' }}
                  className="ux-input mono"
                />
              </Form.Item>
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">初始水表读数（可选）</label>
              <Form.Item name="initialWaterReading" noStyle>
                <InputNumber
                  min={0}
                  precision={2}
                  style={{ width: '100%' }}
                  className="ux-input mono"
                />
              </Form.Item>
            </div>
            <div className="ux-form-item">
              <label className="ux-form-label">初始电表读数（可选）</label>
              <Form.Item name="initialPowerReading" noStyle>
                <InputNumber
                  min={0}
                  precision={2}
                  style={{ width: '100%' }}
                  className="ux-input mono"
                />
              </Form.Item>
            </div>
          </div>

          <div className="ux-form-item" style={{ marginTop: 8 }}>
            <label className="ux-form-label">初始状态</label>
            <Form.Item name="status" noStyle rules={[{ required: true }]}>
              <Radio.Group
                options={[
                  { label: '草稿（不占用房间）', value: 'DRAFT' },
                  { label: '立即生效（占用房间）', value: 'ACTIVE' },
                ]}
              />
            </Form.Item>
          </div>

          <div
            className="ux-form-item"
            style={{
              marginTop: 8,
              display: 'flex',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <Form.Item
              name="autoRenew"
              noStyle
              valuePropName="checked"
              initialValue={true}
            >
              <Switch />
            </Form.Item>
            <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
              到期自动续租（双方未提出退租时自动转入「不定期」，无固定结束日；关闭则到期转为已到期）
            </span>
          </div>

          <div className="ux-form-item" style={{ marginTop: 8 }}>
            <label className="ux-form-label">备注（可选）</label>
            <Form.Item name="note" noStyle>
              <Input.TextArea
                rows={2}
                maxLength={200}
                placeholder="如：朋友介绍、特殊约定等"
                className="ux-input"
              />
            </Form.Item>
          </div>

          <Form.List name="fees">
            {(fields, { add, remove }) => (
              <>
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    marginBottom: 8,
                    marginTop: 6,
                  }}
                >
                  附加费（可选）
                </div>
                {fields.length === 0 && (
                  <div
                    style={{
                      border: '1px dashed var(--border-2)',
                      borderRadius: 8,
                      padding: 12,
                      textAlign: 'center',
                      color: 'var(--text-3)',
                      fontSize: 13,
                      marginBottom: 8,
                    }}
                  >
                    没有附加费（如管理费、宽带、垃圾处理），可点击下方添加
                  </div>
                )}
                {fields.map((field, idx) => (
                  <div
                    key={field.key}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '120px 1fr 140px auto',
                      gap: 10,
                      marginBottom: 8,
                      alignItems: 'center',
                    }}
                  >
                    <Form.Item
                      name={[field.name, 'type']}
                      noStyle
                      rules={[{ required: true, message: '类型' }]}
                    >
                      <Select
                        options={enumOptions(FEE_TYPE)}
                        placeholder={idx === 0 ? '类型' : ''}
                      />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'name']}
                      noStyle
                      rules={[{ required: true, message: '名称' }]}
                    >
                      <Input
                        placeholder={idx === 0 ? '请输入费用名称' : ''}
                        className="ux-input"
                      />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'amount']}
                      noStyle
                      rules={[{ required: true, message: '金额' }]}
                    >
                      <InputNumber
                        min={1}
                        precision={2}
                        style={{ width: '100%' }}
                        className="ux-input mono"
                        placeholder={idx === 0 ? '每期金额' : ''}
                      />
                    </Form.Item>
                    <Tooltip title="删除此行">
                      <Button
                        type="text"
                        icon={<MinusCircleOutlined />}
                        style={{ color: '#9ca3af' }}
                        onClick={() => remove(field.name)}
                      />
                    </Tooltip>
                  </div>
                ))}
                <div style={{ marginTop: 4 }}>
                  <Button
                    type="dashed"
                    block
                    icon={<PlusOutlined />}
                    onClick={() => add()}
                    style={{
                      color: 'var(--primary)',
                      borderColor: '#bfdbfe',
                    }}
                  >
                    添加附加费
                  </Button>
                </div>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>

      <PaymentModal
        open={paymentLeaseId !== null}
        direction="collect"
        title="一次收齐"
        okText="✓ 确认收款"
        initialAmount={paymentGroup?.collectibleRemaining}
        initialMethod="WECHAT"
        confirmLoading={paymentMutation.isPending}
        hint="一笔收款将按账期从旧到新自动分摊到该租约全部未结账单；支持部分收款，余款保留待收。"
        summary={
          paymentGroup && (
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                background: '#fafafa',
                padding: '14px 16px',
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <b>
                    {paymentGroup.apartmentName} {paymentGroup.roomNo} ·{' '}
                    {paymentGroup.tenantName}
                  </b>
                  <div className="ux-note" style={{ marginTop: 2 }}>
                    {paymentGroup.unsettled.length} 笔未结账单
                    {paymentGroup.pendingCount > 0 &&
                      `（含 ${paymentGroup.pendingCount} 笔待抄表，本次不收）`}
                  </div>
                </div>
                {paymentGroup.hasOverdue && (
                  <span className="ux-tag red">
                    逾期 {paymentGroup.maxOverdueDays} 天
                  </span>
                )}
              </div>
              <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
                {paymentGroup.unsettled.map((b) => {
                  const pending = b.status === BillStatus.PENDING;
                  return (
                    <div
                      key={b.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        gap: 8,
                        fontSize: 13,
                        color: pending ? 'var(--text-3)' : 'var(--text-1)',
                      }}
                    >
                      <span>
                        {b.source === BillSource.DEPOSIT
                          ? (depositBillName(b) ?? '押金')
                          : `${dayjs(b.billingDate).format('YYYY-MM')} 账期`}{' '}
                        · {renderBillContent(b)}
                        {pending && (
                          <span
                            className="ux-tag"
                            style={{ marginLeft: 6, fontSize: 12 }}
                          >
                            待抄表 · 本次不收
                          </span>
                        )}
                      </span>
                      <span
                        style={{
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatAmount(b.totalAmount - b.paidAmount)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: '1px dashed var(--border)',
                }}
              >
                <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                  本次可收（待抄表不计入）
                </span>
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: paymentGroup.hasOverdue
                      ? 'var(--danger)'
                      : 'var(--text-1)',
                  }}
                >
                  {formatAmount(paymentGroup.collectibleRemaining)}
                </span>
              </div>
            </div>
          )
        }
        onCancel={() => setPaymentLeaseId(null)}
        onSubmit={(values) => {
          if (!paymentLeaseId) return;
          paymentMutation.mutate({
            id: paymentLeaseId,
            data: {
              amount: values.amount,
              discountAmount: values.discountAmount || 0,
              method: values.method as RecordPaymentDtoMethod,
              note: values.note,
              paidAt: values.paidAt?.format('YYYY-MM-DD'),
            },
          });
        }}
      />
    </div>
  );
}
