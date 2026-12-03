import { Button, Toast } from 'antd-mobile';
import type {
  BillingPeriodDto,
  LeaseBillGroupDto,
} from '@rental-hub/api-client';
import { buildBillShareText } from './bill-share';

/** 分享当前卡片内的可收费用，有待抄表项目时等待金额确认。 */
export default function ShareBillButton({
  statement,
}: {
  statement: LeaseBillGroupDto | BillingPeriodDto;
}) {
  const amount =
    'billingMonth' in statement
      ? statement.collectibleAmount
      : statement.collectibleRemaining;
  /** 优先调用系统分享，不支持时将同一份文案复制到剪贴板。 */
  async function shareBill() {
    const text = buildBillShareText(statement);
    try {
      if (navigator.share) {
        await navigator.share({ title: '租金账单', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      Toast.show({ icon: 'success', content: '账单已复制，可粘贴到微信' });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      Toast.show({ icon: 'fail', content: '分享失败，请检查浏览器权限' });
    }
  }
  return (
    <Button
      size="small"
      fill="outline"
      color="primary"
      disabled={statement.pendingCount > 0 || amount <= 0}
      onClick={() => void shareBill()}
    >
      分享账单
    </Button>
  );
}
