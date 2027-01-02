import { cashRoomsSql } from '../../apartments';
import { cashLeasesSql } from '../../leases';
import { reportContractsSql } from '../../master-leases';
import type { DepositTransactionType } from '../entities/deposit-transaction.entity';
import { Deposit } from '../entities/deposit.entity';
import { Any, EntityManager, In } from 'typeorm';
import { LandlordDeposit } from '../entities/landlord-deposit.entity';

export function landlordDepositHistory(
  manager: Pick<EntityManager, 'getRepository'>,
  ids: string[],
) {
  return manager.getRepository(LandlordDeposit).find({
    where: { masterLease: { apartmentId: Any(ids) } },
    relations: { transactions: true },
  });
}

export function landlordDepositsForExport(
  manager: EntityManager,
  ids: string[],
) {
  return manager.findBy(LandlordDeposit, {
    masterLeaseId: In(ids),
  });
}

export function tenantDepositsForExport(
  manager: EntityManager,
  leaseIds: string[],
) {
  return manager.findBy(Deposit, { leaseId: In(leaseIds) });
}

export const depositMovementsSql = `
 SELECT '租客押金' AS category,t."createdAt"::timestamptz AS at,t.id,
 CASE WHEN t.type='CHARGE' THEN t.amount ELSE -t.amount END AS amount,l.id AS source,'lease' AS kind,r."roomNo" AS subject
 FROM deposit_transactions t JOIN deposits d ON d.id=t."depositId" AND d."deletedAt" IS NULL
 JOIN (${cashLeasesSql}) l ON l.id=d."leaseId" AND l."deletedAt" IS NULL JOIN (${cashRoomsSql}) r ON r.id=l."roomId" AND r."deletedAt" IS NULL
 WHERE r."apartmentId"=ANY($1) AND t."createdAt"<$3::timestamptz::timestamp
 UNION ALL
 SELECT '房东押金',t."paidAt",t.id,CASE WHEN t.type='PAY' THEN t.amount ELSE -t.amount END,m.id,'master','拿房合同'
 FROM landlord_deposit_transactions t JOIN landlord_deposits d ON d.id=t."landlordDepositId"
 JOIN (${reportContractsSql}) m ON m.id=d."masterLeaseId" WHERE m."apartmentId"=ANY($1) AND t."paidAt"<$3
`;

/** 截至月末的租客押金按公寓、流水类型归集，发生时间按数据库时区解释。 */
export function tenantDepositTotals(
  manager: Pick<EntityManager, 'query'>,
  ids: string[],
  roomId: string | undefined,
  cashEnd: Date,
) {
  return manager.query<
    Array<{
      apartmentId: string;
      type: DepositTransactionType;
      amount: number;
    }>
  >(
    `SELECT r."apartmentId",t.type,SUM(t.amount)::float8 AS amount FROM deposit_transactions t
       JOIN deposits d ON d.id=t."depositId" AND d."deletedAt" IS NULL
       JOIN (${cashLeasesSql}) l ON l.id=d."leaseId" AND l."deletedAt" IS NULL
       JOIN (${cashRoomsSql}) r ON r.id=l."roomId" AND r."deletedAt" IS NULL
       WHERE r."apartmentId"=ANY($1::uuid[]) AND ($2::uuid IS NULL OR r.id=$2)
         AND t."createdAt"<CAST($3 AS timestamptz)::timestamp GROUP BY 1,2`,
    [ids, roomId ?? null, cashEnd],
  );
}

export const depositEvidenceSql = `SELECT r."roomNo",t.type::text movement,t.amount FROM deposit_transactions t
 JOIN deposits d ON d.id=t."depositId" AND d."deletedAt" IS NULL
 JOIN (${cashLeasesSql}) l ON l.id=d."leaseId" AND l."deletedAt" IS NULL JOIN (${cashRoomsSql}) r ON r.id=l."roomId" AND r."deletedAt" IS NULL
 WHERE r."apartmentId"=$1 AND t.id=$2
 UNION ALL SELECT NULL,t.type::text,t.amount FROM landlord_deposit_transactions t JOIN landlord_deposits d ON d.id=t."landlordDepositId"
 JOIN (${reportContractsSql}) m ON m.id=d."masterLeaseId" WHERE m."apartmentId"=$1 AND t.id=$2`;
