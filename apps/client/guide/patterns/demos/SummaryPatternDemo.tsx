import { useState } from 'react';
import * as B from '../../../src/components/business';
import * as U from '../../../src/components/ui';

/** 展示摘要本身只读，以及查看自动开抽屉、编辑只上报意图的边界。 */
export default function SummaryPatternDemo() {
  const notify = U.useSuccess();
  const [editHint, setEditHint] = useState(
    '点右上角「查看租约」会自动打开只读抽屉；「编辑租约」由业务页接管表单。',
  );
  return (
    <div className="pattern-capability-demo">
      <div className="pattern-summary-demo-grid">
        <section className="pattern-demo-panel">
          <h3>对象详情摘要</h3>
          <B.DetailSummary
            kind="lease"
            icon="File"
            title="陈默 · 301"
            description="2026-01-01 至 2026-12-31 · 合同 K-0042"
            tag={<U.Tag tone="success">履约中</U.Tag>}
            actions={
              <B.SummaryActions
                name="租约"
                view={
                  <div>
                    <U.Info label="房间">青禾公寓 · 301</U.Info>
                    <U.Info label="租客">陈默</U.Info>
                    <U.Info label="月租金">¥2,400.00</U.Info>
                    <U.Info label="租期">2026-01-01 至 2026-12-31</U.Info>
                  </div>
                }
                edit={() => {
                  setEditHint(
                    '编辑入口已上报；表单、保存和刷新由租约页面负责。',
                  );
                  notify('已触发编辑租约入口');
                }}
              />
            }
          >
            <B.LeaseAmounts monthlyRent="¥2,400.00" deposit="¥2,400.00" />
          </B.DetailSummary>
          <p role="status" className="pattern-demo-status">
            {editHint}
          </p>
          <small>
            待收金额未传入时显示「—」：摘要只展示业务已授权的数据，不推断金额。
          </small>
        </section>
        <section className="pattern-demo-panel pattern-demo-brief">
          <h3>经营概览摘要</h3>
          <B.Brief title="本月收款" detail="青禾公寓" tone="fin">
            <strong>¥24,000.00</strong>
          </B.Brief>
          <small>Brief 只保留本期强调色和指标插槽；不混入对象详情摘要。</small>
        </section>
      </div>
    </div>
  );
}
