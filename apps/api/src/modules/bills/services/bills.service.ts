import { isHandedOver } from '../../leases/entities/lease.entity';
import {
  BillStatementDto,
  BillStatementQueryDto,
  StatementView,
} from '../dto/bill-statement.dto';
import {
  collectibleAmount,
  recoverableAmount,
  refundAvailable,
  billMoneyView,
} from '../utils/bill-amounts';
import {
  monthKeyOf,
  businessToday,
  businessDateStart,
} from '../../../common/utils/date.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { recordBillAudit } from '../utils/bill-audit';
import { BillAudit } from '../entities/bill-audit.entity';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  DataSource,
  EntityManager,
  In,
  Not,
  SelectQueryBuilder,
} from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { resolvePagination } from '../../../common/utils/paginate';
import { DepositStatus } from '../../deposit-accounts/entities/deposit.entity';
import { DepositService } from '../../deposit-accounts';
import {
  LeaseBillingCursorService,
  isImportedLeaseManaged,
} from '../../leases';
import { BillStatusCountsDto } from '../dto/bill-status-counts.dto';
import {
  LeaseBillGroupDto,
  LeaseBillGroupsQueryDto,
} from '../dto/lease-bill-group.dto';
import { ListBillsQueryDto } from '../dto/list-bills-query.dto';
import {
  LeasePendingSummaryDto,
  PendingSummaryDto,
} from '../dto/pending-summary.dto';
import {
  Bill,
  BillSource,
  BillStatus,
  receivableDueDate,
} from '../entities/bill.entity';
import { PaymentRefund } from '../entities/payment-refund.entity';

dayjs.extend(utc);

/** 逾期派生口径（T3 决策：不落库、不依赖 cron）：未结清且 dueDate 早于今天 */
const OPEN_BILL_STATUSES = [
  BillStatus.UNPAID,
  BillStatus.PARTIAL,
  BillStatus.PENDING,
];

const statementViews: Record<StatementView, string> = {
  COLLECTIBLE: 'collectible > 0',
  UNPAID: 'collectible > 0 AND NOT partial',
  PARTIAL: 'collectible > 0 AND partial',
  REFUND: 'refund > 0',
  VOID: 'voided',
  WRITTEN_OFF: 'collectible=0 AND refund=0 AND written',
  PENDING: 'collectible=0 AND refund=0 AND NOT written AND pending',
  PAID: 'collectible=0 AND refund=0 AND NOT voided AND NOT written AND NOT pending',
};

/** 账单列表/计数/分组共用的筛选条件 */
interface BillFilters {
  keyword?: string;
  apartmentId?: string;
  leaseId?: string;
  /** 账期月份（YYYY-MM），按交租日所在月份过滤 */
  billingMonth?: string;
  /** 排除某来源的账单（账单收款页排除退租结算单） */
  excludeSource?: BillSource;
}

export const isBillOverdue = (
  bill: Pick<
    Bill,
    'dueDate' | 'issuance' | 'status' | 'paidAmount' | 'totalAmount'
  > & {
    confirmedAmount?: number | null;
  },
  today: Date = businessDateStart(),
): boolean =>
  (bill.issuance?.statement?.dueDate ?? bill.dueDate) != null &&
  OPEN_BILL_STATUSES.includes(bill.status) &&
  dayjs
    .utc(bill.issuance?.statement?.dueDate ?? bill.dueDate)
    .startOf('day')
    .isBefore(dayjs.utc(today).startOf('day')) &&
  subMoney(bill.confirmedAmount ?? bill.totalAmount ?? 0, bill.paidAmount) > 0;

/**
 * 汇总单个租约的未结账单为一个分组（bills 需已按未结清/逾期口径过滤）。
 * 金额合计用 addMoney 避免浮点误差；最早截止日按日期字符串比较（date 列形如 YYYY-MM-DD）。
 * 单笔余额钳制为非负：负净额结算账单（退付）与超收账单不应拉低合计待收。
 */
const summarizeLeaseGroup = (
  leaseId: string,
  bills: Bill[],
): LeaseBillGroupDto => {
  const today = dayjs.utc(businessToday()).startOf('day');
  const group: LeaseBillGroupDto = {
    leaseId,
    roomNo: bills[0]?.lease?.room?.roomNo ?? `租约 ${leaseId.slice(0, 8)}`,
    apartmentName: bills[0]?.lease?.room?.apartment?.name ?? '',
    tenantName: bills[0]?.lease?.tenant?.name ?? null,
    unsettled: bills,
    collectibleStatements: [],
    pendingCount: 0,
    totalRemaining: 0,
    collectibleRemaining: 0,
    hasOverdue: false,
    maxOverdueDays: 0,
    earliestDueDate: null,
  };
  const statements = new Map<
    string,
    LeaseBillGroupDto['collectibleStatements'][number]
  >();
  for (const bill of bills) {
    const dueDate = bill.issuance?.statement?.dueDate ?? bill.dueDate;
    const amount = collectibleAmount(bill);
    if (bill.issuance?.statement && amount > 0) {
      const { id, ref } = bill.issuance.statement;
      const statement = statements.get(id) ?? { id, ref, amount: 0 };
      statement.amount = addMoney(statement.amount, amount);
      statements.set(id, statement);
    }
    const remaining = Math.max(
      0,
      subMoney(bill.confirmedAmount ?? bill.totalAmount ?? 0, bill.paidAmount),
    );
    group.totalRemaining = addMoney(group.totalRemaining, remaining);
    if (bill.status === BillStatus.PENDING) {
      group.pendingCount += 1;
    }
    group.collectibleRemaining = addMoney(
      group.collectibleRemaining,
      remaining,
    );
    if (isBillOverdue(bill)) {
      group.hasOverdue = true;
      group.maxOverdueDays = Math.max(
        group.maxOverdueDays,
        today.diff(dayjs.utc(dueDate), 'day'),
      );
    }
    if (
      dueDate &&
      (group.earliestDueDate === null ||
        String(dueDate) < group.earliestDueDate)
    ) {
      group.earliestDueDate = String(dueDate);
    }
  }
  group.collectibleStatements = [...statements.values()];
  return group;
};

