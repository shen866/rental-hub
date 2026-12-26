import type {
  Apartment,
  MasterLease,
  WorkspaceCardDto,
} from '@rental-hub/api-client';
import { Card, Grid, Info } from '../../components/ui';
import { money } from '../../lib/money';

/** 未授权的指标和合同不占位，已授权的零值照常展示。 */
export function ApartmentFacts({
  apartment,
  card,
  lease,
}: {
  apartment?: Apartment;
  card?: WorkspaceCardDto;
  lease?: MasterLease;
}) {
  const receivable = card?.collectibleAmount;
  const expiring = card?.expiring;
  return (
    <>
      {apartment?.status === 'PREPARING' && (
        <p className="tw:bg-warning-bg tw:text-warning-fg tw:p-md tw:rounded-card tw:text-label">
          {apartment.currentMasterLeaseId
            ? '拿房合同已签订，请在实际接管后确认。'
            : '签订拿房合同并确认接管后才能出租房间。'}
        </p>
      )}
      {apartment?.isRenovating && apartment.status === 'OPERATING' && (
        <p className="tw:bg-warning-bg tw:text-warning-fg tw:p-md tw:rounded-card tw:text-label">
          部分房间有未完成工单，暂时限制出租。
        </p>
      )}
      {(receivable != null || expiring != null || lease) && (
        <Card flush className="tw:tabular-nums">
          {receivable != null && (
            <Info label="待收金额">{money(receivable)}</Info>
          )}
          {expiring != null && <Info label="30 天内到期">{expiring} 份</Info>}
          {lease && (
            <Info label="拿房租期">
              <span className="tw:max-[361px]:text-caption tw:whitespace-nowrap">
                {lease.startDate.slice(0, 10)}
              </span>{' '}
              <span className="tw:max-[361px]:text-caption tw:whitespace-nowrap">
                至 {lease.endDate?.slice(0, 10) ?? '未设置'}
              </span>
            </Info>
          )}
        </Card>
      )}
      {apartment && (
        <Card>
          <Grid columns={2} className="tw:tabular-nums">
            <div>
              <small>水费（元/吨）</small>
              <strong className="tw:block">
                {apartment.defaultWaterUnitPrice ?? '未设置'}
              </strong>
            </div>
            <div>
              <small>电费（元/度）</small>
              <strong className="tw:block">
                {apartment.defaultPowerUnitPrice ?? '未设置'}
              </strong>
            </div>
          </Grid>
        </Card>
      )}
    </>
  );
}
