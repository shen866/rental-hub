import { Button, Toast } from 'antd-mobile';
import { DownlandOutline, FileOutline, SendOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import type { BillStatementDto } from '@rental-hub/api-client';
import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { formatMoney } from '../../lib/format';
import { createBillImage } from './bill-share';
import styles from './StatementView.module.css';

/** 复制与下载使用同一份带编号的账单图片。 */
export default function ShareBillButton({
  statement,
  label = '分享',
  block = false,
}: {
  statement: BillStatementDto;
  label?: string;
  block?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const lease = statement.fees[0]?.lease;
  const tenant = lease?.tenant?.name || '租客';
  /** 复制失败时保留弹层，允许用户选择下载。 */
  async function exportImage(mode: 'copy' | 'download') {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'copy') {
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined')
          throw Error();
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': createBillImage(statement) }),
        ]);
      } else {
        const file = await createBillImage(statement);
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      Toast.show(mode === 'copy' ? '账单图片已复制' : '账单图片已下载');
      setOpen(false);
    } catch {
      Toast.show(
        mode === 'copy'
          ? '无法写入剪贴板，请使用下载账单'
          : '账单下载失败，请重试',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        block={block}
        size={block ? 'middle' : 'small'}
        fill={block ? 'solid' : 'none'}
        onClick={() => setOpen(true)}
      >
        <SendOutline /> {label}
      </Button>
      <ResponsivePopup
        formLayout
        visible={open}
        label="分享账单"
        onClose={() => {
          if (!busy) setOpen(false);
        }}
      >
        <div className={styles.sharePreview}>
          <span className={styles.avatar}>{tenant.slice(0, 1)}</span>
          <div>
            <strong>
              {tenant} · {lease?.room?.roomNo}
            </strong>
            <small>{statement.ref}</small>
          </div>
          <b>
            {formatMoney(statement.refundAmount || statement.collectibleAmount)}
          </b>
        </div>
        <div className={styles.shareOptions}>
          {(['copy', 'download'] as const).map((mode) => (
            <Button
              key={mode}
              size="small"
              fill="none"
              disabled={busy}
              onClick={() => void exportImage(mode)}
            >
              {mode === 'copy' ? <FileOutline /> : <DownlandOutline />}
              {mode === 'copy' ? '复制账单' : '下载账单'}
            </Button>
          ))}
        </div>
        <Button
          block
          size="middle"
          disabled={busy}
          onClick={() => setOpen(false)}
        >
          取消
        </Button>
      </ResponsivePopup>
    </>
  );
}
