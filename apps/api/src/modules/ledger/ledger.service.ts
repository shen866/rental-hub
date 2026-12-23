import { readFlows } from './flows';
import type { FlowQueryDto } from './dto/flow.dto';
import { hasPermission, PERMISSIONS } from '../identity/permissions.constants';
import type { JournalEntryDto } from './dto/ledger-response.dto';
import { businessContext } from '../../shared/database/business-context';
import { resolvePagination } from '../../common/utils/paginate';
import type { PaginatedResult } from '../../common/dto/paginated-result.dto';
import type {
  OperatingCashDto,
  OperatingCashQueryDto,
} from './dto/ledger-response.dto';
import { cycleMonthsOn, cycleRentOn } from '../../common/utils/billing-cycle';
import { nextLeaseBillingDate } from '../leases/entities/rental-month';
import { leaseFeesOn } from '../leases/entities/dated-lease-fees';
import { datedTermOn } from '../../common/utils/dated-rates';
import { Injectable, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  And,
  Any,
  Between,
  DataSource,
  In,
  IsNull,
  LessThan,
  MoreThanOrEqual,
  Not,
  Or,
} from 'typeorm';
import {
  businessToday,
  businessDateStart,
  dateKeyOf,
  monthKeyOf,
} from '../../common/utils/date.util';
import { summarizeDepositTransactions } from '../../common/utils/deposit.util';
import { addMoney, roundMoney, subMoney } from '../../common/utils/money.util';
import { Booking } from '../bookings/entities/booking.entity';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { BillCategory } from '../bills/entities/receivable.types';
import {
  Bill,
  BillSource,
  BillStatus,
  receivableDueDate,
  requireBillAmount,
} from '../bills/entities/bill.entity';
import {
  operatingReceiptEntriesSql,
  paymentDateOf,
  recoverableAmount,
  rentMonthStart,
} from '../bills';
import { billingCycleIndex, firstBillingMonthIndex } from '../leases';
import { DepositTransactionType } from '../deposit-accounts/entities/deposit-transaction.entity';
import {
  Lease,
  LeaseStatus,
  LegacyLeaseStage,
  leaseRentOn,
  rentChangesForVersion,
} from '../leases/entities/lease.entity';
import { isImportedLeaseManaged } from '../leases';
import { ExpenseCategory } from '../expenses/entities/expense-item.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../expenses/entities/expense.entity';
import { ExpenseEngineService } from '../expenses';
import { LandlordDepositTransactionType } from '../deposit-accounts/entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../deposit-accounts/entities/landlord-deposit.entity';
import {
  MasterLease,
  activeMasterRentChanges,
  correctedMasterRentPeriods,
} from '../master-leases/entities/master-lease.entity';

dayjs.extend(utc);

// 汇总和脱敏明细共用现金口径。仅使用经营金额，不读取姓名、联系方式、备注或凭证。
const operatingCashSql = `
 SELECT r."apartmentId",cash."occurredAt",true AS incoming,cash.amount,cash."transactionId",cash."paymentId" AS "sourceId",
 CASE WHEN cash."paymentId" IS NULL THEN 'booking' ELSE 'payment' END AS kind
 FROM (${operatingReceiptEntriesSql}) cash JOIN rooms r ON r.id=cash."roomId"
 UNION ALL
 SELECT COALESCE(e."apartmentId",m."apartmentId"),d."paidAt",false,d.amount,d.id,e.id,'expense'
 FROM disbursements d JOIN expenses e ON e.id=d."expenseId" LEFT JOIN master_leases m ON m.id=e."masterLeaseId"
 WHERE e.source <> 'DEPOSIT'
 UNION ALL
 SELECT "apartmentId","terminatedAt",true,"exitIncome",id,id,'master' FROM master_leases
 UNION ALL
 SELECT "apartmentId","terminatedAt",false,"exitExpense",id,id,'master' FROM master_leases`;

// 月结与工作台共用到期日、抵扣及减免口径。
const progressSql = `WITH tenant_leases AS (
        SELECT l.id,r."apartmentId" FROM leases l JOIN rooms r ON r.id=l."roomId" WHERE r."apartmentId"=ANY($1::uuid[]) AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=l.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))
      ), period_bills AS (
        SELECT l."apartmentId",b.id, COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") AS day, b.status, b."confirmedAmount", b."paidAmount", b."settlementOffsetAmount"
        FROM bills b JOIN tenant_leases l ON l.id=b."leaseId"
        LEFT JOIN bill_statement_items i ON i."billId"=b.id
        LEFT JOIN bill_statements s ON s.id=i."statementId"
        WHERE b.category <> 'DEPOSIT' AND b."deletedAt" IS NULL AND b.status NOT IN ('VOID','UNVERIFIED') AND b."confirmedAmount" > 0
          AND COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") >= $4
          AND COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") < $5
      ), bill_amounts AS (
        SELECT b."apartmentId",b.id,b.day,b.status, b."confirmedAmount"-b."paidAmount" AS balance,
          b."confirmedAmount" - b."settlementOffsetAmount" - COALESCE((
            SELECT SUM(a."discountAmount") FROM payment_allocations a WHERE a."billId"=b.id
          ),0) AS due
        FROM period_bills b
      ), expense_amounts AS (
 SELECT COALESCE(e."apartmentId",m."apartmentId") AS "apartmentId",e.id,e."dueDate" AS day,e."totalAmount"-e."settlementOffsetAmount" AS due, e."paidAmount"
 FROM expenses e LEFT JOIN master_leases m ON m.id=e."masterLeaseId"
        WHERE COALESCE(e."apartmentId",m."apartmentId")=ANY($1) AND e.source <> 'DEPOSIT'
          AND e."deletedAt" IS NULL AND e.status <> 'VOID' AND e."totalAmount">0 AND e."dueDate">=$4 AND e."dueDate"<$5
        )`;

