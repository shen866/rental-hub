import { useState } from 'react';
import { ActionSheet, Button } from 'antd-mobile';
import {
  formatRoomNumber,
  getMatrixAxes,
  ROOM_NUMBER_WIDTH,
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
  const occupied = new Set(
    matrix.cells.map(({ floor, column }) => `${floor}:${column}`),
  );
  /** 展示编号的删除操作，删除所有楼层的对应房间。 */
  const openColumn = (column: number) => {
    ActionSheet.show({
      extra: `编号 ${String(column).padStart(ROOM_NUMBER_WIDTH, '0')} · 应用到所有楼层`,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        {
          key: 'delete',
          text: `删除此编号（${transposed ? '整行' : '整列'}）`,
          danger: true,
          onClick: () => {
            onChange({
              ...matrix,
              cells: matrix.cells.filter((cell) => cell.column !== column),
            });
          },
        },
      ],
    });
  };
  /** 展示楼层的删除操作，删除该层的全部房间。 */
  const openFloor = (floor: number) => {
    ActionSheet.show({
      extra: `${floor} 层 · ${matrix.cells.filter((cell) => cell.floor === floor).length} 间房间`,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        {
          key: 'delete',
          text: `删除此楼层（${transposed ? '整列' : '整行'}）`,
          danger: true,
          onClick: () => {
            onChange({
              ...matrix,
              cells: matrix.cells.filter((cell) => cell.floor !== floor),
            });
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
  return (
    <section className="batch-matrix-section">
      <div className="batch-matrix-heading">
        <h3>
          房间矩阵 <span>{matrix.cells.length} 间</span>
        </h3>
      </div>
      <p className="batch-rooms-hint">
        点击楼层或编号可删除对应房间，点击左上角交换行列，左右滑动查看。
      </p>
      <div
        className="batch-matrix-scroll"
        tabIndex={0}
        role="region"
        aria-label="房间矩阵，可横向滚动"
      >
        <table
          className="batch-matrix-table"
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
              <th scope="col" className="batch-matrix-corner">
                <Button
                  block
                  size="mini"
                  fill="none"
                  color="primary"
                  disabled={pending}
                  aria-label="交换行列"
                  aria-pressed={transposed}
                  onClick={() => setTransposed((value) => !value)}
                >
                  <span className="batch-matrix-axis-label">
                    {transposed ? '编号 / 楼层' : '楼层 / 编号'}
                  </span>
                  <span className="batch-matrix-swap-label">⇄ 交换行列</span>
                </Button>
              </th>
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
                  <td key={column}>
                    {occupied.has(
                      `${transposed ? column : row}:${transposed ? row : column}`,
                    ) ? (
                      <span className="batch-matrix-room">
                        {formatRoomNumber(
                          matrix,
                          transposed ? column : row,
                          transposed ? row : column,
                        )}
                      </span>
                    ) : (
                      <span
                        className="batch-matrix-empty"
                        aria-label="未添加房间"
                      >
                        —
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!matrix.cells.length && (
        <p className="batch-rooms-hint">
          点击“添加层”开始选择楼层和编号。空白格表示未添加房间。
        </p>
      )}
    </section>
  );
}
