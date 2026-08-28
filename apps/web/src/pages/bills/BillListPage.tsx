import { useEffect, useMemo, useState } from 'react';
import {
  App,
  DatePicker,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
} from 'antd';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import {
  BillItemCategory,
  BillSource,
  BillStatus,
  useBillsControllerApplyUtilityReading,
  useBillsControllerGenerate,
  useBillsControllerList,
  useBillsControllerRecordPayment,
  useBillsControllerRemove,
  useBillsControllerRetryBilling,
  useBillsControllerVoid,
  useBillsControllerWriteOff,
  useLeasePaymentsControllerRecordLeasePayment,
  useLeasesControllerList,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import type {
  Bill,
  MeterReading,
  RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import {
  BILL_CATEGORY,
  BILL_SOURCE,
  BILL_STATUS,
  enumLabel,
} from '../../constants/enums';
import {
  ConfirmButton,
  EnumStatusTag,
  MoneyText,
  PageCard,
  PageHeader,
  PaymentModal,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
  StatusTag,
  UxTable,
} from '../../components';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 列表项：账单 + 后端派生的逾期标记 */
type BillWithOverdue = Bill & { isOverdue?: boolean };

type Segment = 'all' | 'overdue' | 'unpaid' | 'paid';

interface ReadingFormValues {
  previousWater: number;
  currentWater: number;
  previousPower: number;
  currentPower: number;
}

interface GenerateFormValues {
  leaseId?: string;
  today?: Dayjs;
}

/** 收款方式四宫格（覆盖 99% 场景，比下拉少一次点击） */
const PAY_METHODS: {
  value: RecordPaymentDtoMethod;
  label: string;
  emoji: string;
}[] = [
  { value: 'WECHAT', label: '微信', emoji: '💚' },
  { value: 'ALIPAY', label: '支付宝', emoji: '💙' },
  { value: 'CASH', label: '现金', emoji: '💵' },
  { value: 'BANK_TRANSFER', label: '转账', emoji: '🏦' },
];

function isUnsettled(bill: Bill): boolean {
  return (
    bill.status === BillStatus.UNPAID || bill.status === BillStatus.PENDING
  );
}

/** 账单是否逾期（派生：截止日已过且未结清） */
function isOverdueBill(bill: Bill): boolean {
  return isUnsettled(bill) && dayjs(bill.dueDate).isBefore(dayjs(), 'day');
}

function overdueDays(bill: Bill): number {
  return dayjs().diff(dayjs(bill.dueDate), 'day');
}

function billRemaining(bill: Bill): number {
  return bill.totalAmount - bill.paidAmount;
}

/** 按房间聚合的租约级分组（一次收齐的载体） */
type LeaseGroup = {
  leaseId: string;
  roomNo: string;
  apartmentName: string;
  tenantName: string;
  /** 全部未结账单（含待抄表） */
  unsettled: BillWithOverdue[];
  /** 待抄表（PENDING）账单数，本次收款不参与 */
  pendingCount: number;
  /** 全部未结合计待收 */
  totalRemaining: number;
  /** 本次可收合计（排除 PENDING） */
  collectibleRemaining: number;
  overdue: boolean;
  maxOverdueDays: number;
  earliestDueDate: string;
};

/** 视图模式：按账单（逐张）/ 按房间（聚合一次收齐） */
type ViewMode = 'bill' | 'room';

/** 账单内容明细：平铺为「租金 ¥1,900 ＋ 管理费 ¥50 ＋ 水电 ¥103」 */
function renderBillContent(bill: Bill): React.ReactNode {
  const items = bill.items ?? [];
  if (!items.length) return enumLabel(BILL_SOURCE, bill.source);
  // 按 category 聚合
  const byCat = new Map<string, number>();
  for (const item of items) {
    byCat.set(item.category, (byCat.get(item.category) ?? 0) + item.amount);
  }
  const order = ['RENT', 'FEE', 'UTILITY', 'DEPOSIT', 'OTHER'];
  const parts = [...byCat.entries()]
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(
      ([cat, amt]) => `${enumLabel(BILL_CATEGORY, cat)} ${formatAmount(amt)}`,
    );
  return <span>{parts.join(' ＋ ')}</span>;
}

/** 分段筛选按钮文案（原型风格：全部 / 仅看逾期 / 待收 / 已结清） */
const SEG_LABELS: Record<Segment, string> = {
  all: '全部',
  overdue: '仅看逾期',
  unpaid: '待收',
  paid: '已结清',
};

export default function BillListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [searchParams, setSearchParams] = useSearchParams();

  // 一次性拉全量账单，分段筛选与计数均在客户端完成（保证计数一致）
  const { data, isLoading, refetch } = useBillsControllerList();
  const bills = useMemo(
    () => (data?.data ?? []) as unknown as BillWithOverdue[],
    [data],
  );

  const [segment, setSegment] = useState<Segment>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('room');
  const [apartmentId, setApartmentId] = useState<string>();
  const [keyword, setKeyword] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  // 生成账单弹窗里的租约选项
  const { data: leasesData } = useLeasesControllerList();
  const leaseOptions = useMemo(
    () =>
      (leasesData?.data ?? []).map((lease) => ({
        value: lease.id,
        label: `${lease.room?.roomNo ?? lease.roomId} - ${lease.tenant?.name ?? lease.tenantId}`,
      })),
    [leasesData],
  );

  // 公寓名选项
  const apartmentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of bills) {
      const id = b.lease?.room?.apartment?.id;
      const name = b.lease?.room?.apartment?.name;
      if (id && name && !map.has(id)) map.set(id, name);
    }
    return [...map.entries()].map(([value, label]) => ({ value, label }));
  }, [bills]);

  const [generateOpen, setGenerateOpen] = useState(false);
  const [paymentBill, setPaymentBill] = useState<Bill | null>(null);
  const [paymentGroup, setPaymentGroup] = useState<LeaseGroup | null>(null);
  const [readingBill, setReadingBill] = useState<Bill | null>(null);
  const [writeOffBill, setWriteOffBill] = useState<Bill | null>(null);
  const [detailBill, setDetailBill] = useState<Bill | null>(null);

  const [generateForm] = Form.useForm<GenerateFormValues>();
  const [readingForm] = Form.useForm<ReadingFormValues>();
  const [writeOffForm] = Form.useForm<{ note: string }>();

  // 读数补录：取水电条目最早的 periodStart 作为计费周期起点
  const readingPeriodStart = useMemo(() => {
    if (!readingBill) return undefined;
    const starts = (readingBill.items ?? [])
      .filter((i) => i.category === BillItemCategory.UTILITY)
      .map((i) => i.periodStart)
      .sort();
    return starts[0];
  }, [readingBill]);
  const readingRoomId = readingBill?.lease?.roomId;
  // 查该房间 ≤ 周期起点的历史读数（后端按 readingDate DESC 返回），用于回填上期读数
  const { data: readingsData } = useMeterReadingsControllerList(
    readingRoomId
      ? { roomId: readingRoomId, endDate: readingPeriodStart }
      : undefined,
    { query: { enabled: readingBill !== null && !!readingRoomId } },
  );
  // 按表类型各取最新一条（列表已 DESC）作为上期读数，仅填空字段、不覆盖用户手填
  useEffect(() => {
    if (!readingBill || !readingsData) return;
    const readings = (readingsData.data ?? []) as MeterReading[];
    const latest = (type: 'WATER' | 'POWER') =>
      readings.find(
        (r) =>
          r.meter?.type === type &&
          (!readingPeriodStart ||
            !dayjs(r.readingDate).isAfter(dayjs(readingPeriodStart), 'day')),
      )?.value;
    const prevWater = latest('WATER');
    const prevPower = latest('POWER');
    const patch: Partial<ReadingFormValues> = {};
    if (
      prevWater !== undefined &&
      readingForm.getFieldValue('previousWater') === undefined
    ) {
      patch.previousWater = prevWater;
    }
    if (
      prevPower !== undefined &&
      readingForm.getFieldValue('previousPower') === undefined
    ) {
      patch.previousPower = prevPower;
    }
    if (Object.keys(patch).length) readingForm.setFieldsValue(patch);
  }, [readingBill, readingsData, readingPeriodStart, readingForm]);

  // 实时金额：读数 × 租约单价，缺读数不显示，本期 < 上期红字提示
  const prevWaterVal = Form.useWatch('previousWater', readingForm);
  const curWaterVal = Form.useWatch('currentWater', readingForm);
  const prevPowerVal = Form.useWatch('previousPower', readingForm);
  const curPowerVal = Form.useWatch('currentPower', readingForm);
  const waterUsage =
    typeof prevWaterVal === 'number' && typeof curWaterVal === 'number'
      ? curWaterVal - prevWaterVal
      : null;
  const powerUsage =
    typeof prevPowerVal === 'number' && typeof curPowerVal === 'number'
      ? curPowerVal - prevPowerVal
      : null;
  const waterAmount =
    waterUsage !== null && readingBill?.lease?.waterUnitPrice != null
      ? waterUsage * readingBill.lease.waterUnitPrice
      : null;
  const powerAmount =
    powerUsage !== null && readingBill?.lease?.powerUnitPrice != null
      ? powerUsage * readingBill.lease.powerUnitPrice
      : null;

  const generateMutation = useBillsControllerGenerate({
    mutation: {
      onSuccess: () => {
        message.success('账单生成完成');
        setGenerateOpen(false);
        void refetch();
      },
      onError: showError,
    },
  });
  const paymentMutation = useBillsControllerRecordPayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功');
        setPaymentBill(null);
        void refetch();
      },
      onError: showError,
    },
  });
  // 租约级合并收款：一笔金额按账期从旧到新自动分摊到该租约全部未结账单
  const leasePaymentMutation = useLeasePaymentsControllerRecordLeasePayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功，已按账期自动分摊销账');
        setPaymentGroup(null);
        void refetch();
      },
      onError: showError,
    },
  });
  const readingMutation = useBillsControllerApplyUtilityReading({
    mutation: {
      onSuccess: () => {
        message.success('读数已补录');
        setReadingBill(null);
        void refetch();
      },
      onError: showError,
    },
  });
  const retryMutation = useBillsControllerRetryBilling({
    mutation: {
      onSuccess: () => {
        message.success('已重新出账');
        void refetch();
      },
      onError: showError,
    },
  });
  const writeOffMutation = useBillsControllerWriteOff({
    mutation: {
      onSuccess: () => {
        message.success('核销成功');
        setWriteOffBill(null);
        void refetch();
      },
      onError: showError,
    },
  });
  const voidMutation = useBillsControllerVoid({
    mutation: {
      onSuccess: () => {
        message.success('账单已作废');
        void refetch();
      },
      onError: showError,
    },
  });
  const removeMutation = useBillsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('账单已删除');
        void refetch();
      },
      onError: showError,
    },
  });

  // 处理 URL 参数：?overdue=1 / ?due=today / ?q=关键词 / ?collect=1
  useEffect(() => {
    const overdue = searchParams.get('overdue');
    const due = searchParams.get('due');
    const q = searchParams.get('q');
    if (overdue === '1') {
      setSegment('overdue');
      setOverdueOnly(true);
    } else if (due === 'today') {
      setSegment('unpaid');
    }
    if (q) setKeyword(q);
    if (searchParams.get('collect') === '1') {
      setSegment('unpaid');
      message.info('请选择一笔待收账单后点击「收款」');
    }
    if (overdue || due || q || searchParams.get('collect')) {
      const next = new URLSearchParams(searchParams);
      ['overdue', 'due', 'q', 'collect'].forEach((k) => next.delete(k));
      setSearchParams(next, { replace: true });
    }
    // 仅在首次挂载时消费 URL 参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  // 计算各分段计数
  const counts = useMemo(() => {
    const overdue = bills.filter(isOverdueBill);
    const unpaid = bills.filter(isUnsettled);
    const paid = bills.filter((b) => b.status === BillStatus.PAID);
    return {
      all: bills.length,
      overdue: overdue.length,
      unpaid: unpaid.length,
      paid: paid.length,
    };
  }, [bills]);

  // 客户端过滤 + 排序（逾期行置顶，按逾期天数降序）
  const filtered = useMemo(() => {
    let list = bills;
    if (segment === 'overdue') list = list.filter(isOverdueBill);
    else if (segment === 'unpaid') list = list.filter(isUnsettled);
    else if (segment === 'paid')
      list = list.filter((b) => b.status === BillStatus.PAID);

    if (overdueOnly && segment !== 'overdue') list = list.filter(isOverdueBill);

    if (apartmentId) {
      list = list.filter((b) => b.lease?.room?.apartment?.id === apartmentId);
    }
    if (keyword.trim()) {
      const kw = keyword.trim();
      list = list.filter(
        (b) =>
          (b.lease?.room?.roomNo ?? '').includes(kw) ||
          (b.lease?.tenant?.name ?? '').includes(kw),
      );
    }
    // 排序：逾期在前（按逾期天数降序），其后按截止日升序
    return [...list].sort((a, b) => {
      const aOd = isOverdueBill(a);
      const bOd = isOverdueBill(b);
      if (aOd && !bOd) return -1;
      if (!aOd && bOd) return 1;
      if (aOd && bOd) return overdueDays(b) - overdueDays(a);
      return dayjs(a.dueDate).valueOf() - dayjs(b.dueDate).valueOf();
    });
  }, [bills, segment, overdueOnly, apartmentId, keyword]);

  // 按房间（租约）聚合：仅展示存在未结账单的分组；逾期分组置顶
  const roomGroups = useMemo(() => {
    const map = new Map<string, LeaseGroup>();
    for (const b of filtered) {
      if (!isUnsettled(b)) continue;
      let g = map.get(b.leaseId);
      if (!g) {
        g = {
          leaseId: b.leaseId,
          roomNo: b.lease?.room?.roomNo ?? `租约 ${b.leaseId.slice(0, 8)}`,
          apartmentName: b.lease?.room?.apartment?.name ?? '',
          tenantName: b.lease?.tenant?.name ?? '',
          unsettled: [],
          pendingCount: 0,
          totalRemaining: 0,
          collectibleRemaining: 0,
          overdue: false,
          maxOverdueDays: 0,
          earliestDueDate: b.dueDate,
        };
        map.set(b.leaseId, g);
      }
      g.unsettled.push(b);
      const remaining = billRemaining(b);
      g.totalRemaining += remaining;
      if (b.status === BillStatus.PENDING) {
        g.pendingCount += 1;
      } else {
        g.collectibleRemaining += remaining;
      }
      if (isOverdueBill(b)) {
        g.overdue = true;
        g.maxOverdueDays = Math.max(g.maxOverdueDays, overdueDays(b));
      }
      if (dayjs(b.dueDate).isBefore(dayjs(g.earliestDueDate))) {
        g.earliestDueDate = b.dueDate;
      }
    }
    return [...map.values()].sort((a, b) => {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      if (a.overdue && b.overdue) return b.maxOverdueDays - a.maxOverdueDays;
      return (
        dayjs(a.earliestDueDate).valueOf() - dayjs(b.earliestDueDate).valueOf()
      );
    });
  }, [filtered]);

  const handleGenerate = async () => {
    const values = await generateForm.validateFields();
    generateMutation.mutate({
      data: {
        leaseId: values.leaseId,
        today: values.today?.format('YYYY-MM-DD'),
      },
    });
  };

  const handleReading = async () => {
    if (!readingBill) return;
    const values = await readingForm.validateFields();
    readingMutation.mutate({
      id: readingBill.id,
      data: {
        previousWater: values.previousWater,
        currentWater: values.currentWater,
        previousPower: values.previousPower,
        currentPower: values.currentPower,
      },
    });
  };

  const handleWriteOff = async () => {
    if (!writeOffBill) return;
    const values = await writeOffForm.validateFields();
    writeOffMutation.mutate({
      id: writeOffBill.id,
      data: { note: values.note },
    });
  };

  // 明细抽屉：账单详情 + 低频操作（读数补录/重新出账/核销/作废/删除）
  const detailRemaining = detailBill
    ? detailBill.totalAmount - detailBill.paidAmount
    : 0;
  const detailUtility = detailBill
    ? (detailBill.items ?? []).some(
        (i) => i.category === BillItemCategory.UTILITY,
      )
    : false;
  const detailCanVoid = detailBill
    ? isUnsettled(detailBill) ||
      (detailBill.status === BillStatus.PAID &&
        detailBill.totalAmount === 0 &&
        detailBill.paidAmount === 0)
    : false;
  const detailCanRemove = detailBill
    ? (detailBill.status === BillStatus.PAID ||
        detailBill.status === BillStatus.VOID) &&
      detailBill.totalAmount === 0
    : false;

  return (
    <div>
      {/* 页面头：统一 PageHeader */}
      <PageHeader
        title="账单 · 收款"
        sub="按房间查看应收账单，逾期账单会置顶并标红提醒。收款只需两步：选账单 → 记金额。"
        actions={
          <div className="ux-select">
            <Select
              allowClear
              placeholder="2026-08 账期"
              style={{ width: 160 }}
              options={[
                { value: '2026-08', label: '2026-08 账期' },
                { value: '2026-07', label: '2026-07 账期' },
                { value: 'all', label: '全部账期' },
              ]}
            />
          </div>
        }
      />

      <PageCard>
        {/* 筛选栏：视图切换 + 分段状态 + 公寓 + 关键词 + 仅看逾期 */}
        <div className="ux-filterbar">
          {/* 视图切换：按账单逐张 / 按房间一次收齐 */}
          <SegmentedFilter
            items={[
              { key: 'room', label: '按房间' },
              { key: 'bill', label: '按账单' },
            ]}
            value={viewMode}
            onChange={(key) => {
              setViewMode(key as ViewMode);
              setPage(1);
            }}
          />
          <SegmentedFilter
            items={(Object.keys(SEG_LABELS) as Segment[]).map((s) => ({
              key: s,
              label: SEG_LABELS[s],
              count: counts[s],
            }))}
            value={segment}
            onChange={(key) => {
              const s = key as Segment;
              setSegment(s);
              setOverdueOnly(s === 'overdue');
            }}
          />
          <div className="ux-select">
            <Select
              allowClear
              placeholder="全部公寓"
              style={{ width: 160 }}
              options={apartmentOptions}
              value={apartmentId}
              onChange={(v) => setApartmentId(v)}
            />
          </div>
          <SearchInput
            placeholder="房间号 / 租客姓名"
            value={keyword}
            onChange={setKeyword}
          />
          {/* 原型风格自定义 switch：仅看逾期 */}
          <label className="ux-switch" htmlFor="bill-overdue-only">
            <input
              id="bill-overdue-only"
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setOverdueOnly(next);
                if (next) setSegment('overdue');
                else if (segment === 'overdue') setSegment('all');
              }}
            />
            <span className="track"></span>
            <span>仅看逾期</span>
          </label>
        </div>

        {/* 自定义 HTML table（ux-table 风格）+ 分页（ux-pager）：按账单 / 按房间两种视图 */}
        {viewMode === 'room' ? (
          <UxTable
            columns={[
              { key: 'room', title: '房间 · 租客', width: 170 },
              { key: 'bills', title: '未结账单' },
              { key: 'due', title: '最早截止日', width: 110, num: true },
              { key: 'remaining', title: '合计待收', width: 130, num: true },
              { key: 'status', title: '状态', width: 120, align: 'center' },
              { key: 'actions', title: '操作', width: 120, align: 'right' },
            ]}
            rows={roomGroups}
            renderRow={(group) => {
              const allPending = group.pendingCount === group.unsettled.length;
              return (
                <tr
                  key={group.leaseId}
                  className={group.overdue ? 'row-overdue' : ''}
                >
                  <RoomTenantCell
                    title={group.roomNo}
                    tenant={group.tenantName}
                    sub={group.apartmentName}
                  />
                  <td>
                    <div>
                      {group.unsettled.length} 笔未结
                      {group.pendingCount > 0 && (
                        <span className="ux-tag" style={{ marginLeft: 8 }}>
                          含 {group.pendingCount} 笔待抄表
                        </span>
                      )}
                    </div>
                    <div
                      className="ux-note"
                      style={{ marginTop: 2, fontSize: 12 }}
                    >
                      {group.unsettled
                        .map((b) =>
                          b.source === BillSource.DEPOSIT
                            ? enumLabel(BILL_SOURCE, b.source)
                            : `${dayjs(b.billingDate).format('YYYY-MM')}账期`,
                        )
                        .join('、')}
                    </div>
                  </td>
                  <td className="num">{formatDate(group.earliestDueDate)}</td>
                  <td className="num">
                    <MoneyText
                      value={group.totalRemaining}
                      tone={group.overdue ? 'red' : 'plain'}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      {group.overdue && (
                        <StatusTag tone="red">
                          逾期 {group.maxOverdueDays} 天
                        </StatusTag>
                      )}
                      {allPending && <StatusTag tone="gray">待抄表</StatusTag>}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="ux-btn sm primary"
                      disabled={group.collectibleRemaining <= 0}
                      title={
                        group.collectibleRemaining <= 0
                          ? '账单均待抄表，补录读数后才能收款'
                          : '一键收款该房间全部未结费用'
                      }
                      onClick={() => setPaymentGroup(group)}
                    >
                      一键收款
                    </button>
                  </td>
                </tr>
              );
            }}
            loading={isLoading}
            loadingText="加载中"
            emptyText="没有待收的房间（按房间视图仅展示未结清账单）"
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        ) : (
          <UxTable
            columns={[
              { key: 'room', title: '房间 · 租客', width: 160 },
              { key: 'content', title: '账单内容' },
              { key: 'period', title: '账期', width: 110, num: true },
              { key: 'due', title: '截止日', width: 110, num: true },
              { key: 'remaining', title: '待收金额', width: 130, num: true },
              { key: 'status', title: '状态', width: 100, align: 'center' },
              { key: 'actions', title: '操作', width: 150, align: 'right' },
            ]}
            rows={filtered}
            renderRow={(record) => {
              const overdue = isOverdueBill(record);
              const remaining = record.totalAmount - record.paidAmount;
              const settled = record.status === BillStatus.PAID;
              return (
                <tr key={record.id} className={overdue ? 'row-overdue' : ''}>
                  <RoomTenantCell
                    title={
                      record.lease?.room?.roomNo ??
                      `租约 ${record.leaseId?.slice(0, 8)}`
                    }
                    tenant={record.lease?.tenant?.name ?? ''}
                    sub={record.lease?.room?.apartment?.name ?? ''}
                  />
                  <td>
                    <div>{renderBillContent(record)}</div>
                    {overdue && (
                      <div style={{ fontSize: 12, color: 'var(--danger)' }}>
                        已逾期 {overdueDays(record)} 天
                      </div>
                    )}
                  </td>
                  <td className="num">
                    {dayjs(record.billingDate).format('YYYY-MM')}
                  </td>
                  <td className="num">{formatDate(record.dueDate)}</td>
                  <td className="num">
                    <MoneyText
                      value={remaining}
                      tone={overdue ? 'red' : settled ? 'green' : 'plain'}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      <EnumStatusTag map={BILL_STATUS} value={record.status} />
                      {overdue && <StatusTag tone="red">逾期</StatusTag>}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      {record.status === BillStatus.PENDING ? (
                        <button
                          type="button"
                          className="ux-btn sm primary"
                          onClick={() => setReadingBill(record)}
                        >
                          补读数
                        </button>
                      ) : record.status === BillStatus.UNPAID ? (
                        <button
                          type="button"
                          className="ux-btn sm primary"
                          onClick={() => setPaymentBill(record)}
                        >
                          收款
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="ux-btn sm"
                        onClick={() => setDetailBill(record)}
                      >
                        明细
                      </button>
                    </div>
                  </td>
                </tr>
              );
            }}
            loading={isLoading}
            loadingText="加载中"
            emptyText="没有符合条件的账单"
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        )}
      </PageCard>

      {/* 收款弹窗：顶部摘要卡 + 四宫格方式 + 金额默认全额（原型风格：520px） */}
      <PaymentModal
        open={paymentBill !== null}
        direction="collect"
        title="收款登记"
        okText="✓ 确认收款"
        methods={PAY_METHODS}
        initialAmount={
          paymentBill
            ? paymentBill.totalAmount - paymentBill.paidAmount
            : undefined
        }
        initialMethod="WECHAT"
        confirmLoading={paymentMutation.isPending}
        hint={
          <span>
            支持部分收款：输入少于待收金额即记为部分收款，余款保留待收。
          </span>
        }
        summary={
          paymentBill && (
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
                    {paymentBill.lease?.room?.apartment?.name ?? ''}{' '}
                    {paymentBill.lease?.room?.roomNo ?? ''} ·{' '}
                    {paymentBill.lease?.tenant?.name ?? ''}
                  </b>
                  <div className="ux-note" style={{ marginTop: 2 }}>
                    {dayjs(paymentBill.billingDate).format('YYYY-MM')} 账期 ·{' '}
                    {renderBillContent(paymentBill)}
                  </div>
                </div>
                {isOverdueBill(paymentBill) && (
                  <span className="ux-tag red">
                    逾期 {overdueDays(paymentBill)} 天
                  </span>
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  marginTop: 12,
                }}
              >
                <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                  待收金额
                </span>
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: isOverdueBill(paymentBill)
                      ? 'var(--danger)'
                      : 'var(--text-1)',
                  }}
                >
                  {formatAmount(
                    paymentBill.totalAmount - paymentBill.paidAmount,
                  )}
                </span>
              </div>
            </div>
          )
        }
        onCancel={() => setPaymentBill(null)}
        onSubmit={(values) => {
          if (!paymentBill) return;
          paymentMutation.mutate({
            id: paymentBill.id,
            data: {
              amount: values.amount,
              method: values.method as RecordPaymentDtoMethod,
              note: values.note,
              paidAt: values.paidAt?.format('YYYY-MM-DD'),
            },
          });
        }}
      />

      {/* 合并收款弹窗：按房间一次收齐（租约级收款，按账期从旧到新自动分摊） */}
      <PaymentModal
        open={paymentGroup !== null}
        direction="collect"
        title="一次收齐"
        okText="✓ 确认收款"
        methods={PAY_METHODS}
        initialAmount={
          paymentGroup ? paymentGroup.collectibleRemaining : undefined
        }
        initialMethod="WECHAT"
        confirmLoading={leasePaymentMutation.isPending}
        hint={
          <span>
            一笔收款将按账期从旧到新自动分摊到该房间全部未结账单；支持部分收款，余款保留待收。
          </span>
        }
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
                {paymentGroup.overdue && (
                  <span className="ux-tag red">
                    逾期 {paymentGroup.maxOverdueDays} 天
                  </span>
                )}
              </div>
              {/* 未结账单明细：待抄表账单灰显并标注不参与本次收款 */}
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
                          ? enumLabel(BILL_SOURCE, b.source)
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
                        {formatAmount(billRemaining(b))}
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
                    color: paymentGroup.overdue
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
        onCancel={() => setPaymentGroup(null)}
        onSubmit={(values) => {
          if (!paymentGroup) return;
          leasePaymentMutation.mutate({
            id: paymentGroup.leaseId,
            data: {
              amount: values.amount,
              method: values.method as RecordPaymentDtoMethod,
              note: values.note,
              paidAt: values.paidAt?.format('YYYY-MM-DD'),
            },
          });
        }}
      />

      {/* 明细抽屉：账单详情 + 低频操作 */}
      <Drawer
        title="账单明细"
        open={detailBill !== null}
        onClose={() => setDetailBill(null)}
        width={460}
        extra={
          detailBill && (
            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
              {detailUtility && isUnsettled(detailBill) && (
                <>
                  <button
                    type="button"
                    className="ux-btn sm"
                    onClick={() => {
                      setReadingBill(detailBill);
                      setDetailBill(null);
                    }}
                  >
                    读数补录
                  </button>
                  <ConfirmButton
                    title="按已有抄表读数重新计算水电金额？"
                    onConfirm={() =>
                      retryMutation.mutate({ id: detailBill.id })
                    }
                  >
                    重新出账
                  </ConfirmButton>
                </>
              )}
              {isUnsettled(detailBill) && detailRemaining > 0 && (
                <button
                  type="button"
                  className="ux-btn sm"
                  onClick={() => {
                    setWriteOffBill(detailBill);
                    setDetailBill(null);
                  }}
                >
                  核销
                </button>
              )}
              {detailCanVoid && (
                <ConfirmButton
                  title="确认作废该账单？"
                  description="作废后不可恢复，条目金额将清零。"
                  danger
                  onConfirm={() => voidMutation.mutate({ id: detailBill.id })}
                >
                  作废
                </ConfirmButton>
              )}
              {detailCanRemove && (
                <ConfirmButton
                  title="确认删除该账单？"
                  description="仅零额的已结清/已作废账单可删除。"
                  danger
                  onConfirm={() => removeMutation.mutate({ id: detailBill.id })}
                >
                  删除
                </ConfirmButton>
              )}
            </div>
          )
        }
      >
        {detailBill && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="房间">
              {detailBill.lease?.room?.apartment?.name ?? ''}{' '}
              {detailBill.lease?.room?.roomNo ?? ''}
            </Descriptions.Item>
            <Descriptions.Item label="租客">
              {detailBill.lease?.tenant?.name ?? ''}
            </Descriptions.Item>
            <Descriptions.Item label="出账日 / 截止日">
              {formatDate(detailBill.billingDate)} ~{' '}
              {formatDate(detailBill.dueDate)}
            </Descriptions.Item>
            <Descriptions.Item label="来源">
              {enumLabel(BILL_SOURCE, detailBill.source)}
            </Descriptions.Item>
            <Descriptions.Item label="状态">
              <div
                style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}
              >
                <EnumStatusTag map={BILL_STATUS} value={detailBill.status} />
                {isOverdueBill(detailBill) && (
                  <StatusTag tone="red">
                    逾期 {overdueDays(detailBill)} 天
                  </StatusTag>
                )}
              </div>
            </Descriptions.Item>
            <Descriptions.Item label="应收金额">
              {formatAmount(detailBill.totalAmount)}
            </Descriptions.Item>
            <Descriptions.Item label="已收">
              {formatAmount(detailBill.paidAmount)}
            </Descriptions.Item>
            <Descriptions.Item label="待收">
              <MoneyText
                value={detailRemaining}
                tone={detailRemaining > 0 ? 'red' : 'green'}
              />
            </Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>

      {/* 生成账单 */}
      <Modal
        title="生成账单"
        open={generateOpen}
        onCancel={() => setGenerateOpen(false)}
        onOk={() => {
          void handleGenerate();
        }}
        confirmLoading={generateMutation.isPending}
        destroyOnHidden
        okText="✓ 生成"
        cancelText="取消"
      >
        <div className="ux-note" style={{ marginBottom: 12 }}>
          生成是幂等的：重复执行不会重复出账。不选租约时为所有租约生成到期账单。
        </div>
        <Form form={generateForm} layout="vertical" preserve={false}>
          <Form.Item name="leaseId" label="租约（可选）">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="不选则为全部租约生成"
              options={leaseOptions}
            />
          </Form.Item>
          <Form.Item name="today" label="出账基准日（可选）">
            <DatePicker style={{ width: '100%' }} placeholder="默认今天" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 读数补录 */}
      <Modal
        title="水电读数补录"
        open={readingBill !== null}
        onCancel={() => setReadingBill(null)}
        onOk={() => {
          void handleReading();
        }}
        confirmLoading={readingMutation.isPending}
        destroyOnHidden
        okText="✓ 保存"
        cancelText="取消"
      >
        <Form form={readingForm} layout="vertical" preserve={false}>
          <Form.Item
            name="previousWater"
            label="水表上期读数"
            rules={[{ required: true, message: '请输入水表上期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="currentWater"
            label="水表本期读数"
            rules={[{ required: true, message: '请输入水表本期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="previousPower"
            label="电表上期读数"
            rules={[{ required: true, message: '请输入电表上期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="currentPower"
            label="电表本期读数"
            rules={[{ required: true, message: '请输入电表本期读数' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
        {/* 实时计算金额：读数 × 租约单价；本期 < 上期红字提示 */}
        {(waterAmount !== null || powerAmount !== null) && (
          <div className="ux-note" style={{ marginTop: 12 }}>
            {waterAmount !== null && (
              <div
                style={{
                  color: waterUsage! < 0 ? 'var(--danger)' : undefined,
                }}
              >
                水费：{formatAmount(waterUsage! < 0 ? 0 : waterAmount)}
                {waterUsage! < 0 && '（本期读数小于上期）'}
              </div>
            )}
            {powerAmount !== null && (
              <div
                style={{
                  color: powerUsage! < 0 ? 'var(--danger)' : undefined,
                }}
              >
                电费：{formatAmount(powerUsage! < 0 ? 0 : powerAmount)}
                {powerUsage! < 0 && '（本期读数小于上期）'}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* 核销 */}
      <Modal
        title="核销账单"
        open={writeOffBill !== null}
        onCancel={() => setWriteOffBill(null)}
        onOk={() => {
          void handleWriteOff();
        }}
        confirmLoading={writeOffMutation.isPending}
        destroyOnHidden
        okText="✓ 确认核销"
        cancelText="取消"
      >
        <div className="ux-note" style={{ marginBottom: 12 }}>
          核销用于确认收不回的尾账，账单将转为「已核销」，不再计入未收。
        </div>
        <Form form={writeOffForm} layout="vertical" preserve={false}>
          <Form.Item
            name="note"
            label="核销原因"
            rules={[{ required: true, message: '请输入核销原因' }]}
          >
            <Input.TextArea rows={3} className="ux-textarea" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
