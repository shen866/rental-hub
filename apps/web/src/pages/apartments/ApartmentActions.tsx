import { Button } from 'antd-mobile';
import { DeleteOutline, EditSOutline } from 'antd-mobile-icons';
import iconStyles from '../../styles/icon-button.module.css';
import apartmentStyles from './ApartmentActions.module.css';

/** 公寓资料的编辑与删除操作。 */
export default function ApartmentActions({
  onEdit,
  onDelete,
  deleting,
}: {
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  return (
    <div className={apartmentStyles.apartmentIconActions}>
      <Button
        onClick={onEdit}
        disabled={deleting}
        aria-label="编辑公寓资料"
        className={iconStyles.iconActionButton}
        size="small"
        fill="none"
        color="primary"
      >
        <EditSOutline />
      </Button>
      <Button
        onClick={onDelete}
        color="danger"
        loading={deleting}
        aria-label="删除公寓"
        className={iconStyles.iconActionButton}
        size="small"
        fill="none"
      >
        <DeleteOutline />
      </Button>
    </div>
  );
}
