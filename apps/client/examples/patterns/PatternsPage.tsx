import type { ComponentType } from 'react';
import { findEntry } from '../components/catalog';
import { sourceFor } from '../components/sources';
import type { Pattern } from './catalog';
import AccountingPatternDemo from './demos/AccountingPatternDemo';
import RoomPatternDemo from './demos/RoomPatternDemo';
import SummaryPatternDemo from './demos/SummaryPatternDemo';
import WritePatternDemo from './demos/WritePatternDemo';
import { PatternPreview } from './PatternPreview';
import { SourceCode } from '@rental-hub/ui/source-code';

const patternDemos: Record<string, ComponentType> = {
  'pattern-write': WritePatternDemo,
  'pattern-summary': SummaryPatternDemo,
  'pattern-room': RoomPatternDemo,
  'pattern-accounting': AccountingPatternDemo,
};

/** 展示组件分工、交互示例和实现位置。 */
export default function PatternsPage({ pattern }: { pattern: Pattern }) {
  const Demo = patternDemos[pattern.id];
  return (
    <div id="patterns" data-pattern={pattern.id}>
      <main id="pattern-content">
        <header className="pattern-header">
          <p className="pattern-kicker">组件组合</p>
          <h1>{pattern.title}</h1>
          <p>{pattern.summary}</p>
        </header>
        <section className="pattern-section">
          <h2>组件分工</h2>
          <ul className="pattern-capabilities">
            {pattern.capabilities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <section className="pattern-section">
          <h2>交互示例</h2>
          <p>示例使用模拟数据，可以放心尝试，不会修改真实业务数据。</p>
          <div className="pattern-sandbox">
            <PatternPreview key={pattern.id}>
              <Demo />
            </PatternPreview>
          </div>
        </section>
        <section className="pattern-section">
          <h2>适用场景</h2>
          <ul>
            {pattern.when.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <section className="pattern-section">
          <h2>注意事项</h2>
          <ul>
            {pattern.rules.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <section className="pattern-section">
          <h2>实现索引</h2>
          <p>
            索引包含公共组件和示例依赖的内部片段。复用时请从公共入口导入组件。
          </p>
          <ul className="pattern-parts">
            {pattern.parts.map((item) => {
              const entry = findEntry(item.name);
              const source = sourceFor(item.name);
              return (
                <li className="pattern-part" key={item.name}>
                  <div>
                    <strong>{item.name}</strong>
                    <p>{item.role}</p>
                    <small>
                      {source.tier} · {source.path}
                    </small>
                    {entry && <a href={'#' + entry.name}>组件说明</a>}
                  </div>
                  {source.code && (
                    <div className="pattern-part-source">
                      <strong>源码与用法</strong>
                      <SourceCode code={source.code} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </main>
    </div>
  );
}
