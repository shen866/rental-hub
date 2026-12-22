import { useState } from 'react';
import { ApiError } from '@rental-hub/api-client';
import * as B from '../../../src/components/business';
import * as U from '../../../src/components/ui';

const outcomes = [
  { value: 'success', label: '成功' },
  { value: 'rejected', label: '提交被拒绝' },
  { value: 'unknown', label: '结果未知' },
] as const;
type Outcome = (typeof outcomes)[number]['value'];

/** 用本地请求展示确认、锁定、成功重置和两类失败路径。 */
export default function WritePatternDemo() {
  const [outcome, setOutcome] = useState<Outcome>('success');
  const [attempts, setAttempts] = useState(0);
  const [writes, setWrites] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'writing'>('idle');
  const [message, setMessage] = useState('');
  const [last, setLast] = useState<{ amount: string; key: string }>();

  async function save(form: FormData, _request: RequestInit, key: string) {
    const entry = form.get('amount');
    const amount = typeof entry === 'string' ? entry : '';
    setAttempts((count) => count + 1);
    setLast({ amount, key });
    setPhase('writing');
    setMessage('提交中：输入、提交按钮和关闭入口联动锁定。');
    await new Promise((resolve) => setTimeout(resolve, 800));
    setPhase('idle');
    if (outcome === 'rejected') {
      setMessage('提交被拒绝：已保留输入并显示短提示，不会清空表单。');
      throw new ApiError(422, '示例：金额超过了可收余额', null);
    }
    if (outcome === 'unknown') {
      setMessage('结果未知：保留输入，并显示「刷新核对」，不能直接再次提交。');
      throw new ApiError(503, '', null);
    }
    setWrites((count) => count + 1);
    setMessage('成功：表单已重置，并刷新当前经营范围的查询。');
    return true;
  }

  return (
    <div className="pattern-capability-demo">
      <U.Segments
        label="下一次提交结果"
        items={outcomes}
        value={outcome}
        onChange={(value) => {
          setOutcome(value);
          setMessage('');
          setPhase('idle');
        }}
      />
      <div className="pattern-demo-grid">
        <div className="pattern-demo-stage">
          <B.OperatingAction
            key={outcome}
            id="guide-write"
            title="保存示例账单"
            confirm="确认保存这笔示例账单？"
            run={save}
          >
            <B.Amount defaultValue={2400} />
          </B.OperatingAction>
        </div>
        <aside className="pattern-demo-readout" aria-live="polite">
          <h3>提交结果</h3>
          <dl>
            <div>
              <dt>提交次数</dt>
              <dd>{attempts} 次</dd>
            </div>
            <div>
              <dt>保存成功</dt>
              <dd>{writes} 次</dd>
            </div>
            <div>
              <dt>当前状态</dt>
              <dd>{phase === 'writing' ? '提交中' : '等待操作'}</dd>
            </div>
            <div>
              <dt>请求 ID</dt>
              <dd className="pattern-demo-key">{last?.key ?? '提交后生成'}</dd>
            </div>
          </dl>
          <p role="status">
            {message || '选择要模拟的结果，点击「保存示例账单」，再确认保存。'}
          </p>
          {last && (
            <small>
              本次表单金额：{last.amount} 元。连续点击不会重复提交。
            </small>
          )}
          <small>
            选择「提交被拒绝」可查看失败原因，选择「结果未知」可尝试刷新核对。
          </small>
        </aside>
      </div>
    </div>
  );
}
