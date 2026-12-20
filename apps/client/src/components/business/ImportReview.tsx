import { Button } from '../ui/Controls';
import { FrozenGrid } from '../ui/Structure';
import { Card } from '../ui/Layout';
type Issue = { id: string; row: number; message: string; resolved: boolean };
/** 批次只有在服务端校验完成且没有未处理错误时才允许提交。 */
export function ImportReview({
  columns,
  issues,
  validated,
  busy,
  onFix,
  onSubmit,
}: {
  columns: { source: string; target: string }[];
  issues: Issue[];
  validated: boolean;
  busy?: boolean;
  onFix: (id: string) => void;
  onSubmit: () => void;
}) {
  const errors = issues.filter((i) => !i.resolved);
  return (
    <Card stack>
      <h3>迁入核对 · {errors.length} 项待处理</h3>
      <FrozenGrid
        label="源列"
        columns={['目标字段']}
        rows={columns.map((c, i) => ({
          id: String(i),
          label: c.source,
          cells: [c.target || '未映射'],
        }))}
      />
      {issues.map((i) => (
        <div key={i.id} className="line">
          第 {i.row} 行 · {i.message}
          {i.resolved ? (
            ' · 已修正'
          ) : (
            <Button disabled={busy} variant="link" onClick={() => onFix(i.id)}>
              修正
            </Button>
          )}
        </div>
      ))}
      <Button
        disabled={busy || !validated || !columns.length || errors.length > 0}
        onClick={onSubmit}
      >
        {busy ? '处理中…' : '提交批次'}
      </Button>
    </Card>
  );
}
