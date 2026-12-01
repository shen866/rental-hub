import { expenseStatusLabels } from '../../lib/labels';
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useUtilityStatementsControllerList,
  useUtilityStatementsControllerRecord,
  utilityStatementsControllerFile,
} from '@rental-hub/api-client';

/** 按所属月保存外部水电账单，同时展示账面金额和用量。 */
export default function UtilityStatements({
  id,
  canManage,
}: {
  id: string;
  canManage: boolean;
}) {
  const client = useQueryClient();
  const list = useUtilityStatementsControllerList(id);
  const record = useUtilityStatementsControllerRecord();
  const [error, setError] = useState('');
  const [kind, setKind] = useState<'WATER' | 'POWER'>('WATER');

  /** 文件与应付同时提交，失败时保留已填写的表单。 */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (record.isPending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const month = fields.get('month');
    if (typeof month !== 'string') return;
    const file = fields.get('file');
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) {
      setError('请选择不超过 10 MB 的账单文件');
      return;
    }
    setError('');
    try {
      await record.mutateAsync({
        id,
        data: { file },
        params: {
          month,
          kind,
          amount: Number(fields.get('amount')),
          usage: Number(fields.get('usage')),
        },
      });
      form.reset();
      setKind('WATER');
      await client.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : '账单登记失败');
    }
  }

  /** 通过鉴权接口读取原件并以附件形式下载。 */
  async function download(expenseId: string) {
    try {
      const { data } = await utilityStatementsControllerFile(expenseId);
      const bytes = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(
        new Blob([bytes], { type: 'application/octet-stream' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = data.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : '下载失败');
    }
  }

  return (
    <section>
      <h3>上游水电账单</h3>
      {canManage && (
        <form
          onSubmit={(event) => void submit(event)}
          style={{ display: 'grid', gap: 10, maxWidth: 450 }}
        >
          <label>
            账单月份 <input type="month" name="month" required />
          </label>
          <label>
            费用类型{' '}
            <select
              value={kind}
              onChange={(e) =>
                setKind(e.target.value === 'POWER' ? 'POWER' : 'WATER')
              }
            >
              <option value="WATER">水费</option>
              <option value="POWER">电费</option>
            </select>
          </label>
          <label>
            账单金额（元）{' '}
            <input name="amount" type="number" min="0" step="0.01" required />
          </label>
          <label>
            用量（{kind === 'WATER' ? '立方米' : '千瓦时'}）{' '}
            <input name="usage" type="number" min="0" step="0.001" required />
          </label>
          <label>
            账单原件 <input type="file" name="file" required />
          </label>
          <button disabled={record.isPending}>登记账单</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {list.isError && (
        <button onClick={() => void list.refetch()}>账单加载失败，重试</button>
      )}
      {list.data?.data.length === 0 && <p>暂无水电账单</p>}
      <ul>
        {list.data?.data.map((s) => (
          <li key={s.expenseId}>
            {s.expense.periodStart.slice(0, 7)} ·{' '}
            {s.kind === 'WATER' ? '水费' : '电费'} · {s.expense.totalAmount} 元
            · {s.usage} {s.kind === 'WATER' ? '立方米' : '千瓦时'} ·{' '}
            {expenseStatusLabels[s.expense.status]}{' '}
            <button onClick={() => void download(s.expenseId)}>下载原件</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
