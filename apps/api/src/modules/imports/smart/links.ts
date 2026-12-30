import { leaseLinkCandidates } from '../../leases';
import { apartmentLinkCandidates, roomLinkCandidates } from '../../apartments';
/** 在同一公寓范围中核对房间、租约与账单，生成必须由操作人确认的关联快照。 */
import type { EntityManager } from 'typeorm';
import type { MigrationBatchRows } from '../types/migration-batch.type';
import { workbookApartmentCode } from '../workbook/apartment-workbook';
import { fingerprint } from './reader';
import { businessToday } from '../../../common/utils/date.util';

/** 库中身份或状态改变时撤销关联确认。账单只关联本文件内唯一且通过正式期限校验的合同。 */
export async function inspectLinks(
  manager: EntityManager,
  rows: MigrationBatchRows,
) {
  const name = rows.apartments[0]?.apartmentName;
  const code = workbookApartmentCode(rows);
  const matches = await apartmentLinkCandidates(manager, name, code);
  const [apt] = matches;
  const issues: string[] = [];
  if (matches.length > 1 || (!name && matches.length !== 1))
    issues.push('请提供唯一的公寓编号或补齐公寓台账');
  if (apt && code && apt.code?.toLowerCase() !== code.toLowerCase())
    issues.push('公寓名称与编号不匹配');
  if (name && !apt && code)
    issues.push('新公寓由系统分配编号，请排除旧编号并核对公寓信息');
  const numbers = [
    ...new Set(
      [...(rows.rooms ?? []), ...rows.leases].flatMap((r) =>
        r.roomNo ? [r.roomNo] : [],
      ),
    ),
  ];
  const rooms =
    apt && numbers.length
      ? await roomLinkCandidates(manager, apt.id, numbers)
      : [];
  const leases = rooms.length
    ? await leaseLinkCandidates(
        manager,
        rooms.map((r) => r.id),
      )
    : [];
  const links = [
    apt
      ? '匹配已有公寓 ' + apt.name + ' · ' + apt.address
      : '新增公寓 ' + (name ?? '待补录'),
  ];
  const existing = new Set(rooms.map((r) => r.roomNo));
  for (const no of numbers)
    links.push((existing.has(no) ? '沿用房间 ' : '新增房间 ') + no);
  for (const r of rows.leases)
    links.push(
      [
        '新增租约',
        r.roomNo,
        r.tenantName || '待补租客',
        r.tenantPhone,
        r.startDate,
        r.endDate || '不定期',
      ].join(' · '),
    );
  for (const bill of rows.openingBills ?? []) {
    const candidates = rows.leases.filter(
      (l) => l.roomNo && l.roomNo === bill.roomNo,
    );
    if (bill.direction === '应收' && candidates.length !== 1)
      issues.push('账单第 ' + bill.rowNumber + ' 行须关联唯一的本批次租约');
    links.push(
      [
        '新增账单',
        bill.direction,
        bill.roomNo,
        bill.direction === '应收' ? candidates[0]?.tenantName : '拿房合同',
        bill.period,
        bill.billType,
        bill.amount,
      ].join(' · '),
    );
  }
  const linkDigest = fingerprint(
    JSON.stringify([
      businessToday(),
      links,
      apt?.id,
      apt?.updatedAt,
      apt?.currentMasterLeaseId,
      rooms.map((r) => [r.id, r.status, r.updatedAt]),
      leases.map((l) => [l.id, l.tenantId, l.status, l.updatedAt]),
    ]),
  );
  return { links, linkDigest, issues };
}
