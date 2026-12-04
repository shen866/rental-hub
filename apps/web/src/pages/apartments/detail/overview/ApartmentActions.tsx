import { Button } from 'antd-mobile';
import { DeleteOutline, EditSOutline } from 'antd-mobile-icons';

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
    <div className="flex items-center justify-end gap-2">
      <Button
        onClick={onEdit}
        disabled={deleting}
        aria-label="编辑公寓资料"
        size="small"
        fill="solid"
        color="primary"
      >
        <EditSOutline aria-hidden="true" /> 编辑
      </Button>
      <Button
        onClick={onDelete}
        color="danger"
        loading={deleting}
        aria-label="删除公寓"
        size="small"
        fill="solid"
      >
        <DeleteOutline aria-hidden="true" /> 删除
      </Button>
    </div>
  );
}