type VacancyDay = {
  apartmentId: string;
  day: string;
  status: string | null;
  vacant: boolean;
  share: string | null;
};

/** 只归集属于本次查询公寓范围的经营记录。 */
function groupByApartment<T>(
  rows: T[],
  owner: (row: NoInfer<T>) => string | undefined,
) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = owner(row);
    if (!id) continue;
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  return groups;
}

@Injectable()
export class LedgerService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly expenseEngine: ExpenseEngineService,
  ) {}

  flows(query: FlowQueryDto, permissions: string[]) {
    return readFlows(this.dataSource, query, permissions);
  }
  /** 毛利按经营费用归期，收付进度按到期单据归期，现金流水按上海发生月归期。 */
  async apartmentPeriod(apartmentId: string, period: string) {
    const apartment = await this.dataSource.getRepository(Apartment).findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    const [row] = await this.apartmentRows([apartment], period);
    return row;
  }

  /** 单元级经营下钻；上游费用按房间分摊比例计算。 */
  async roomPeriod(roomId: string, period: string) {
    const room = await this.dataSource.getRepository(Room).findOne({
      where: { id: roomId },
    });
    if (!room) throw new NotFoundException('房间不存在');
    const [snapshot] = await this.snapshots([room.apartmentId], period, roomId);
    const { cashStart, cashEnd } = this.resolvePeriod(period);
    const [cash] = await this.dataSource.query<{ received: string }[]>(
      `SELECT COALESCE(SUM(amount),0) AS received FROM (${operatingReceiptEntriesSql}) receipts WHERE "roomId"=$1 AND "occurredAt">=$2 AND "occurredAt"<$3`,
      [roomId, cashStart, cashEnd],
    );
    return { ...snapshot, received: Number(cash.received) };
  }

  /** 仅支持已绑定的公寓身份。同一快照内分页并计数，相同时间、方向及金额的流水展示内容相同。 */
  async cash(query: OperatingCashQueryDto) {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    return this.cashEntries(query.period, take, skip);
  }

  /** 整月导出和分页使用相同的金额口径。仅输出受限格式的日期、方向和金额。 */
  async exportCash(period: string) {
    const { items } = await this.cashEntries(period, null, 0);
    const rows = items.map((row) =>
      [
        row.day,
        row.incoming ? '经营实收' : '经营实付',
        row.amount.toFixed(2),
      ].join(','),
    );
    return '\uFEFF' + ['业务日期,收支方向,金额（元）', ...rows].join('\r\n');
  }

  /** LIMIT NULL 取本月全部流水，避免导出时跨页读到不同快照。 */
  private async cashEntries(period: string, take: number | null, skip: number) {
    const scope = businessContext.getStore();
    if (!scope) throw new NotFoundException();
    const { cashStart, cashEnd } = this.resolvePeriod(period);
    const [result] = await this.dataSource.query<
      PaginatedResult<OperatingCashDto>[]
    >(
      `
      WITH entries AS (
        SELECT "occurredAt",incoming,amount FROM (${operatingCashSql}) cash
        WHERE "apartmentId"=$1 AND "occurredAt">=$2 AND "occurredAt"<$3 AND amount<>0
      )
      SELECT count(*)::int AS total, COALESCE((SELECT json_agg(page) FROM (
        SELECT to_char("occurredAt" AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AS day,incoming,amount
        FROM entries ORDER BY "occurredAt" DESC,incoming,amount LIMIT $4 OFFSET $5
      ) page),'[]') AS items FROM entries`,
      [scope.apartmentId, cashStart, cashEnd, take, skip],
    );
    return result;
  }

  /** 批量核算各公寓，再按相同的金额精度汇总。 */
  async overview(period: string) {
    const apartments = await this.dataSource.getRepository(Apartment).find();
    const rows = await this.apartmentRows(apartments, period);
    return {
      period,
      apartmentCount: rows.length,
      billProgress: {
        receivable: addMoney(...rows.map((row) => row.billProgress.receivable)),
        received: addMoney(...rows.map((row) => row.billProgress.received)),
        payable: addMoney(...rows.map((row) => row.billProgress.payable)),
        paid: addMoney(...rows.map((row) => row.billProgress.paid)),
      },
      received: addMoney(...rows.map((row) => row.received)),
      paid: addMoney(...rows.map((row) => row.paid)),
      remaining: addMoney(...rows.map((row) => row.remaining)),
      receivable: addMoney(...rows.map((row) => row.receivable)),
      expectedReceivable: addMoney(
        ...rows.map((row) => row.expectedReceivable),
      ),
      expectedPayable: addMoney(...rows.map((row) => row.expectedPayable)),
      writeOffLoss: addMoney(...rows.map((row) => row.writeOffLoss)),
      payable: addMoney(...rows.map((row) => row.payable)),
      grossProfit: addMoney(...rows.map((row) => row.grossProfit)),
      utilityDiff: addMoney(...rows.map((row) => row.utilityDiff)),
      feeIncome: addMoney(...rows.map((row) => row.feeIncome)),
      vacancyCost: rows.every((row) => row.vacancyCost !== null)
        ? addMoney(...rows.map((row) => row.vacancyCost ?? 0))
        : null,
      vacancyDays: rows.every((row) => row.vacancyDays !== null)
        ? rows.reduce((sum, row) => sum + (row.vacancyDays ?? 0), 0)
        : null,
      depositNetPosition: addMoney(
        ...rows.map((row) => row.depositNetPosition),
      ),
      totalRoomCount: rows.reduce((sum, row) => sum + row.totalRoomCount, 0),
      occupiedRoomCount: rows.reduce(
        (sum, row) => sum + row.occupiedRoomCount,
        0,
      ),
      rows,
    };
  }

  /** 逐栋在同一数据库快照中生成进度和明细。来源链接受各业务权限限制。 */
  async journal(period: string, permissions: string[]) {
    const scope = businessContext.getStore();
    if (!scope) throw new NotFoundException();
    const { start, end, cashStart, cashEnd } = this.resolvePeriod(period);
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const apt = await manager.findOneByOrFail(Apartment, {
        id: scope.apartmentId,
      });
      const [totals] = await this.apartmentRows([apt], period, manager);
      const entries = await manager.query<JournalEntryDto[]>(
        `
 ${progressSql}, movements AS (
 SELECT '租客押金' AS category,t."createdAt"::timestamptz AS at,t.id,
 CASE WHEN t.type='CHARGE' THEN t.amount ELSE -t.amount END AS amount,l.id AS source,'lease' AS kind
 FROM deposit_transactions t JOIN deposits d ON d.id=t."depositId" AND d."deletedAt" IS NULL
 JOIN leases l ON l.id=d."leaseId" AND l."deletedAt" IS NULL JOIN rooms r ON r.id=l."roomId" AND r."deletedAt" IS NULL
 WHERE r."apartmentId"=ANY($1) AND t."createdAt"<$3::timestamptz::timestamp
 UNION ALL
 SELECT '房东押金',t."paidAt",t.id,CASE WHEN t.type='PAY' THEN t.amount ELSE -t.amount END,m.id,'master'
 FROM landlord_deposit_transactions t JOIN landlord_deposits d ON d.id=t."landlordDepositId"
 JOIN master_leases m ON m.id=d."masterLeaseId" WHERE m."apartmentId"=ANY($1) AND t."paidAt"<$3
 ), lines AS (
 SELECT day::date::text AS day,'到期应收' AS category,due AS amount,id AS "sourceId",'bill' AS "sourceType",id AS "transactionId" FROM bill_amounts
 UNION ALL SELECT day::date::text,'到期应付',due,id,'expense',id FROM expense_amounts
 UNION ALL SELECT to_char("occurredAt" AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'),CASE WHEN incoming THEN '经营实收' ELSE '经营实付' END,
 amount,COALESCE("sourceId","transactionId"),kind,"transactionId" FROM (${operatingCashSql}) c
 WHERE "apartmentId"=ANY($1) AND "occurredAt">=$2 AND "occurredAt"<$3 AND amount<>0
 UNION ALL SELECT to_char(at AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'),category,amount,source,kind,id FROM movements WHERE at>=$2
 UNION ALL SELECT '期初',category,sum(amount),NULL,NULL,NULL FROM movements WHERE at<$2 GROUP BY category
 )
 SELECT day,category,amount::float8,"sourceId","sourceType","transactionId" FROM lines ORDER BY day,category,"transactionId"`,
        [[apt.id], cashStart, cashEnd, start, end],
      );
      const grants: Record<string, string> = {
        bill: PERMISSIONS.BILL_VIEW,
        payment: PERMISSIONS.BILL_VIEW,
        expense: PERMISSIONS.EXPENSE_VIEW,
        master: PERMISSIONS.MASTER_LEASE_VIEW,
        lease: PERMISSIONS.LEASE_VIEW,
        booking: PERMISSIONS.LEASE_VIEW,
      };
      return {
        totals,
        entries: entries.map((row) =>
          row.sourceType && hasPermission(permissions, grants[row.sourceType])
            ? row
            : { day: row.day, category: row.category, amount: row.amount },
        ),
      };
    });
  }

  /** 按公寓一次归集所有收付与退出流水，避免每栋楼重新扫描整月账目。 */
  private async apartmentRows(
    apartments: Apartment[],
    period: string,
    manager: Pick<DataSource, 'query' | 'getRepository'> = this.dataSource,
  ) {
    if (!apartments.length) return [];
    const ids = apartments.map((a) => a.id);
    const snapshots = await this.snapshots(ids, period, undefined, manager);
    const { start, end, cashStart, cashEnd } = this.resolvePeriod(period);
    const balances = await manager.query<
      Array<{
        apartmentId: string;
        received: string;
        paid: string;
        remaining: string;
        billReceivable: string;
        billReceived: string;
        billPayable: string;
        billPaid: string;
      }>
    >(
      `${progressSql}, progress AS (
        SELECT "apartmentId",
          SUM(GREATEST(balance,0)) FILTER (WHERE status IN ('UNPAID','PARTIAL','PENDING')) AS remaining,
          SUM(due) AS "billReceivable", SUM(due-GREATEST(balance,0)) AS "billReceived"
        FROM bill_amounts GROUP BY 1
      ), payables AS (
        SELECT "apartmentId",SUM(due) AS "billPayable",SUM(LEAST("paidAmount",due)) AS "billPaid"
 FROM expense_amounts GROUP BY 1
      ), cash_totals AS (
        SELECT "apartmentId",SUM(amount) FILTER (WHERE incoming) AS received,
          SUM(amount) FILTER (WHERE NOT incoming) AS paid
        FROM (${operatingCashSql}) entries
        WHERE "apartmentId"=ANY($1) AND "occurredAt">=$2 AND "occurredAt"<$3 GROUP BY 1
      )
      SELECT "apartmentId", COALESCE(received,0) AS received, COALESCE(paid,0) AS paid,
        COALESCE(remaining,0) AS remaining, COALESCE("billReceivable",0) AS "billReceivable",
        COALESCE("billReceived",0) AS "billReceived",COALESCE("billPayable",0) AS "billPayable",COALESCE("billPaid",0) AS "billPaid"
      FROM unnest($1::uuid[]) AS a("apartmentId")
      LEFT JOIN progress USING ("apartmentId") LEFT JOIN payables USING ("apartmentId")
      LEFT JOIN cash_totals USING ("apartmentId")`,
      [ids, cashStart, cashEnd, start, end],
    );
    const byId = new Map(balances.map((row) => [row.apartmentId, row]));
    return apartments.map((apartment, index) => {
      const totals = byId.get(apartment.id)!;
      return {
        ...snapshots[index],
        apartmentName: apartment.name,
        billProgress: {
          receivable: Number(totals.billReceivable),
          received: Number(totals.billReceived),
          payable: Number(totals.billPayable),
          paid: Number(totals.billPaid),
        },
        received: Number(totals.received),
        paid: Number(totals.paid),
        remaining: Number(totals.remaining),
      };
    });
  }

  /** 总览、单公寓和房间共用同一批量读取流程，按房间和拿房合同分配到各自公寓。 */
  private async snapshots(
    ids: string[],
    period: string,
    roomId?: string,
    manager: Pick<DataSource, 'query' | 'getRepository'> = this.dataSource,
  ) {
    const apartmentId = Any(ids);
    const { start, end, cashEnd } = this.resolvePeriod(period);
    const today = businessDateStart();
    const allRooms = await manager.getRepository(Room).find({
      select: {
        id: true,
        apartmentId: true,
        importBatchId: true,
        managedAt: true,
        status: true,
        createdAt: true,
        shareRatio: !!roomId,
      },
      where: { apartmentId, ...(roomId ? { id: roomId } : {}) },
    });
    const managedRooms = allRooms.filter(
      (room) => !room.importBatchId || room.managedAt,
    );
    const roomIds = managedRooms.map((room) => room.id);
    const leases = (
      await manager.getRepository(Lease).find({
        where: {
          room: { apartmentId, ...(roomId ? { id: roomId } : {}) },
          startDate: LessThan(end),
          endDate: Or(IsNull(), MoreThanOrEqual(start)),
        },
        relations: { fees: true },
      })
    ).filter(
      (lease) =>
        (!lease.legacyStage ||
          ![
            LegacyLeaseStage.DRAFT,
            LegacyLeaseStage.PENDING_PAYMENT,
            LegacyLeaseStage.VOID,
          ].includes(lease.legacyStage)) &&
        isImportedLeaseManaged(lease.importHandover),
    );
    const allMasters = await manager.getRepository(MasterLease).find({
      where: { apartmentId },
      order: { createdAt: 'DESC' },
    });
    const masterLeases = allMasters.filter((master) =>
      this.overlapsPeriod(master.startDate, master.endDate, start, end),
    );

    const bills = roomIds.length
      ? await this.monthlyBills(roomIds, start, end, manager)
      : [];
    // 定金在到期日终成为收入，实收仍归原收款月份。签约转款已归租约账单。
    const retainedDeposits = roomIds.length
      ? await manager.getRepository(Booking).find({
          select: { roomId: true, depositAmount: true },
          where: {
            roomId: In(roomIds),
            depositAmount: Not(IsNull()),
            refundedAt: IsNull(),
            paymentId: IsNull(),
            checkInDate: And(
              Between(
                dayjs.utc(start).subtract(1, 'day').format('YYYY-MM-DD'),
                dayjs.utc(end).subtract(2, 'day').format('YYYY-MM-DD'),
              ),
              LessThan(businessToday()),
            ),
          },
        })
      : [];
    const expenses = await manager.getRepository(Expense).find({
      where: [
        {
          status: Not(ExpenseStatus.VOID),
          source: In([ExpenseSource.CONTRACT, ExpenseSource.MANUAL]),
          masterLease: { apartmentId },
        },
        {
          status: Not(ExpenseStatus.VOID),
          source: ExpenseSource.MANUAL,
          apartmentId,
        },
      ],
      relations: { items: true },
    });
    const landlordDeposits = await manager.getRepository(LandlordDeposit).find({
      where: { masterLease: { apartmentId } },
      relations: { transactions: true },
    });
    const vacancies = masterLeases.length
      ? await this.vacancyRows(ids, roomId, start, end, today, manager)
      : [];
    // 无时区的流水时间按数据库时区解释，按公寓和流水类型合计后再核算净额。
    const transactions = await manager.query<
      Array<{
        apartmentId: string;
        type: DepositTransactionType;
        amount: number;
      }>
    >(
      `SELECT r."apartmentId",t.type,SUM(t.amount)::float8 AS amount FROM deposit_transactions t
       JOIN deposits d ON d.id=t."depositId" AND d."deletedAt" IS NULL
       JOIN leases l ON l.id=d."leaseId" AND l."deletedAt" IS NULL
       JOIN rooms r ON r.id=l."roomId" AND r."deletedAt" IS NULL
       WHERE r."apartmentId"=ANY($1::uuid[]) AND ($2::uuid IS NULL OR r.id=$2)
         AND t."createdAt"<CAST($3 AS timestamptz)::timestamp GROUP BY 1,2`,
      [ids, roomId ?? null, cashEnd],
    );
    const roomOwner = new Map(
      allRooms.map((room) => [room.id, room.apartmentId]),
    );
    const masterOwner = new Map(
      allMasters.map((master) => [master.id, master.apartmentId]),
    );
    const byRoom = (row: { roomId: string }) => roomOwner.get(row.roomId);
    const byMaster = (row: { masterLeaseId: string }) =>
      masterOwner.get(row.masterLeaseId);
    const groups = {
      rooms: groupByApartment(managedRooms, (r) => r.apartmentId),
      leases: groupByApartment(leases, byRoom),
      masters: groupByApartment(masterLeases, (m) => m.apartmentId),
      bills: groupByApartment(bills, (b) => byRoom(b.lease)),
      deposits: groupByApartment(retainedDeposits, (b) =>
        roomOwner.get(b.roomId!),
      ),
      expenses: groupByApartment(
        expenses,
        (e) => e.apartmentId ?? masterOwner.get(e.masterLeaseId!),
      ),
      landlord: groupByApartment(landlordDeposits, byMaster),
      tenant: groupByApartment(transactions, (t) => t.apartmentId),
      vacancies: groupByApartment(vacancies, (v) => v.apartmentId),
    };
    return ids.map((id) =>
      this.snapshot({
        apartmentId: id,
        period,
        roomId,
        start,
        end,
        cashEnd,
        today,
        managedRooms: groups.rooms.get(id) ?? [],
        leases: groups.leases.get(id) ?? [],
        masterLeases: groups.masters.get(id) ?? [],
        bills: groups.bills.get(id) ?? [],
        retainedDeposits: groups.deposits.get(id) ?? [],
        expenses: groups.expenses.get(id) ?? [],
        landlordDeposits: groups.landlord.get(id) ?? [],
        tenantTransactions: groups.tenant.get(id) ?? [],
        vacancies: groups.vacancies.get(id) ?? [],
      }),
    );
  }

  /** 仅使用单个公寓的已加载数据重建当月经营指标。 */
  private snapshot(input: {
    apartmentId: string;
    period: string;
    roomId?: string;
    start: Date;
    end: Date;
    cashEnd: Date;
    today: Date;
    managedRooms: Room[];
    leases: Lease[];
    masterLeases: MasterLease[];
    bills: Bill[];
    retainedDeposits: Booking[];
    expenses: Expense[];
    landlordDeposits: LandlordDeposit[];
    tenantTransactions: { type: DepositTransactionType; amount: number }[];
    vacancies: VacancyDay[];
  }) {
    const {
      apartmentId,
      period,
      roomId,
      start,
      end,
      cashEnd,
      today,
      managedRooms,
      leases,
      masterLeases,
      bills,
      retainedDeposits,
      expenses,
      landlordDeposits,
      tenantTransactions,
      vacancies,
    } = input;
    const currentPeriod = monthKeyOf(start) === monthKeyOf(today);
    const rooms = managedRooms.filter(
      (room) =>
        room.status !== RoomStatus.EXITED &&
        (!room.createdAt || room.createdAt < end),
    );
    const costRatio = roomId ? (managedRooms[0]?.shareRatio ?? 0) : 1;
    const occupiedRoomCount = rooms.filter(
      ({ status }) =>
        status === RoomStatus.OCCUPIED ||
        status === RoomStatus.PENDING_MOVE_OUT,
    ).length;
    const totalRoomCount = rooms.length;

    const periodBills = bills.filter(
      (bill) =>
        bill.totalAmount !== null &&
        bill.category !== BillCategory.DEPOSIT &&
        this.inPeriod(receivableDueDate(bill), start, end),
    );
    const actualReceivable = addMoney(
      ...retainedDeposits.map((booking) => booking.depositAmount ?? 0),
      ...periodBills.map(requireBillAmount),
    );
    const expected = this.expectedLeaseAmounts(leases, bills, start, end);
    const expectedReceivable = addMoney(expected.rent, expected.feeIncome);
    const receivable = addMoney(actualReceivable, expectedReceivable);
    const feeIncome = addMoney(
      ...periodBills
        .filter((bill) => bill.category === BillCategory.FEE)
        .map(requireBillAmount),
      expected.feeIncome,
    );
    const writeOffLoss = addMoney(...periodBills.map(recoverableAmount));

    const periodExpenseItems = expenses.flatMap((expense) =>
      expense.items.filter((item) =>
        this.inPeriod(item.periodStart, start, end),
      ),
    );
    const actualPayable = addMoney(
      ...periodExpenseItems.map((item) => item.amount),
    );
    const expectedPayable = this.expectedMasterRent(
      masterLeases,
      expenses,
      start,
      end,
    );
    const payable = roundMoney((actualPayable + expectedPayable) * costRatio);
    const utilityDiff = roundMoney(
      subMoney(
        addMoney(
          ...periodBills
            .filter((bill) => bill.category === BillCategory.UTILITY)
            .map(requireBillAmount),
        ),
        periodExpenseItems
          .filter((item) => item.category === ExpenseCategory.UTILITY)
          .reduce((sum, item) => addMoney(sum, item.amount), 0) * costRatio,
      ),
    );

    const vacancy =
      start > today
        ? { days: null, cost: null }
        : this.vacancyCost(vacancies, masterLeases);
    const tenantSnapshot = summarizeDepositTransactions(tenantTransactions, {
      paid: DepositTransactionType.CHARGE,
      deducted: DepositTransactionType.DEDUCT,
      refunded: DepositTransactionType.REFUND,
    });
    const tenantDepositNet = subMoney(
      tenantSnapshot.paidAmount,
      addMoney(tenantSnapshot.deductedAmount, tenantSnapshot.refundedAmount),
    );
    const landlordSnapshot = summarizeDepositTransactions(
      landlordDeposits.flatMap((deposit) =>
        deposit.transactions.filter(
          (transaction) => transaction.paidAt < cashEnd,
        ),
      ),
      {
        paid: LandlordDepositTransactionType.PAY,
        deducted: LandlordDepositTransactionType.DEDUCT,
        refunded: LandlordDepositTransactionType.RECOVER,
      },
    );
    const landlordDepositNet = roundMoney(
      subMoney(
        landlordSnapshot.paidAmount,
        addMoney(
          landlordSnapshot.deductedAmount,
          landlordSnapshot.refundedAmount,
        ),
      ) * costRatio,
    );
    // 存量指标取同一业务日，月内已结束的合同仍参与上面的账期收支。
    const rentDate = currentPeriod
      ? dateKeyOf(today)
      : dayjs.utc(end).subtract(1, 'day').format('YYYY-MM-DD');
    const effectiveLeases = leases.filter((lease) =>
      effectiveOn(lease, rentDate),
    );
    const masterLease = masterLeases.find((master) =>
      effectiveOn(master, rentDate),
    );
    const totalRent = addMoney(
      ...effectiveLeases.map(
        (lease) =>
          leaseRentOn(lease, rentDate) /
          cycleMonthsOn(
            rentDate,
            lease.rentCycle,
            rentChangesForVersion(lease),
          ),
      ),
    );
    const masterMonthlyRent = masterLease
      ? cycleRentOn(
          rentDate,
          masterLease.rentAmount,
          masterLease.rentCycle,
          activeMasterRentChanges(masterLease),
        ) /
        cycleMonthsOn(
          rentDate,
          masterLease.rentCycle,
          activeMasterRentChanges(masterLease),
        )
      : 0;

    return {
      apartmentId,
      ...(roomId
        ? {
            roomId,
            remaining: addMoney(
              ...periodBills
                .filter((b) =>
                  ['UNPAID', 'PARTIAL', 'PENDING'].includes(b.status),
                )
                .map((b) =>
                  Math.max(0, subMoney(b.confirmedAmount ?? 0, b.paidAmount)),
                ),
            ),
          }
        : {}),
      period,
      receivable,
      expectedReceivable,
      expectedPayable: roundMoney(expectedPayable * costRatio),
      writeOffLoss,
      payable,
      grossProfit: subMoney(subMoney(receivable, writeOffLoss), payable),
      utilityDiff,
      feeIncome,
      vacancyCost: vacancy.cost,
      vacancyDays: vacancy.days,
      occupancy:
        currentPeriod && totalRoomCount > 0
          ? roundMoney(occupiedRoomCount / totalRoomCount)
          : null,
      rentCoverage:
        masterMonthlyRent > 0
          ? roundMoney(totalRent / masterMonthlyRent)
          : null,
      tenantDepositNet,
      landlordDepositNet,
      depositNetPosition: subMoney(tenantDepositNet, landlordDepositNet),
      totalRoomCount,
      occupiedRoomCount,
      effectiveLeaseCount: effectiveLeases.length,
    };
  }

  /** 预计应收按费用周期去重，收入按整单交租日归期。跨月时任一命中都必须保留。 */
  private monthlyBills(
    roomIds: string[],
    start: Date,
    end: Date,
    manager: Pick<DataSource, 'query' | 'getRepository'>,
  ) {
    const scope = {
      source: In([
        BillSource.INITIAL,
        BillSource.PERIODIC,
        BillSource.EXTRA,
        BillSource.SETTLEMENT,
        BillSource.HISTORY,
      ]),
      status: Not(In([BillStatus.VOID, BillStatus.UNVERIFIED])),
      lease: { roomId: Any(roomIds) },
    };
    const month = Between(start, dayjs.utc(end).subtract(1, 'day').toDate());
    return manager.getRepository(Bill).find({
      select: {
        id: true,
        leaseId: true,
        source: true,
        status: true,
        name: true,
        category: true,
        periodStart: true,
        billingCycleStart: true,
        dueDate: true,
        totalAmount: true,
        confirmedAmount: true,
        paidAmount: true,
        lease: { id: true, roomId: true },
        issuance: { billId: true, statement: { id: true, dueDate: true } },
      },
      where: [
        { ...scope, periodStart: month },
        { ...scope, issuance: { statement: { dueDate: month } } },
        { ...scope, dueDate: month },
        { ...scope, dueDate: IsNull(), billingCycleStart: month },
      ],
      relations: { lease: true, issuance: { statement: true } },
    });
  }

  /** 计算租约在当前账期尚未出账的租金与附加费计划。 */
  private expectedLeaseAmounts(
    leases: Lease[],
    bills: Bill[],
    start: Date,
    end: Date,
  ) {
    const billsByLease = new Map<string, Bill[]>();
    for (const bill of bills) {
      const group = billsByLease.get(bill.leaseId);
      if (group) group.push(bill);
      else billsByLease.set(bill.leaseId, [bill]);
    }
    let rent = 0;
    let feeIncome = 0;
    for (const lease of leases) {
      if (![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED].includes(lease.status))
        continue;
      const leaseBills = billsByLease.get(lease.id) ?? [];
      const changes = rentChangesForVersion(lease);
      const dueDateOf = (date: Date) =>
        paymentDateOf(
          date,
          datedTermOn(date, 'paymentDay', lease.paymentDay, changes),
        );
      const index = Math.max(
        firstBillingMonthIndex(lease),
        billingCycleIndex(lease, start),
      );
      let cursor = rentMonthStart(
        lease.billingAnchorDate ?? lease.startDate,
        index,
      );
      while (
        dayjs
          .utc(dueDateOf(cursor.toDate()))
          .isBefore(startOfMonth(start), 'day')
      ) {
        cursor = nextLeaseBillingDate(lease, cursor.toDate());
      }
      while (dayjs.utc(dueDateOf(cursor.toDate())).isBefore(end, 'day')) {
        if (
          (!lease.endDate ||
            !cursor.isAfter(dayjs.utc(lease.endDate), 'day')) &&
          !cursor.isBefore(dayjs.utc(lease.startDate), 'day')
        ) {
          const hasRent = this.hasReceivableDraft(
            leaseBills,
            '房租',
            cursor.toDate(),
            BillCategory.RENT,
          );
          if (!hasRent)
            rent = addMoney(
              rent,
              leaseRentOn(lease, cursor.format('YYYY-MM-DD')),
            );
          for (const fee of leaseFeesOn(
            lease.fees ?? [],
            changes,
            cursor.toDate(),
          )) {
            if (
              !this.hasReceivableDraft(
                leaseBills,
                fee.name,
                cursor.toDate(),
                BillCategory.FEE,
              )
            )
              feeIncome = addMoney(feeIncome, fee.amount);
          }
        }
        cursor = nextLeaseBillingDate(lease, cursor.toDate());
      }
    }
    return { rent, feeIncome };
  }

  /** 计算上游尚未出账的租金计划，免租与递增沿用应付引擎。 */
  private expectedMasterRent(
    masters: MasterLease[],
    expenses: Expense[],
    start: Date,
    end: Date,
  ) {
    let expected = 0;
    for (const master of masters) {
      const revisedPeriods = new Map(
        correctedMasterRentPeriods(master).map((period) => [
          period.expenseId,
          period,
        ]),
      );
      const origin = this.expenseEngine.resolveBillingOrigin(master);
      let cursor = dayjs.utc(origin);
      while (cursor.isBefore(startOfMonth(start), 'day'))
        cursor = dayjs.utc(
          this.expenseEngine.nextBillingDate(master, cursor.toDate()),
        );
      while (
        cursor.isBefore(end, 'day') &&
        !cursor.isAfter(dayjs.utc(master.endDate), 'day')
      ) {
        const exists = expenses.some((expense) => {
          if (
            expense.masterLeaseId !== master.id ||
            expense.source !== ExpenseSource.CONTRACT ||
            expense.adjustsExpenseId
          )
            return false;
          const revised = revisedPeriods.get(expense.id);
          return revised
            ? revised.start === dateKeyOf(cursor.toDate())
            : expense.billKind === ExpenseBillKind.RENT &&
                monthKeyOf(expense.periodStart) === monthKeyOf(cursor.toDate());
        });
        if (!exists)
          expected = addMoney(
            expected,
            this.expenseEngine.calculateRentAmount(master, cursor.toDate()),
          );
        cursor = dayjs.utc(
          this.expenseEngine.nextBillingDate(master, cursor.toDate()),
        );
      }
    }
    return expected;
  }

  /** 按经营日取当日房态、有效拿房合同和分摊；未留存的历史区间返回未知。 */
  private async vacancyRows(
    ids: string[],
    roomId: string | undefined,
    start: Date,
    end: Date,
    today: Date,
    manager: Pick<DataSource, 'query' | 'getRepository'>,
  ) {
    if (start > today) return [];
    return manager.query<VacancyDay[]>(
      `SELECT r."apartmentId",day::date::text AS day, h.status,h."shareRatio" AS share,
        (h.status='VACANT' OR (h.status='PENDING_MOVE_IN' AND day::date<h."handoverOn") OR
          (h.status='PENDING_MOVE_OUT' AND day::date>=h."handoverOn")) IS TRUE AS vacant
       FROM rooms r CROSS JOIN generate_series($3::date,least($4::date-1,$5::date), interval '1 day') day
       LEFT JOIN LATERAL (SELECT * FROM room_operating_history h WHERE h."roomId"=r.id AND h.since<=day::date ORDER BY since DESC LIMIT 1) h ON true
       WHERE r."apartmentId"=ANY($1::uuid[]) AND ($2::uuid IS NULL OR r.id=$2)
       AND day::date >= (r."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date
       AND (r."deletedAt" IS NULL OR day::date<(r."deletedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date)`,
      [
        ids,
        roomId ?? null,
        start.toISOString().slice(0, 10),
        end.toISOString().slice(0, 10),
        today.toISOString().slice(0, 10),
      ],
    );
  }

  /** 只对有效拿房期间的空置日计算成本，缺失历史房态时返回未知。 */
  private vacancyCost(rows: VacancyDay[], contracts: MasterLease[]) {
    let days = 0;
    let cost: number | null = 0;
    for (const row of rows) {
      const date = dayjs.utc(row.day);
      const contract = contracts.find((c) => effectiveOn(c, row.day));
      if (!contract) continue;
      if (!row.status) return { days: null, cost: null };
      if (!row.vacant) continue;
      days++;
      if (row.share === null) cost = null;
      else if (
        cost !== null &&
        !date.isBefore(contract.rentStartDate ?? contract.startDate, 'day')
      )
        cost +=
          (this.expenseEngine.rentAmountOn(contract, row.day) *
            Number(row.share)) /
          cycleMonthsOn(
            row.day,
            contract.rentCycle,
            activeMasterRentChanges(contract),
          ) /
          date.daysInMonth();
    }
    return { days, cost: cost === null ? null : roundMoney(cost) };
  }

  private hasReceivableDraft(
    bills: Bill[],
    name: string,
    periodStart: Date,
    category: BillCategory,
  ) {
    return bills.some(
      (bill) =>
        bill.status !== BillStatus.VOID &&
        (bill.name === name ||
          (bill.source === BillSource.HISTORY &&
            category === BillCategory.RENT)) &&
        bill.category === category &&
        monthKeyOf(bill.periodStart) === monthKeyOf(periodStart),
    );
  }

  private overlapsPeriod(
    contractStart: Date,
    contractEnd: Date | null,
    start: Date,
    end: Date,
  ) {
    return (
      dayjs.utc(contractStart).isBefore(end, 'day') &&
      (!contractEnd || !dayjs.utc(contractEnd).isBefore(start, 'day'))
    );
  }

  /** 账单用日历日期，收付与押金流水按上海零点切月。 */
  private resolvePeriod(period: string) {
    const parsed = dayjs.utc(`${period}-01`, 'YYYY-MM-DD', true);
    if (!parsed.isValid() || parsed.format('YYYY-MM') !== period)
      throw new NotFoundException('账期格式应为 YYYY-MM');
    const next = parsed.add(1, 'month');
    return {
      start: parsed.toDate(),
      end: next.toDate(),
      cashStart: new Date(dateKeyOf(parsed.toDate()) + 'T00:00:00+08:00'),
      cashEnd: new Date(dateKeyOf(next.toDate()) + 'T00:00:00+08:00'),
    };
  }

  private inPeriod(date: Date, start: Date, end: Date) {
    const day = dayjs.utc(date);
    return (
      day.isBefore(end, 'day') && !day.isBefore(startOfMonth(start), 'day')
    );
  }
}

function startOfMonth(date: Date) {
  return dayjs.utc(date).startOf('month');
}

/** 合同起止日均含当日，实际退出或交接从上海业务日当天起生效。 */
function effectiveOn(contract: Lease | MasterLease, day: string) {
  return (
    dateKeyOf(contract.startDate) <= day &&
    (!contract.endDate || dateKeyOf(contract.endDate) >= day) &&
    (!contract.terminatedAt || day < businessToday(contract.terminatedAt))
  );
}
