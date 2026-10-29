import { EnumStatusTag } from '../../../components';
import { SETTLEMENT_STATUS } from '../../../constants/enums';
import { formatAmount, formatDateTime } from '../../../lib/format';

/** 房东侧结算单快照（拿房退房）：应付结清、押金被扣/回收与尾账差额 */
export default function LandlordSettlementCard({
  settlement,
}: {
  settlement: {
    id: string;
    status: string;
    unpaidAmount: number;
    utilityAmount: number;
    damageAmount: number;
    depositAppliedAmount: number;
    depositReturnedAmount: number;
    outstandingAmount: number;
    createdAt: string;
  };
}) {
  return (
    <div className="settle-snapshot">
      <div className="s-head">
        <span className="st">
          结算单 · {settlement.id.slice(0, 12).toUpperCase()}
        </span>
        <EnumStatusTag map={SETTLEMENT_STATUS} value={settlement.status} />
      </div>
      <div className="row">
        <span className="lbl">未结应付金额</span>
        <span className="val">{formatAmount(settlement.unpaidAmount)}</span>
      </div>
      <div className="row">
        <span className="lbl">尾期水电</span>
        <span className="val">{formatAmount(settlement.utilityAmount)}</span>
      </div>
      <div className="row danger">
        <span className="lbl">损坏扣款</span>
        <span className="val">− {formatAmount(settlement.damageAmount)}</span>
      </div>
      <div className="row neg">
        <span className="lbl">押金抵扣额</span>
        <span className="val">
          − {formatAmount(settlement.depositAppliedAmount)}
        </span>
      </div>
      <div className="row success">
        <span className="lbl">押金退回额</span>
        <span className="val">
          + {formatAmount(settlement.depositReturnedAmount)}
        </span>
      </div>
      <div
        className={`row total ${settlement.outstandingAmount > 0 ? 'danger' : 'success'}`}
      >
        <span className="lbl">尾账差额（二房东补付）</span>
        <span className="val">
          {formatAmount(settlement.outstandingAmount)}
        </span>
      </div>
      <div className="s-foot">
        {settlement.outstandingAmount > 0
          ? '剩余欠款保留在应付账单中，请到「应付 · 付款」继续支付。'
          : '以上为结算时快照；请核对原账单中的实际付款与押金清算记录。'}
      </div>
      <div className="ux-note" style={{ marginTop: 8 }}>
        结算时间：{formatDateTime(settlement.createdAt)}
      </div>
    </div>
  );
}
