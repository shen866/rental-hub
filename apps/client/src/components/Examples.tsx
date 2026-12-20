import { useState } from 'react';
import Drawer from './Drawer';
import Notice from './Notice';
import { money } from '../lib/money';

/** 仅在开发服务提供，用实际控件验证主题、焦点和反馈。 */
export default function Examples() {
  const [open, setOpen] = useState(false);
  return (
    <main className="stack inset">
      <h1>组件预览</h1>
      <section className="card stack">
        <label>
          挂牌月租
          <input type="number" placeholder={money(2400)} />
        </label>
        <button className="primary" onClick={() => setOpen(true)}>
          打开抽屉
        </button>
        <button disabled>提交中…</button>
      </section>
      <Notice message="暂无可查看的房间" />
      <Notice error={new Error()} retry={() => setOpen(true)} />
      {open && (
        <Drawer title="费用确认" onClose={() => setOpen(false)}>
          <strong>{money(2400)}</strong>
          <button className="primary" onClick={() => setOpen(false)}>
            完成
          </button>
        </Drawer>
      )}
    </main>
  );
}
