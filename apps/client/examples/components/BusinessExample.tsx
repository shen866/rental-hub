import { useState } from 'react';
import { SourceCode } from '@rental-hub/ui/source-code';
import { Button } from '@rental-hub/ui';
import { patterns } from '../patterns/catalog';
import { PatternPreview } from '../patterns/PatternPreview';
import { BusinessDemo } from './BusinessDemo';
import { examples } from './examples';
import { sourceFor } from './sources';
import type { Entry } from './catalog';
export function BusinessExample({ entry }: { entry: Entry }) {
  const [version, reset] = useState(0);
  const { name, title, when } = entry;
  const source = sourceFor(name);
  const example = examples[name];
  const related = patterns.filter((pattern) =>
    pattern.parts.some((part) => part.name === name),
  );
  return (
    <main id="pattern-content" data-entry={name}>
      <h1>
        {title} · {name}
      </h1>
      <p>{when}</p>
      {related.length > 0 && (
        <p className="related-pattern">
          相关组件组合
          {related.map((pattern) => (
            <a key={pattern.id} href={'#' + pattern.id}>
              {pattern.title}
            </a>
          ))}
        </p>
      )}
      {name === 'OperatingAction' && (
        <>
          <h2>使用说明</h2>
          <p>
            传入公寓 ID、表单字段和提交函数 run。设置 confirm
            后，用户确认才会提交。run
            接收表单快照、请求配置和幂等标识，调用接口时应传递这些参数。
          </p>
          <p>
            确认和提交期间表单会锁定。请求失败时保留输入，成功后刷新数据并重置表单。示例使用模拟请求，可以修改金额后分别尝试取消和确认。
          </p>
        </>
      )}

      <section className="pattern-section">
        <h2>{example.title}</h2>
        <div className="pattern-sandbox">
          <PatternPreview key={version}>
            <BusinessDemo name={name} />
          </PatternPreview>
        </div>
        <Button appearance="soft" onClick={() => reset(version + 1)}>
          重置示例
        </Button>
        <SourceCode code={example.code} label={name + ' 用法示例代码'} />
        <details>
          <summary>组件源码 · {source.path}</summary>
          <SourceCode code={source.code} />
        </details>
      </section>
    </main>
  );
}
