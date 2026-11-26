import { ActionSheet, Button, Card } from 'antd-mobile';
import { MoreOutline, RightOutline } from 'antd-mobile-icons';
import { formatRoomLayout, type Room } from '@rental-hub/api-client';
import RoomStateTags from '../../components/RoomStateTags';
import { formatMoney, formatPercent } from '../../lib/format';
import styles from './apartment-room-card.module.css';

/** 按房间、房态和租金组织卡片，将管理操作收进菜单。 */
export default function ApartmentRoomListItem({
  room,
  evaluating,
  editable,
  canDelete,
  deleting,
  onOpen,
  onEdit,
  onDelete,
}: {
  room: Room;
  evaluating: boolean;
  editable: boolean;
  canDelete: boolean;
  deleting: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const opensEditor = evaluating && editable;
  const details = [
    formatRoomLayout(room),
    room.floor != null && `${room.floor} 层`,
    room.area != null && `${room.area} ㎡`,
  ]
    .filter(Boolean)
    .join(' · ');

  /** 菜单关闭后再打开编辑或删除确认。 */
  const openActions = () => {
    let nextAction: (() => void) | undefined;
    ActionSheet.show({
      extra: `房间 ${room.roomNo}`,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        { key: 'edit', text: '编辑房间' },
        ...(canDelete
          ? [{ key: 'delete', text: '删除房间', danger: true }]
          : []),
      ],
      onAction: ({ key }) => {
        nextAction = key === 'edit' ? onEdit : onDelete;
      },
      afterClose: () => nextAction?.(),
    });
  };

  return (
    <Card className={styles.roomCard}>
      <div className={styles.roomCardLayout}>
        <button
          className={styles.roomOpen}
          type="button"
          onClick={onOpen}
          aria-haspopup={opensEditor ? 'dialog' : undefined}
          aria-label={`${opensEditor ? '编辑' : '查看'}房间 ${room.roomNo}`}
        >
          <span className={styles.roomInfo}>
            <span className={styles.roomHeading}>
              <strong className={styles.roomNumber}>{room.roomNo}</strong>
              <RoomStateTags room={room} compact />
            </span>
            <span className={styles.roomDetails}>{details}</span>
            {evaluating && (
              <span className={styles.roomDetails}>
                {room.furnishings?.join('、') || '家具家电待补充'}
              </span>
            )}
          </span>
          {!evaluating && (
            <span className={styles.roomMetrics}>
              <span className={styles.roomDetails}>目标月租</span>
              <strong className={styles.roomRent}>
                {formatMoney(room.targetRent)}
              </strong>
              <span className={styles.roomDetails}>
                分摊 {formatPercent(room.shareRatio)}
              </span>
            </span>
          )}
          <RightOutline className={styles.roomChevron} aria-hidden="true" />
        </button>
        {editable && (
          <Button
            size="small"
            fill="none"
            className={styles.roomMenu}
            type="button"
            aria-label={`房间 ${room.roomNo} 的管理操作`}
            aria-haspopup="dialog"
            disabled={deleting}
            onClick={openActions}
          >
            <MoreOutline aria-hidden="true" />
          </Button>
        )}
      </div>
    </Card>
  );
}
