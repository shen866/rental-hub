import type { TerminateLeaseResultDto } from '@rental-hub/api-client';
import { SectionTitle } from '../../components/UI';
import { date, money } from '../../lib/format';

/** 展示后端退租接口返回的真实结算快照，不在前端推算金额。 */
export default function TerminationResult({
  result,
}: {
  result: TerminateLeaseResultDto;
}) {
  return (
    <section className="fact-section lease-settlement-result">
      <SectionTitle title="退租结算结果" />
      <div>
        <span>结算净额</span>
        <b>{money(result.settlementNetAmount)}</b>
      </div>
      <small className="lease-settlement-hint">
        {result.settlementNetAmount > 0
          ? '正数为租客补收，负数为退付租客'
          : result.settlementNetAmount < 0
            ? '本单净额为退付租客'
            : '本单轧差净额为零'}
      </small>
      <div>
        <span>退租后仍需收取</span>
        <b>{money(result.outstandingAmount)}</b>
      </div>
      <div>
        <span>周期账单未收</span>
        <b>{money(result.unpaidPeriodicAmount)}</b>
      </div>
      <div>
        <span>租金调整</span>
        <b>{money(result.rentAdjustmentAmount)}</b>
      </div>
      <div>
        <span>尾期水电</span>
        <b>{money(result.utilityAmount)}</b>
      </div>
      <div>
        <span>验收定损</span>
        <b>{money(result.damageAmount)}</b>
      </div>
      <div>
        <span>应退押金</span>
        <b>{money(result.depositReturnedAmount)}</b>
      </div>
      {result.rentSettlementMode === 'DAILY' && (
        <>
          <div>
            <span>独立日租金</span>
            <b>{result.dailyRent === null ? '—' : money(result.dailyRent)}</b>
          </div>
          <div>
            <span>日租计费</span>
            <b>
              {date(result.dailyRentStartDate)} 起，共 {result.dailyRentDays} 天
            </b>
          </div>
        </>
      )}
    </section>
  );
}
