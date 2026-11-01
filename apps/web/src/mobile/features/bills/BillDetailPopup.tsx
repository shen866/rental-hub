import { Button, Popup } from 'antd-mobile';
import BillDetailContent from './BillDetailContent';

/** 以弹层展示账单详情，避免跳转路由丢失当前页面上下文。 */
export default function BillDetailPopup({
  billId,
  onClose,
}: {
  billId: string | null;
  onClose: () => void;
}) {
  return (
    <Popup
      visible={Boolean(billId)}
      onMaskClick={onClose}
      className="form-popup"
      bodyClassName="form-popup-body"
    >
      <div className="popup-title">
        <div>
          <span>BILL</span>
          <h2>账单详情</h2>
        </div>
        <Button fill="none" onClick={onClose}>
          关闭
        </Button>
      </div>
      {billId && <BillDetailContent billId={billId} presentation="popup" />}
    </Popup>
  );
}
