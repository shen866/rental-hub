import { DeleteOutline, EditSOutline } from 'antd-mobile-icons';
import IconActionButton from '../../components/IconActionButton';
import apartmentStyles from './apartment-detail.module.css';

/** 将公寓管理操作集中在资料卡片中。 */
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
      <IconActionButton
        label="编辑公寓资料"
        icon={<EditSOutline />}
        onClick={onEdit}
        disabled={deleting}
      />
      <IconActionButton
        label="删除公寓"
        icon={<DeleteOutline />}
        onClick={onDelete}
        color="danger"
        loading={deleting}
      />
    </div>
  );
}
