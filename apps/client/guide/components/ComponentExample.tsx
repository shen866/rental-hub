import { useState } from 'react';
import type { Entry } from './catalog';
import { Preview } from './Preview';
import { sourceFor } from './sources';
import { usageExample } from './examples';
import { patterns } from '../patterns/catalog';
import { SourceCode } from '../SourceCode';

/** 页面内直接操作示例，重置时只重新挂载示例区域。 */
export function ComponentExample({ entry }: { entry: Entry }) {
  const [version, reset] = useState(0);
  const { name, title, group, when, demo } = entry;
  const source = sourceFor(name);
  const example = usageExample(name);
  const related = patterns.filter((pattern) =>
    pattern.parts.some((part) => part.name === name),
  );
  return (
    <section id="detail" data-entry={name}>
      <a href="#overview">组件总览</a> / {group}
      <h1>
        {title} <small>{name}</small>
      </h1>
      <p id="intro">{when}</p>
      {related.length > 0 && (
        <p className="related-pattern">
          相关业务场景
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
      {name === 'Modal' && (
        <>
          <h2>使用说明</h2>
          <p>
            用「选择楼层」演示单选，选中楼层后关闭弹窗。需要用户确认时，用「确认操作」查看
            ConfirmationDialog 如何展示核对对象和操作按钮。
          </p>
        </>
      )}
      {name === 'Drawer' && (
        <>
          <h2>使用说明</h2>
          <p>
            「编辑房间」将保存按钮放在抽屉底部，通过表单 ID
            提交房间号。「筛选房源」在应用后保留选择，重新打开可继续调整。
          </p>
        </>
      )}
      <h2>交互示例</h2>
      <div className="doc-example">
        <div className="doc-example-head">
          <h3 className="doc-example-title">{example.title}</h3>
          <button
            id="reset"
            className="doc-example-reset"
            onClick={() => reset(version + 1)}
          >
            重置示例
          </button>
        </div>
        <div id="demo" className="doc-example-preview preview">
          <Preview key={version} group={demo} name={name} />
        </div>
        <div className="doc-example-code">
          <span className="doc-example-code-label">用法示例</span>
          <SourceCode code={example.code} label={name + ' 用法示例代码'} />
        </div>
      </div>
      <p className="origin">
        {source.tier} · {source.path}
      </p>
    </section>
  );
}
