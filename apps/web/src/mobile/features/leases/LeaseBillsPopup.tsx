import { Button, Empty, Popup } from 'antd-mobile';
import { useState } from 'react';
import { useRentalData } from '../../data/RentalDataContext';
import BillListItem from '../bills/BillListItem';
import BillDetailPopup from '../bills/BillDetailPopup';

/** 在弹层中展示租约关联账单，账单详情同样以弹层打开，避免离开租约详情页。 */
export default function LeaseBillsPopup({
  leaseId,
  open,
  onClose,
}: {
  leaseId: string;
  open: boolean;
  onClose: () => void;
}) {
  const { bills } = useRentalData();
  const [detailId, setDetailId] = useState<string | null>(null);
  const leaseBills = bills
    .filter((bill) => bill.leaseId === leaseId)
    .sort((a, b) => b.billingDate.localeCompare(a.billingDate));
  return (
    <Popup
      visible={open}
      onMaskClick={onClose}
      className="form-popup"
      bodyClassName="form-popup-body"
    >
      <div className="popup-title">
        <div>
          <span>BILLS</span>
          <h2>关联账单</h2>
        </div>
        <Button fill="none" onClick={onClose}>
          关闭
        </Button>
      </div>
      {leaseBills.length ? (
        <section className="bill-list" aria-label="关联账单列表">
          {leaseBills.map((bill) => (
            <BillListItem
              key={bill.id}
              bill={bill}
              onClick={() => setDetailId(bill.id)}
            />
          ))}
        </section>
      ) : (
        <Empty description="暂无关联账单" />
      )}
      <BillDetailPopup billId={detailId} onClose={() => setDetailId(null)} />
    </Popup>
  );
}
