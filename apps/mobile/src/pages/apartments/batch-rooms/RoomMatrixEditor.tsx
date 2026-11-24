import ActionButton from '../../../components/ActionButton';
import { LoopOutline } from 'antd-mobile-icons';
import MatrixRoomButton from './MatrixRoomButton';
import { useState } from 'react';
import { ActionSheet, Button } from 'antd-mobile';
import batchRoomsStyles from './batch-rooms.module.css';
import {
  getMatrixAxes,
  ROOM_NUMBER_WIDTH,
  removeMatrixDraft,
  removeMatrixDrafts,
  type RoomMatrix,
} from './room-drafts';

/** 将行列操作应用到整张矩阵，始终按楼层和编号对齐。 */
export default function RoomMatrixEditor({
  matrix,
  pending,
  onChange,
}: {
  matrix: RoomMatrix;
  pending: boolean;
  onChange: (matrix: RoomMatrix) => boolean;
}) {
  const [transposed, setTransposed] = useState(false);
  const axes = getMatrixAxes(matrix);
  const rows = transposed ? axes.columns : axes.floors;
  const columns = transposed ? axes.floors : axes.columns;
  const occupied = new Map(
    matrix.cells.map((cell) => [`${cell.floor}:${cell.column}`, cell]),
  );
  const existingCount = matrix.cells.reduce(
    (total, cell) => total + (cell.existingRooms?.length ?? 0),
    matrix.unmappedRooms.length,
  );
  const newCount = matrix.cells.filter(
    (cell) => !cell.existingRooms?.length,
  ).length;
  /** 展示编号的删除操作，仅移除对应的新增房间。 */
  const openColumn = (column: number) => {
    const cells = matrix.cells.filter((cell) => cell.column === column);
    const hasExisting = cells.some((cell) => cell.existingRooms?.length);
    ActionSheet.show({
      extra: `编号 ${String(column).padStart(ROOM_NUMBER_WIDTH, '0')} · 应用到所有楼层`,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        {
          key: 'delete',
          text: hasExisting
            ? '移除此编号的新增房间'
            : `删除此编号（${transposed ? '整行' : '整列'}）`,
          disabled: !cells.some((cell) => !cell.existingRooms?.length),
          description: hasExisting ? '已有房间会保留，不可删除' : undefined,
          danger: true,
          onClick: () => {
            onChange(removeMatrixDrafts(matrix, 'column', column));
          },
        },
      ],
    });
  };
  /** 展示楼层的删除操作，仅移除该层的新增房间。 */
  const openFloor = (floor: number) => {
    const cells = matrix.cells.filter((cell) => cell.floor === floor);
    const hasExisting =
      cells.some((cell) => cell.existingRooms?.length) ||
      matrix.unmappedRooms.some((room) => room.floor === floor);
    const roomCount = cells.reduce(
      (total, cell) => total + (cell.existingRooms?.length ?? 1),
      matrix.unmappedRooms.filter((room) => room.floor === floor).length,
    );
    ActionSheet.show({
      extra: `${floor} 层 · ${roomCount} 间房间`,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        {
          key: 'delete',
          text: hasExisting
            ? '移除此楼层的新增房间'
            : `删除此楼层（${transposed ? '整列' : '整行'}）`,
          disabled: !cells.some((cell) => !cell.existingRooms?.length),
          description: hasExisting ? '已有房间会保留，不可删除' : undefined,
          danger: true,
          onClick: () => {
            onChange(removeMatrixDrafts(matrix, 'floor', floor));
          },
        },
      ],
    });
  };
  /** 根据轴含义渲染管理入口，显示转置不修改矩阵数据。 */
  const renderHeader = (value: number, isFloor: boolean) => (
    <Button
      block
      size="small"
      fill="none"
      color="primary"
      disabled={pending}
      aria-label={`管理${isFloor ? '楼层' : '编号'} ${value}`}
      onClick={() => (isFloor ? openFloor(value) : openColumn(value))}
    >
      {isFloor ? `${value} 层` : String(value).padStart(ROOM_NUMBER_WIDTH, '0')}
    </Button>
  );
  const renderRoom = (floor: number, column: number) => {
    const cell = occupied.get(`${floor}:${column}`);
    return cell ? (
      <MatrixRoomButton
        cell={cell}
        matrix={matrix}
        pending={pending}
        onRemove={() => onChange(removeMatrixDraft(matrix, cell))}
      />
    ) : (
      <span
        className={batchRoomsStyles.batchMatrixEmpty}
        aria-label="未添加房间"
      >
        —
      </span>
    );
  };
  return (
    <section className={batchRoomsStyles.batchMatrixSection}>
      <div className={batchRoomsStyles.batchMatrixHeading}>
        <h3>
          房间矩阵{' '}
          <span>
            已有 {existingCount} 间 · 新增 {newCount} 间
          </span>
        </h3>
        <ActionButton
          icon={<LoopOutline />}
          size="small"
          fill="none"
          color="primary"
          disabled={pending}
          aria-label="交换行列"
          aria-pressed={transposed}
          onClick={() => setTransposed((value) => !value)}
        >
          交换行列
        </ActionButton>
      </div>
      <div className={batchRoomsStyles.batchMatrixLegend}>
        <span className={batchRoomsStyles.isExisting}>已有房间</span>
        <span className={batchRoomsStyles.isNew}>本次新增</span>
      </div>
      <p className={batchRoomsStyles.batchRoomsHint}>
        点击新增房间、楼层或编号可移除本次新增的房间。
      </p>
      <div
        className={batchRoomsStyles.batchMatrixScroll}
        tabIndex={0}
        role="region"
        aria-label="房间矩阵，可横向滚动"
      >
        <table
          className={batchRoomsStyles.batchMatrixTable}
          style={{
            width: `calc(var(--matrix-axis-width) + ${columns.length} * var(--matrix-cell-width))`,
          }}
        >
          <colgroup>
            <col style={{ width: 'var(--matrix-axis-width)' }} />
            {columns.map((column) => (
              <col key={column} style={{ width: 'var(--matrix-cell-width)' }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th aria-hidden="true" />
              {columns.map((column) => (
                <th scope="col" key={column}>
                  {renderHeader(column, transposed)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <th scope="row">{renderHeader(row, !transposed)}</th>
                {columns.map((column) => (
                  <td
                    key={column}
                    className={
                      occupied.get(
                        `${transposed ? column : row}:${transposed ? row : column}`,
                      )?.existingRooms?.length
                        ? `${batchRoomsStyles.batchMatrixExistingCell}`
                        : occupied.has(
                              `${transposed ? column : row}:${transposed ? row : column}`,
                            )
                          ? `${batchRoomsStyles.batchMatrixNewCell}`
                          : undefined
                    }
                  >
                    {renderRoom(
                      transposed ? column : row,
                      transposed ? row : column,
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!!matrix.unmappedRooms.length && (
        <section
          className={batchRoomsStyles.batchExistingRooms}
          aria-label="其他已有房间"
        >
          <h4>其他已有房间</h4>
          <p className={batchRoomsStyles.batchRoomsHint}>
            以下房间未设置楼层或使用自定义房号，按原房号显示。
          </p>
          <div>
            {matrix.unmappedRooms.map((room) => (
              <span key={room.id}>
                {room.roomNo} · {room.floor ?? '楼层未设置'}
                {typeof room.floor === 'number' ? ' 层' : ''}
              </span>
            ))}
          </div>
        </section>
      )}
      {!matrix.cells.length && !matrix.unmappedRooms.length && (
        <p className={batchRoomsStyles.batchRoomsHint}>
          点击“添加层”开始选择楼层和编号。空白格表示未添加房间。
        </p>
      )}
    </section>
  );
}
