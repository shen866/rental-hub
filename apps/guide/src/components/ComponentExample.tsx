import { useState } from 'react';
import type { Entry } from './catalog';
import { Preview } from './Preview';
import { sourceFor } from './sources';
import { usageExample } from './examples';
import { SourceCode } from '@rental-hub/ui/source-code';

/** 页面内直接操作示例，重置时只重新挂载示例区域。 */
export function ComponentExample({ entry }: { entry: Entry }) {
  const [version, reset] = useState(0);
  const { name, title, group, when, demo } = entry;
  const source = sourceFor(name);
  const example = usageExample(name);
  return (
    <section id="detail" data-entry={name}>
      <a href="#overview">组件总览</a> / {group}
      <h1>
        {title} <small>{name}</small>
      </h1>
      <p id="intro">{when}</p>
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
            编辑示例通过表单 ID
            关联底部保存按钮与正文表单。筛选示例演示如何在重新打开抽屉时保留已应用的选择。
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
      <details>
        <summary>组件源码</summary>
        <SourceCode code={source.code} label={name + ' 组件源码'} />
      </details>
      <p className="origin">通用 UI · {source.path}</p>
    </section>
  );
}