/** 账单查询与管理：列表、详情、作废、删除 */
@Injectable()
export class BillsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly billingCursor: LeaseBillingCursorService,
  ) {}

  /**
   * 账单列表（服务端分页 + 筛选；含租约房间/公寓/租客、收款，附派生 isOverdue）。
   * 排序：逾期在前（逾期越久越靠前），其余按截止日升序，无截止日排最后。
   * 实现上先按筛选条件取当页账单 id（raw 查询），再按 id 加载完整关联：
   * 规避 TypeORM take/skip 在 join 下重写 DISTINCT 子查询时对裸表达式排序的误处理。
   */
  async list(
    query: ListBillsQueryDto,
  ): Promise<PaginatedResult<Bill & { isOverdue: boolean }>> {
    const { skip, take } = resolvePagination(query.page, query.pageSize);

    const filtered = () => {
      const qb = this.filteredBills(query);
      this.applyStatusFilters(qb, query);
      return qb;
    };

    const order = this.overdueCondition('order');
    const [total, idRows] = await Promise.all([
      filtered().getCount(),
      filtered()
        .select('bill.id', 'id')
        .addSelect(`CASE WHEN ${order.sql} THEN 0 ELSE 1 END`, 'overdueRank')
        .setParameters(order.params)
        .orderBy('"overdueRank"', 'ASC')
        .addOrderBy('statement.dueDate', 'ASC', 'NULLS LAST')
        .addOrderBy('bill.id', 'ASC')
        .offset(skip)
        .limit(take)
        .getRawMany<{ id: string }>(),
    ]);
    if (idRows.length === 0) return { items: [], total };

    const ids = idRows.map((row) => row.id);
    const bills = await this.baseBillQuery()
      .andWhere('bill.id IN (:...ids)', { ids })
      .getMany();
    const byId = new Map(bills.map((bill) => [bill.id, bill]));
    return {
      items: ids
        .map((id) => byId.get(id))
        .filter((bill): bill is Bill => !!bill)
        .map((bill) => ({
          ...billMoneyView(bill),
          isOverdue: isBillOverdue(bill),
        })),
      total,
    };
  }

  /** 分段计数（全部/逾期/待收/待核实/已结清），与列表共用筛选维度但不含状态 */
  async statusCounts(filters: BillFilters): Promise<BillStatusCountsDto> {
    const overdue = this.overdueCondition('count');
    // 这里只连接单值关联，四项计数可共享同一份快照，每笔费用只出现一次。
    const counts = await this.filteredBills(filters)
      .select('COUNT(*)', 'all')
      .addSelect(`COUNT(*) FILTER (WHERE ${overdue.sql})`, 'overdue')
      .addSelect(
        'COUNT(*) FILTER (WHERE bill.status IN (:...openStatuses))',
        'unpaid',
      )
      .addSelect('COUNT(*) FILTER (WHERE bill.status = :paidStatus)', 'paid')
      .setParameters({
        ...overdue.params,
        openStatuses: OPEN_BILL_STATUSES,
        paidStatus: BillStatus.PAID,
      })
      .getRawOne<{
        all: string;
        overdue: string;
        unpaid: string;
        paid: string;
      }>();
    return {
      all: Number(counts!.all),
      overdue: Number(counts!.overdue),
      unpaid: Number(counts!.unpaid),
      unverified: 0,
      paid: Number(counts!.paid),
    };
  }

  /**
   * 按租约分组的未结账单（账单「按房间」视图）：服务端按组分页，
   * 逾期分组置顶（逾期越久越靠前），其余按最早截止日升序。
   */
  async leaseGroups(
    query: LeaseBillGroupsQueryDto,
  ): Promise<PaginatedResult<LeaseBillGroupDto>> {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const today = dayjs.utc(businessToday()).startOf('day').toDate();

    /** 组内逾期判定（基础查询已限定未结清状态，只需截止日与余额条件） */
    const groupOverdueSql = `statement."dueDate" < :groupToday AND (bill."confirmedAmount" - bill."paidAmount") > 0`;

    const base = () => {
      const qb = this.bills()
        .createQueryBuilder('bill')
        .innerJoin('bill.lease', 'lease')
        .leftJoin('bill.issuance', 'issuance')
        .leftJoin('issuance.statement', 'statement')
        .leftJoin('lease.room', 'room')
        .leftJoin('lease.tenant', 'tenant')
        .where(
          `lease."managementHandoverId" IS NULL AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))`,
        )
        .andWhere('bill.status IN (:...openStatuses)', {
          openStatuses: OPEN_BILL_STATUSES,
        });
      this.applyBillFilters(qb, query);
      if (query.overdue === true) {
        qb.andWhere(groupOverdueSql, { groupToday: today });
      }
      return qb;
    };

    const countRow = await base()
      .select('COUNT(DISTINCT bill."leaseId")', 'cnt')
      .getRawOne<{ cnt: string }>();
    const total = Number(countRow?.cnt ?? 0);
    if (total === 0) return { items: [], total: 0 };

    // 当前页的租约 id 与排序键：逾期分组在前（最早逾期截止日越小越靠前），其后按最早截止日升序
    const groupRows = await base()
      .select('bill."leaseId"', 'leaseId')
      .addSelect(
        `MAX(CASE WHEN ${groupOverdueSql} THEN 1 ELSE 0 END)`,
        'hasOverdue',
      )
      .addSelect(
        `MIN(CASE WHEN ${groupOverdueSql} THEN statement."dueDate" END)`,
        'overdueDue',
      )
      .addSelect('MIN(statement."dueDate")', 'earliestDue')
      .setParameter('groupToday', today)
      .groupBy('bill."leaseId"')
      .orderBy('"hasOverdue"', 'DESC')
      .addOrderBy('"overdueDue"', 'ASC', 'NULLS LAST')
      .addOrderBy('"earliestDue"', 'ASC', 'NULLS LAST')
      .addOrderBy('bill."leaseId"', 'ASC')
      .offset(skip)
      .limit(take)
      .getRawMany<{ leaseId: string }>();

    // 拉取当前页租约的全部未结账单（与分组筛选口径一致），组内按账期从旧到新
    const leaseIds = groupRows.map((row) => row.leaseId);
    const billsQb = this.bills()
      .createQueryBuilder('bill')
      .leftJoinAndSelect('bill.issuance', 'issuance')
      .leftJoinAndSelect('issuance.statement', 'statement')
      .leftJoinAndSelect('bill.lease', 'lease')
      .leftJoinAndSelect('lease.room', 'room')
      .leftJoinAndSelect('room.apartment', 'apartment')
      .leftJoinAndSelect('lease.tenant', 'tenant')
      .leftJoinAndSelect('bill.payments', 'payments')
      .where('bill."leaseId" IN (:...leaseIds)', { leaseIds })
      .andWhere('bill.status IN (:...openStatuses)', {
        openStatuses: OPEN_BILL_STATUSES,
      })
      .orderBy('bill."billingDate"', 'ASC')
      .addOrderBy('bill.id', 'ASC');
    if (query.excludeSource) {
      billsQb.andWhere('bill.source != :excludeSource', {
        excludeSource: query.excludeSource,
      });
    }
    if (query.overdue === true) {
      billsQb.andWhere(groupOverdueSql, { groupToday: today });
    }
    const bills = await billsQb.getMany();

    const billsByLease = new Map<string, Bill[]>();
    for (const bill of bills) {
      const list = billsByLease.get(bill.leaseId) ?? [];
      list.push(bill);
      billsByLease.set(bill.leaseId, list);
    }
    return {
      items: groupRows.map((row) =>
        summarizeLeaseGroup(row.leaseId, billsByLease.get(row.leaseId) ?? []),
      ),
      total,
    };
  }

  /** 先按整单归集，不展开核销明细，避免多次收款重复计算同一项费用。 */
  private statementAmounts(month?: string, apartmentId?: string) {
    const fees = this.filteredBills({ apartmentId }).andWhere(
      'statement.id IS NOT NULL',
    );
    if (month)
      fees.andWhere(`to_char(statement."dueDate",'YYYY-MM') = :summaryMonth`, {
        summaryMonth: month,
      });
    return fees
      .select('statement.id', 'id')
      .addSelect(
        `SUM(CASE WHEN bill.status IN (:...openStatuses) AND bill."totalAmount">0
        THEN GREATEST(0,COALESCE(bill."confirmedAmount",bill."totalAmount")-bill."paidAmount") ELSE 0 END)`,
        'collectible',
      )
      .addSelect(
        `SUM(CASE WHEN bill.status NOT IN ('VOID','WRITTEN_OFF','UNVERIFIED','PENDING')
        THEN GREATEST(0,bill."paidAmount"-bill."totalAmount") ELSE 0 END)`,
        'refund',
      )
      .addSelect(
        `SUM(bill."paidAmount"-bill."settlementOffsetAmount"-COALESCE((SELECT sum(a."discountAmount") FROM payment_allocations a WHERE a."billId"=bill.id),0))`,
        'paid',
      )
      .addSelect(`bool_or(bill."paidAmount">0)`, 'partial')
      .addSelect(`bool_and(bill.status='VOID')`, 'voided')
      .addSelect(`bool_or(bill.status='WRITTEN_OFF')`, 'written')
      .addSelect(`bool_or(bill.status='PENDING')`, 'pending')
      .setParameter('openStatuses', OPEN_BILL_STATUSES)
      .groupBy('statement.id');
  }

  /** 与清单共用同一个状态判断。应收与应退独立统计，不能互相抵销。 */
  async statementSummary(month?: string, apartmentId?: string) {
    const statements = this.statementAmounts(month, apartmentId);
    const views = Object.values(StatementView);
    const totals = await this.dataSource
      .createQueryBuilder()
      .from('(' + statements.getQuery() + ')', 's')
      .setParameters(statements.getParameters())
      .select(
        views.flatMap((view) => {
          const condition = statementViews[view];
          const amount =
            view === StatementView.REFUND
              ? 'refund'
              : view === StatementView.PAID
                ? 'paid'
                : 'collectible';
          return [
            `COUNT(*) FILTER (WHERE ${condition})::int AS "${view}"`,
            `COALESCE(SUM(${amount}) FILTER (WHERE ${condition}),0) AS "${view}Amount"`,
          ];
        }),
      )
      .getRawOne<Record<string, string | number>>();
    return views.map((view) => ({
      view,
      count: Number(totals?.[view] ?? 0),
      amount: Number(totals?.[view + 'Amount'] ?? 0),
    }));
  }

  /** 按出账单据分页；筛选匹配任一费用后加载整单，以保留出具时的合计。 */
  async statements(
    query: BillStatementQueryDto,
    id?: string,
  ): Promise<PaginatedResult<BillStatementDto>> {
    const match = this.baseBillQuery().andWhere('statement.id IS NOT NULL');
    this.applyBillFilters(match, { ...query, billingMonth: undefined });
    if (query.billingMonth)
      match.andWhere(`to_char(statement."dueDate",'YYYY-MM') = :month`, {
        month: query.billingMonth,
      });
    if (query.view) {
      const amounts = this.statementAmounts(query.billingMonth);
      match.andWhere(
        `statement.id IN (SELECT s.id FROM (${amounts.getQuery()}) s WHERE ${statementViews[query.view]})`,
        amounts.getParameters(),
      );
    }
    if (query.dueToday) {
      this.filterCollectibleFees(match);
      match.andWhere('statement."dueDate" = :today', {
        today: businessToday(),
      });
    }
    if (id) match.andWhere('statement.id = :id', { id });
    if (query.hasUnsettled)
      match.andWhere('bill.status IN (:...statuses)', {
        statuses: [...OPEN_BILL_STATUSES, BillStatus.REFUND_PENDING],
      });
    const groups = match
      .select('statement.id', 'id')
      .addSelect('statement.ref', 'ref')
      .addSelect('statement."leaseId"', 'leaseId')
      .addSelect('statement."dueDate"', 'dueDate')
      .addSelect(`to_char(statement."dueDate", 'YYYY-MM')`, 'billingMonth')
      .addSelect('statement."issuedAt"', 'issuedAt')
      .groupBy('statement.id');
    const count = await this.dataSource
      .createQueryBuilder()
      .select('COUNT(*)', 'total')
      .from(`(${groups.getQuery()})`, 'statements')
      .setParameters(groups.getParameters())
      .getRawOne<{ total: string }>();
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const rows = await groups
      .orderBy('statement."issuedAt"', 'DESC')
      .addOrderBy('statement.id', 'DESC')
      .offset(skip)
      .limit(take)
      .getRawMany<
        Pick<
          BillStatementDto,
          'id' | 'ref' | 'leaseId' | 'issuedAt' | 'dueDate' | 'billingMonth'
        >
      >();
    const details = rows.length
      ? await this.baseBillQuery()
          .leftJoinAndSelect('bill.allocations', 'allocation')
          .andWhere('statement.id IN (:...ids)', {
            ids: rows.map((row) => row.id),
          })
          .orderBy('bill."createdAt"', 'ASC')
          .addOrderBy('bill.ref', 'ASC')
          .getMany()
      : [];
    const byStatement = new Map<string, Bill[]>();
    for (const bill of details) {
      const items = byStatement.get(bill.statementId!) ?? [];
      items.push(bill);
      byStatement.set(bill.statementId!, items);
    }
    const items = rows.map((row) => {
      const bills = byStatement.get(row.id) ?? [];
      const offsetAmount = addMoney(
        ...bills.map((bill) =>
          addMoney(
            bill.settlementOffsetAmount,
            ...(bill.allocations ?? []).map((item) => item.discountAmount),
          ),
        ),
      );

      return {
        ...row,
        fees: bills,
        totalAmount: addMoney(...bills.map((bill) => bill.issuedAmount ?? 0)),
        paidAmount: subMoney(
          addMoney(...bills.map((bill) => bill.paidAmount)),
          offsetAmount,
        ),
        offsetAmount,
        refundAmount: addMoney(...bills.map(refundAvailable)),
        collectibleAmount: addMoney(...bills.map(collectibleAmount)),
        recoverableAmount: addMoney(...bills.map(recoverableAmount)),
      };
    });
    return { items, total: Number(count?.total ?? 0) };
  }

  async statement(id: string) {
    const { items } = await this.statements({}, id);
    if (!items[0]) throw new NotFoundException('账单不存在');
    return items[0];
  }

  /** 按仍有正待收余额的整单统计总数、金额和上海业务日到期数。 */
  async pendingSummary(): Promise<PendingSummaryDto> {
    const row = await this.collectibleStatements()
      .select('COUNT(DISTINCT s.id)', 'pendingCount')
      .addSelect(
        'COALESCE(SUM(bill."confirmedAmount" - bill."paidAmount"), 0)',
        'pendingAmount',
      )
      .addSelect(
        'COUNT(DISTINCT s.id) FILTER (WHERE s."dueDate" = :today)',
        'dueTodayCount',
      )
      .addSelect(
        'COALESCE(SUM(bill."confirmedAmount" - bill."paidAmount") FILTER (WHERE s."dueDate" = :today), 0)',
        'dueTodayAmount',
      )
      .setParameter('today', businessToday())
      .getRawOne<{
        pendingCount: string;
        pendingAmount: string;
        dueTodayCount: string;
        dueTodayAmount: string;
      }>();
    return {
      pendingCount: Number(row?.pendingCount ?? 0),
      pendingAmount: roundMoney(Number(row?.pendingAmount ?? 0)),
      dueTodayCount: Number(row?.dueTodayCount ?? 0),
      dueTodayAmount: roundMoney(Number(row?.dueTodayAmount ?? 0)),
    };
  }

  /**
   * 按租约聚合待收（租约列表「待收」列）：待收/可收合计（仅正余额账单）、
   * 逾期标记与最大逾期天数。一行一个租约的紧凑聚合，替代全量拉账单。
   */
  async pendingByLease(): Promise<LeasePendingSummaryDto[]> {
    const today = dayjs.utc(businessToday()).startOf('day');
    const overdueDueSql = `CASE WHEN statement."dueDate" < :today AND (bill."confirmedAmount" - bill."paidAmount") > 0 THEN statement."dueDate" END`;
    const rows = await this.bills()
      .createQueryBuilder('bill')
      .innerJoin('bill.lease', 'lease')
      .leftJoin('bill.issuance', 'issuance')
      .leftJoin('issuance.statement', 'statement')
      .where(
        `lease."managementHandoverId" IS NULL AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))`,
      )
      .andWhere('bill.status IN (:...openStatuses)', {
        openStatuses: OPEN_BILL_STATUSES,
      })
      .select('bill."leaseId"', 'leaseId')
      .addSelect(
        'SUM(GREATEST(bill."confirmedAmount" - bill."paidAmount", 0))',
        'pending',
      )
      .addSelect(
        `SUM(GREATEST(bill."confirmedAmount" - bill."paidAmount", 0))`,
        'collectible',
      )
      .addSelect(`MIN(${overdueDueSql})`, 'overdueDue')
      .setParameter('today', today.toDate())
      .groupBy('bill."leaseId"')
      .getRawMany<{
        leaseId: string;
        pending: string;
        collectible: string;
        overdueDue: string | null;
      }>();
    return rows.map((row) => ({
      leaseId: row.leaseId,
      pending: roundMoney(Number(row.pending)),
      collectible: roundMoney(Number(row.collectible)),
      hasOverdue: row.overdueDue !== null,
      overdueDays: row.overdueDue
        ? today.diff(dayjs.utc(row.overdueDue), 'day')
        : 0,
    }));
  }

  /** 账单详情：收款流水按本单核销额展示，一笔跨单收款不会重复计入全额。 */
  async getById(id: string) {
    const bill = await this.bills().findOne({
      where: { id },
      relations: {
        lease: { room: { apartment: true }, tenant: true },
        allocations: { payment: true },
        issuance: { statement: true },
      },
    });
    if (!bill || bill.status === BillStatus.UNVERIFIED)
      throw new NotFoundException('账单不存在');
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new NotFoundException('账单不存在');
    const allocations = bill.allocations ?? [];
    const paymentIds = [
      ...new Set(allocations.map(({ payment }) => payment.id)),
    ];
    const refunds = paymentIds.length
      ? await this.dataSource.getRepository(PaymentRefund).find({
          where: { paymentId: In(paymentIds) },
        })
      : [];
    const refundedByPaymentId = new Map<string, number>();
    for (const refund of refunds) {
      refundedByPaymentId.set(
        refund.paymentId,
        addMoney(refundedByPaymentId.get(refund.paymentId) ?? 0, refund.amount),
      );
    }
    const payments = allocations.map((allocation) => ({
      ...allocation.payment,
      billId: bill.id,
      amount: allocation.amount,
      discountAmount: allocation.discountAmount,
      refundableAmount: allocation.payment.reversedAt
        ? 0
        : Math.max(
            0,
            subMoney(
              allocation.payment.amount,
              refundedByPaymentId.get(allocation.payment.id) ?? 0,
            ),
          ),
    }));
    const original = bill.adjustsBillId
      ? await this.bills().findOne({
          where: { id: bill.adjustsBillId },
          relations: { issuance: { statement: true } },
        })
      : null;
    return {
      ...billMoneyView({ ...bill, payments }),
      billingMonth: monthKeyOf(receivableDueDate(bill)),
      originalBill: original
        ? { ...original, billingMonth: monthKeyOf(receivableDueDate(original)) }
        : null,
      adjustmentBills: await this.bills().find({
        where: { adjustsBillId: id },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
      payments,
      isOverdue: isBillOverdue(bill),
    };
  }

  /** 提醒按出具的整单返回，每项链接到同一张账单的详情。 */
  async overdueReminders() {
    return this.overdueStatements()
      .select('s.id', 'id')
      .addSelect('room.roomNo', 'roomNo')
      .addSelect('tenant.name', 'tenantName')
      .addSelect('to_char(s."dueDate", \'YYYY-MM-DD\')', 'dueDate')
      .addSelect('SUM(bill."confirmedAmount" - bill."paidAmount")', 'amount')
      .groupBy('s.id')
      .addGroupBy('room.id')
      .addGroupBy('tenant.id')
      .getRawMany<{
        id: string;
        roomNo: string;
        tenantName: string | null;
        dueDate: string;
        amount: string;
      }>();
  }

  /**
   * 逾期汇总（F-13 / B-4）：逾期单数 + 逾期金额合计，
   * 支持按租客、按公寓维度分组（均返回，前端按需取用）。
   */
  async overdueSummary(): Promise<{
    totalCount: number;
    leaseCount: number;
    totalAmount: number;
    byTenant: Array<{
      tenantId: string;
      tenantName: string | null;
      count: number;
      amount: number;
    }>;
    byApartment: Array<{
      apartmentId: string;
      apartmentName: string | null;
      count: number;
      amount: number;
    }>;
  }> {
    const rows = await this.overdueStatements()
      .select('lease.tenantId', 'tenantId')
      .addSelect('tenant.name', 'tenantName')
      .addSelect('room.apartmentId', 'apartmentId')
      .addSelect('apartment.name', 'apartmentName')
      .addSelect('COUNT(DISTINCT s.id)', 'count')
      .addSelect('COUNT(DISTINCT bill."leaseId")', 'leaseCount')
      .addSelect('SUM(bill."confirmedAmount" - bill."paidAmount")', 'amount')
      .groupBy('lease.tenantId')
      .addGroupBy('tenant.name')
      .addGroupBy('room.apartmentId')
      .addGroupBy('apartment.name')
      .getRawMany<{
        tenantId: string;
        tenantName: string | null;
        apartmentId: string;
        apartmentName: string | null;
        count: string;
        leaseCount: string;
        amount: string;
      }>();
    const tenants = new Map<
      string,
      {
        tenantId: string;
        tenantName: string | null;
        count: number;
        amount: number;
      }
    >();
    const apartments = new Map<
      string,
      {
        apartmentId: string;
        apartmentName: string | null;
        count: number;
        amount: number;
      }
    >();
    for (const row of rows) {
      const tenant = tenants.get(row.tenantId) ?? {
        tenantId: row.tenantId,
        tenantName: row.tenantName,
        count: 0,
        amount: 0,
      };
      tenant.count += Number(row.count);
      tenant.amount = addMoney(tenant.amount, Number(row.amount));
      tenants.set(row.tenantId, tenant);
      const apartment = apartments.get(row.apartmentId) ?? {
        apartmentId: row.apartmentId,
        apartmentName: row.apartmentName,
        count: 0,
        amount: 0,
      };
      apartment.count += Number(row.count);
      apartment.amount = addMoney(apartment.amount, Number(row.amount));
      apartments.set(row.apartmentId, apartment);
    }
    return {
      leaseCount: rows.reduce((sum, row) => sum + Number(row.leaseCount), 0),
      totalCount: rows.reduce((sum, row) => sum + Number(row.count), 0),
      totalAmount: addMoney(...rows.map((row) => Number(row.amount))),
      byTenant: [...tenants.values()],
      byApartment: [...apartments.values()],
    };
  }

  /** 作废账单：保留原费用金额、状态置 VOID，联动删除未支付的押金记录；已有收退款流水的账单不允许作废 */
  async void(
    id: string,
    operatorId: string | null = null,
    reason = '经办人作废',
    manager?: EntityManager,
  ): Promise<Bill | null> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.void(id, operatorId, reason, transaction),
      );
    {
      const bill = await this.loadBillForUpdate(manager, id);
      this.assertBillNotInImport(bill);
      this.assertBillVoidable(bill);
      this.assertNoBillCashFlow(bill, '作废');
      if (
        await manager
          .getRepository(Bill)
          .existsBy({ adjustsBillId: id, status: Not(BillStatus.VOID) })
      )
        throw new BadRequestException('账单存在有效差额调整单，不能作废');

      await recordBillAudit(manager, bill, 'VOID', reason, operatorId, {
        status: BillStatus.VOID,
      });
      await manager.getRepository(Bill).update(id, {
        status: BillStatus.VOID,
        revision: (bill.revision ?? 0) + 1,
      });
      // 首期/周期账单作废：出账游标回滚到该出账日，允许后续 billUpTo 重出（已有现金流账单上方已拦截）
      if ([BillSource.INITIAL, BillSource.PERIODIC].includes(bill.source)) {
        await this.billingCursor.resetIfAfter(
          manager,
          bill.leaseId,
          bill.billingCycleStart,
        );
      }
      // 作废押金费用时清理未收押金台账。
      const deposits = await this.depositService.listByBillId(id, manager);
      for (const deposit of deposits) {
        if (deposit.status === DepositStatus.UNPAID) {
          await this.depositService.remove(deposit.id, manager);
        }
      }
    }

    return this.bills().findOne({ where: { id }, relations: {} });
  }

  /** 核销账单：确认收不回的尾账转 WRITTEN_OFF（保留应收事实与追缴历史，仅不再计入未收） */
  async writeOff(id: string, note: string, operatorId: string | null = null) {
    return this.dataSource.transaction(async (manager) => {
      const bill = await this.loadBillForUpdate(manager, id);
      this.assertBillNotInImport(bill);
      if (![BillStatus.UNPAID, BillStatus.PARTIAL].includes(bill.status))
        throw new BadRequestException('仅金额已确认的未结清账单可以核销');
      if (
        subMoney(
          bill.confirmedAmount ?? bill.totalAmount ?? 0,
          bill.paidAmount,
        ) <= 0
      )
        throw new BadRequestException('账单已无未收余额，无需核销');
      await recordBillAudit(manager, bill, 'WRITE_OFF', note, operatorId, {
        status: BillStatus.WRITTEN_OFF,
      });
      await manager.getRepository(Bill).update(id, {
        status: BillStatus.WRITTEN_OFF,
        revision: (bill.revision ?? 0) + 1,
      });
      return manager.getRepository(Bill).findOneBy({ id });
    });
  }

  /** 按时间查看原始账单与后续调整事实。 */
  async history(id: string) {
    await this.getById(id);
    return this.dataSource
      .getRepository(BillAudit)
      .find({ where: { billId: id }, order: { createdAt: 'DESC' } });
  }

  private bills() {
    return this.dataSource.getRepository(Bill);
  }

  /**
   * 逾期条件 SQL 片段与参数。paramPrefix 区分同一查询中的多处引用，
   * 避免与过滤条件/排序中的同名参数冲突。
   */
  private overdueCondition(paramPrefix: string) {
    return {
      sql: `bill.status IN (:...${paramPrefix}OpenStatuses) AND statement."dueDate" < :${paramPrefix}Today AND (bill."confirmedAmount" - bill."paidAmount") > 0`,
      params: {
        [`${paramPrefix}OpenStatuses`]: OPEN_BILL_STATUSES,
        [`${paramPrefix}Today`]: dayjs
          .utc(businessToday())
          .startOf('day')
          .toDate(),
      },
    };
  }

  private filterCollectibleFees(query: SelectQueryBuilder<Bill>) {
    return query
      .andWhere('bill.status IN (:...openStatuses)', {
        openStatuses: OPEN_BILL_STATUSES,
      })
      .andWhere(
        'bill."confirmedAmount" > bill."paidAmount" AND bill."confirmedAmount" > 0',
      );
  }

  private collectibleStatements() {
    return this.filterCollectibleFees(
      this.bills()
        .createQueryBuilder('bill')
        .innerJoin('bill.issuance', 'issuance')
        .innerJoin('issuance.statement', 's')
        .innerJoin('bill.lease', 'lease')
        .where(
          `lease."managementHandoverId" IS NULL AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))`,
        ),
    );
  }

  private overdueStatements() {
    return this.collectibleStatements()
      .leftJoin('lease.tenant', 'tenant')
      .leftJoin('lease.room', 'room')
      .leftJoin('room.apartment', 'apartment')
      .andWhere('s."dueDate" < :today', { today: businessToday() });
  }

  /** 列表/分组共用的关联加载（含房间所属公寓，供展示与筛选） */
  private baseBillQuery() {
    return this.bills()
      .createQueryBuilder('bill')
      .leftJoinAndSelect('bill.issuance', 'issuance')
      .leftJoinAndSelect('issuance.statement', 'statement')
      .leftJoinAndSelect('bill.lease', 'lease')
      .leftJoinAndSelect('lease.room', 'room')
      .leftJoinAndSelect('room.apartment', 'apartment')
      .leftJoinAndSelect('lease.tenant', 'tenant')
      .leftJoinAndSelect('bill.payments', 'payments')
      .where(
        `lease."managementHandoverId" IS NULL AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))`,
      )
      .andWhere('bill.status != :unverifiedStatus', {
        unverifiedStatus: BillStatus.UNVERIFIED,
      });
  }

  /** 列表分页与分段计数共用可见范围，不连接收款等一对多明细。 */
  private filteredBills(filters: BillFilters) {
    const qb = this.bills()
      .createQueryBuilder('bill')
      .innerJoin('bill.lease', 'lease')
      .leftJoin('bill.issuance', 'issuance')
      .leftJoin('issuance.statement', 'statement')
      .leftJoin('lease.room', 'room')
      .leftJoin('lease.tenant', 'tenant')
      .where(
        `lease."managementHandoverId" IS NULL AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))`,
      )
      .andWhere('bill.status != :unverifiedStatus', {
        unverifiedStatus: BillStatus.UNVERIFIED,
      });
    this.applyBillFilters(qb, filters);
    return qb;
  }

  /** 关键词（房间号/租客姓名）、公寓、租约筛选；调用方需已 join room 与 tenant */
  private applyBillFilters(qb: SelectQueryBuilder<Bill>, filters: BillFilters) {
    if (filters.leaseId) {
      qb.andWhere('bill."leaseId" = :leaseId', { leaseId: filters.leaseId });
    }
    if (filters.apartmentId) {
      qb.andWhere('room."apartmentId" = :apartmentId', {
        apartmentId: filters.apartmentId,
      });
    }
    const keyword = filters.keyword?.trim();
    if (keyword) {
      // 转义 LIKE 通配符（Postgres 默认反斜杠转义），防止用户输入被当作模式符
      const escaped = keyword.replace(/[\\%_]/g, (m) => `\\${m}`);
      qb.andWhere(
        '(room."roomNo" ILIKE :keyword OR tenant."name" ILIKE :keyword)',
        { keyword: `%${escaped}%` },
      );
    }
    if (filters.billingMonth) {
      const monthStart = dayjs.utc(`${filters.billingMonth}-01`);
      qb.andWhere(
        'COALESCE(statement."dueDate", bill."dueDate", bill."billingCycleStart") >= :periodStart AND COALESCE(statement."dueDate", bill."dueDate", bill."billingCycleStart") < :periodEnd',
        {
          periodStart: monthStart.toDate(),
          periodEnd: monthStart.add(1, 'month').toDate(),
        },
      );
    }
    if (filters.excludeSource) {
      qb.andWhere('bill.source != :excludeSource', {
        excludeSource: filters.excludeSource,
      });
    }
  }

  /** 状态维度筛选：UNPAID + unsettled 表示未结清待收（含部分收款，不含待抄表）。 */
  private applyStatusFilters(
    qb: SelectQueryBuilder<Bill>,
    query: Pick<ListBillsQueryDto, 'status' | 'unsettled' | 'overdue'>,
  ) {
    if (query.status === BillStatus.UNPAID && query.unsettled) {
      qb.andWhere('bill.status IN (:...receivableStatuses)', {
        receivableStatuses: [BillStatus.UNPAID, BillStatus.PARTIAL],
      });
    } else {
      if (query.status) {
        qb.andWhere('bill.status = :status', { status: query.status });
      }
      if (query.unsettled) {
        qb.andWhere('bill.status IN (:...unsettledStatuses)', {
          unsettledStatuses: OPEN_BILL_STATUSES,
        });
      }
    }
    if (query.overdue === true) {
      const cond = this.overdueCondition('filter');
      qb.andWhere(cond.sql, cond.params);
    } else if (query.overdue === false) {
      const cond = this.overdueCondition('filter');
      // IS NOT TRUE：dueDate 为 NULL 时条件为 NULL，也归入「非逾期」
      qb.andWhere(`(${cond.sql}) IS NOT TRUE`, cond.params);
    }
  }

  /**
   * 加锁加载账单（含租约）。FOR UPDATE 不能与关系 JOIN 同用：先锁行，再加载关系，
   * 与收款/冲正共用同一把行锁，避免校验通过后并发写入流水。
   */
  private async loadBillForUpdate(
    manager: EntityManager,
    id: string,
  ): Promise<Bill> {
    const locked = await manager.getRepository(Bill).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!locked) throw new NotFoundException('账单不存在');
    const bill = await manager.getRepository(Bill).findOne({
      where: { id },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (isHandedOver(bill.lease))
      throw new BadRequestException('租约已交割，账单只供查阅');
    return bill;
  }

  /** 导入模块中的账单由接续流程管理，不允许在此作废/删除 */
  private assertBillNotInImport(bill: Bill): void {
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new BadRequestException('该账单尚未完成数据迁移，请先完成迁入确认');
  }

  /** 作废状态前置：仅未结清账单，以及零金额的已结清账单（如无应收自动结清）可作废 */
  private assertBillVoidable(bill: Bill): void {
    const isZeroAmountPaid =
      bill.status === BillStatus.PAID &&
      bill.totalAmount === 0 &&
      bill.paidAmount === 0;
    if (
      !isZeroAmountPaid &&
      !(bill.adjustmentType && bill.status === BillStatus.REFUND_PENDING) &&
      bill.status !== BillStatus.UNPAID &&
      bill.status !== BillStatus.PENDING
    ) {
      throw new BadRequestException('当前账单状态不允许此操作');
    }
  }

  /** 作废前要求净已收为零；完整冲正后的原流水与红冲流水继续保留审计。 */
  private assertNoBillCashFlow(bill: Bill, action: '作废' | '删除'): void {
    if (bill.paidAmount !== 0) {
      throw new BadRequestException(
        `该账单存在已收 ¥${bill.paidAmount.toFixed(2)}（含期初已收），不能${action}；请先调整已收`,
      );
    }
  }
}
