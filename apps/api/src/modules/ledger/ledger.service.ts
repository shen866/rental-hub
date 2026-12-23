import { Injectable, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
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
import { hasPermission, PERMISSIONS } from '../identity/permissions.constants';
import { businessContext } from '../../shared/database/business-context';
import { resolvePagination } from '../../common/utils/paginate';
import type { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { businessToday, businessDateStart } from '../../common/utils/date.util';
import { addMoney } from '../../common/utils/money.util';
import { Booking } from '../bookings/entities/booking.entity';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Room } from '../apartments/entities/room.entity';
import { operatingReceiptEntriesSql } from '../bills';
import { DepositTransactionType } from '../deposit-accounts/entities/deposit-transaction.entity';
import { Lease, LegacyLeaseStage } from '../leases/entities/lease.entity';
import { isImportedLeaseManaged } from '../leases';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../expenses/entities/expense.entity';
import { ExpenseEngineService } from '../expenses';
import { LandlordDeposit } from '../deposit-accounts/entities/landlord-deposit.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { readFlows } from './flows';
import type { FlowQueryDto } from './dto/flow.dto';
import type { JournalEntryDto } from './dto/ledger-response.dto';
import type {
  OperatingCashDto,
  OperatingCashQueryDto,
} from './dto/ledger-response.dto';
import { calculateSnapshot } from './ledger-snapshot';
import { resolvePeriod, overlapsPeriod } from './ledger-period';
import {
  monthlyBills,
  vacancyRows,
  operatingCashSql,
  progressSql,
} from './ledger-queries';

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
    const { cashStart, cashEnd } = resolvePeriod(period);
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
    const { cashStart, cashEnd } = resolvePeriod(period);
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
    const { start, end, cashStart, cashEnd } = resolvePeriod(period);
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
    const { start, end, cashStart, cashEnd } = resolvePeriod(period);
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
    const { start, end, cashEnd } = resolvePeriod(period);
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
      overlapsPeriod(master.startDate, master.endDate, start, end),
    );

    const bills = roomIds.length
      ? await monthlyBills(roomIds, start, end, manager)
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
      ? await vacancyRows(ids, roomId, start, end, today, manager)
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
      calculateSnapshot(this.expenseEngine, {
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
}
