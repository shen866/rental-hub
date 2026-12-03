import { Button } from 'antd-mobile';
import { useState } from 'react';
import type { BillStatementDto } from '@rental-hub/api-client';
import CollectionPage from './CollectionPage';

/** 从当前账单打开统一收款流程，关闭后保留原列表或详情位置。 */
export default function StatementCollectButton({
  statement,
  block = false,
}: {
  statement: BillStatementDto;
  block?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size={block ? 'middle' : 'small'}
        block={block}
        color="primary"
        onClick={() => setOpen(true)}
      >
        {block ? '登记收款' : '去收款'}
      </Button>
      {open && (
        <CollectionPage target={statement} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
