import { Button, Toast } from 'antd-mobile';
import { useState } from 'react';
import type {
  BillingPeriodDto,
  LeaseBillGroupDto,
} from '@rental-hub/api-client';
import { createBillImage } from './bill-share';

/** 分享当前卡片内的可收费用，有待抄表项目时等待金额确认。 */
export default function ShareBillButton({
  statement,
}: {
  statement: LeaseBillGroupDto | BillingPeriodDto;
}) {
  const [exporting, setExporting] = useState(false);
  const amount =
    'billingMonth' in statement
      ? statement.collectibleAmount
      : statement.collectibleRemaining;
  /** 优先复制 PNG，剪贴板不可用时分享或下载同一张图片。 */
  async function shareBill() {
    setExporting(true);
    try {
      const image = createBillImage(statement);
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        try {
          // 在点击事件内发起写入，保留浏览器要求的用户激活状态。
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': image }),
          ]);
          Toast.show({
            icon: 'success',
            content: '账单图片已复制，可直接粘贴',
          });
          return;
        } catch {
          // 无剪贴板权限时继续使用同一份图片。
        }
      }
      const file = await image;
      const data = { files: [file] };
      if (navigator.canShare?.(data)) {
        try {
          await navigator.share(data);
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError')
            return;
        }
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      Toast.show({ content: '已开始下载账单图片' });
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      Toast.show({ icon: 'fail', content: '账单图片导出失败，请重试' });
    } finally {
      setExporting(false);
    }
  }
  return (
    <Button
      size="small"
      fill="outline"
      color="primary"
      loading={exporting}
      disabled={exporting || statement.pendingCount > 0 || amount <= 0}
      onClick={() => void shareBill()}
    >
      分享账单
    </Button>
  );
}
