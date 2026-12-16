import { LoopOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { ActionSheet, Button } from 'antd-mobile';
import MatrixRoomButton from './MatrixRoomButton';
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
    <button
      type="button"
      className="w-full min-h-11 bg-transparent border-0 text-primary [font-family:inherit] [font-size:inherit]
        cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
      disabled={pending}
      aria-label={`管理${isFloor ? '楼层' : '编号'} ${value}`}
      onClick={() => (isFloor ? openFloor(value) : openColumn(value))}
    >
      {isFloor ? `${value} 层` : String(value).padStart(ROOM_NUMBER_WIDTH, '0')}
    </button>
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
      <span className="[color:var(--adm-color-light)]" aria-label="未添加房间">
        —
      </span>
    );
  };
  return (
    <section
      className="[--matrix-existing-background:var(--surface-info)] [--matrix-existing-color:var(--status-processing)]
      [--matrix-new-background:var(--surface-success)] [--matrix-new-color:var(--status-success)] mt-5"
    >
      <div
        className="flex items-center justify-between gap-2 flex-wrap [&_h3]:m-0 [&_h3_span]:text-ui-meta
        [&_h3_span]:text-muted [&_h3_span]:font-normal [&_h3_span]:ml-1"
      >
        <h3>
          房间矩阵
          <span>
            已有 {existingCount} 间 · 新增 {newCount} 间
          </span>
        </h3>
        {!!matrix.cells.length && (
          <Button
            size="small"
            fill="none"
            className="brand-foreground"
            color="primary"
            disabled={pending}
            aria-label="交换行列"
            aria-pressed={transposed}
            onClick={() => setTransposed((value) => !value)}
          >
            <LoopOutline aria-hidden="true" />
            交换行列
          </Button>
        )}
      </div>
      {!!matrix.cells.length && (
        <>
          <div
            className="scope-batch-rooms-batch-matrix-legend flex flex-wrap gap-4 my-3 mx-0 text-ui-caption [&>span]:flex
        [&>span]:items-center [&>span]:gap-1 [&>span::before]:content-[''] [&>span::before]:w-2.5
        [&>span::before]:h-2.5 [&>span::before]:rounded-[3px] [&>span::before]:[background:currentColor]"
          >
            <span
              className="[.scope-batch-rooms-batch-matrix-room&]:[color:var(--matrix-existing-color)]
          [.scope-batch-rooms-batch-matrix-legend_&]:[color:var(--matrix-existing-color)]"
            >
              已有房间
            </span>
            <span
              className="[.scope-batch-rooms-batch-matrix-room&]:[color:var(--matrix-new-color)]
          [.scope-batch-rooms-batch-matrix-legend_&]:[color:var(--matrix-new-color)]"
            >
              本次新增
            </span>
          </div>
          <p className="meta-text [margin:var(--space-8)_0_var(--space-12)] [overflow-wrap:anywhere]">
            {newCount
              ? '点击房号、楼层或编号可移除本次新增的房间。'
              : '已有房间将保留。选择「添加编号」可为现有楼层补充房间。'}
          </p>
          <div
            className="[--matrix-border:color-mix(in_srgb,var(--ink)_35%,var(--line))] [--matrix-axis-width:56px]
          [--matrix-cell-width:74px] [--matrix-header-height:36px] [--matrix-row-height:52px] w-full max-w-full
          overflow-x-auto [border:1px_solid_var(--matrix-border)] rounded-[12px] [overscroll-behavior-x:contain]"
            tabIndex={0}
            role="region"
            aria-label="房间矩阵，可横向滚动"
          >
            <table
              className="[border-spacing:0] [table-layout:fixed] text-ui-secondary [&_th]:[box-sizing:border-box]
            [&_th]:h-(--matrix-row-height) [&_th]:p-1 [&_th]:[border-bottom:1px_solid_var(--matrix-border)]
            [&_th]:[border-right:1px_solid_var(--matrix-border)] [&_th]:text-center [&_th]:whitespace-nowrap
            [&_th]:overflow-hidden [&_td]:[box-sizing:border-box] [&_td]:h-(--matrix-row-height) [&_td]:p-1
            [&_td]:[border-bottom:1px_solid_var(--matrix-border)]
            [&_td]:[border-right:1px_solid_var(--matrix-border)] [&_td]:text-center [&_td]:whitespace-nowrap
            [&_td]:overflow-hidden [&_th]:relative [&_th]:p-0 [&_th]:bg-page [&_th]:font-normal
            [&_thead_th]:h-(--matrix-header-height) [&_td]:relative [&_tr>:first-child]:sticky
            [&_tr>:first-child]:left-0 [&_tr>:first-child]:z-1 [&_tr>:last-child]:border-r-0
            [&_tr:last-child_td]:border-b-0 [&_tbody_tr:last-child_th]:border-b-0
            [&_col:first-child]:w-(--matrix-axis-width)"
              style={{
                width: `max(100%, calc(var(--matrix-axis-width) + ${columns.length} * var(--matrix-cell-width)))`,
              }}
            >
              <colgroup>
                <col />
                {columns.map((column) => (
                  <col key={column} />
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
                            ? '[background:var(--matrix-existing-background)]'
                            : occupied.has(
                                  `${transposed ? column : row}:${transposed ? row : column}`,
                                )
                              ? '[background:var(--matrix-new-background)]'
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
        </>
      )}
      {!!matrix.unmappedRooms.length && (
        <section
          className="[&_h4]:[margin:var(--space-16)_0_var(--space-8)] [&>div]:flex [&>div]:flex-wrap [&>div]:gap-2
            [&>div>span]:py-2 [&>div>span]:px-2 [&>div>span]:[background:var(--matrix-existing-background)]
            [&>div>span]:border-0 [&>div>span]:rounded-[6px] [&>div>span]:[color:var(--matrix-existing-color)]
            [&>div>span]:text-ui-meta [&>div>span]:[overflow-wrap:anywhere]"
          aria-label="其他已有房间"
        >
          <h4>其他已有房间</h4>
          <p className="meta-text [margin:var(--space-8)_0_var(--space-12)] [overflow-wrap:anywhere]">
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
        <p className="meta-text [margin:var(--space-8)_0_var(--space-12)] [overflow-wrap:anywhere]">
          点击“添加楼层”开始选择楼层和编号。空白格表示未添加房间。
        </p>
      )}
    </section>
  );
}
