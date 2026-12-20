import { Independent } from './examples/Independent';
import { useEffect, useState } from 'react';
import { catalog } from './examples/catalog';
import { Sample } from './examples/Sample';
import { Segments } from './ui/Controls';
import { logo } from './ui/Icon';
import './examples/examples.css';

import reference from '../../design/RentalHub-Design.html?raw';
/** 开发预览只读取离线规范的目录数据，不执行示例脚本。 */
function catalogRows(name: string) {
  const raw = reference.split('const ' + name + '=')[1].split('\nconst ')[0];
  return JSON.parse(raw) as string[][];
}
const units = catalogRows('unitsCatalog');
const recipes = catalogRows('recipesCatalog');
const common = units.filter((row) => !row[5]);
const entries = [
  ...catalog,
  ...units.map(([family, title, parts, , usage]) => [
    title,
    usage,
    family + ' · ' + parts,
  ]),
  ...recipes.map(([group, title, , rule]) => [title, rule, group]),
];
/** 清单引用可运行示例，页面组装引用组件组。同名项按所属章节定位。 */
function dependencies(id: number) {
  const i = id - catalog.length;
  const unit = units[i];
  const refs = unit
    ? [unit[3], ...(unit[5]?.split(' ') ?? [])]
    : recipes[i - units.length][2].split(' ');
  return refs.map((title, index) => ({
    title,
    target:
      unit && index === 0
        ? catalog.findIndex((row) => row[0] === title)
        : catalog.length + units.findIndex((row) => row[1] === title),
  }));
}
const chapters = [
  '色彩系统',
  '基础样式',
  '按钮与状态',
  '导航与切换',
  '输入与选择',
  '卡片与列表',
  '房源与日历',
  '弹层与反馈',
  '滚动与吸顶',
  '业务控件',
  '通用组件清单',
  '业务控件清单',
  '页面组装',
];
const starts = [
  0,
  12,
  21,
  26,
  29,
  36,
  45,
  47,
  53,
  57,
  catalog.length,
  catalog.length + common.length,
  catalog.length + units.length,
  catalog.length + units.length + recipes.length,
];
const number = (i: number) => String(i + 1).padStart(2, '0');
/** 开发环境直接运行生产组件，所有演示状态仅存在于当前页面。 */
export default function Examples() {
  const [theme, change] = useState('自动');
  const [query, search] = useState('');
  const [active, setActive] = useState(0);
  useEffect(() => {
    const html = document.documentElement;
    if (theme === '自动') delete html.dataset.theme;
    else html.dataset.theme = theme === '深色' ? 'dark' : 'light';
    return () => {
      delete html.dataset.theme;
    };
  }, [theme]);
  const sections = chapters
    .map((title, i) => ({
      title,
      i,
      items: entries
        .map(([name, usage, states], id) => ({ name, usage, states, id }))
        .slice(starts[i], starts[i + 1])
        .filter((item) =>
          (title + item.name + item.usage + item.states).includes(query.trim()),
        ),
    }))
    .filter((group) => group.items.length);
  return (
    <div id="book">
      <aside id="rail">
        <b id="wordmark">{logo}RentalHub</b>
        <input
          type="search"
          placeholder="搜索组件"
          aria-label="搜索组件"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            window.scrollTo(0, 0);
          }}
        />
        <div id="chapters" role="navigation" aria-label="组件目录">
          {sections.map(({ title, i }) => (
            <a
              key={title}
              aria-current={active === i ? 'location' : undefined}
              href={'#part' + i}
              onClick={() => setActive(i)}
            >
              <span>{number(i)}</span>
              {title}
            </a>
          ))}
        </div>
      </aside>
      <div id="pages">
        <div id="intro">
          <div>
            <h1>设计规范</h1>
            <p>查看组件在不同场景下的表现。示例可直接操作，刷新后复原。</p>
          </div>
          <div id="themes">
            <Segments
              label="主题"
              items={['自动', '浅色', '深色']}
              value={theme}
              onChange={change}
            />
          </div>
        </div>
        {!sections.length && <p>没有匹配的组件，请尝试其他关键词。</p>}
        {sections.map(({ title, i, items }) => (
          <section className="chapter" id={'part' + i} key={i}>
            <h2>
              <span>{number(i)}</span>
              {title}
            </h2>
            {items.map(({ name, usage, states, id }) => (
              <article id={'spec' + id} className="spec" key={name}>
                <div className="desc">
                  <h3>{name}</h3>
                  <p>{usage}</p>
                  <small>{states}</small>
                </div>
                <div className="sample">
                  {id < catalog.length ? (
                    <Sample id={id} />
                  ) : (
                    <div className="card stack">
                      {(i === 10 || i === 11) && (
                        <small>
                          独立导出 ·{' '}
                          {i === 10 ? 'components/ui' : 'components/business'}
                          <br />
                          {units[id - catalog.length][2]}
                          {['迁入校验', '智能体会话'].includes(name) &&
                            ' · 仅界面，业务服务待接入'}
                        </small>
                      )}
                      <Independent name={name} />
                      {dependencies(id).map(({ title: d, target }) => (
                        <button
                          key={d}
                          className="link"
                          onClick={() => {
                            search('');
                            requestAnimationFrame(() =>
                              document
                                .getElementById('spec' + target)
                                ?.scrollIntoView({ block: 'center' }),
                            );
                          }}
                        >
                          {d} ›
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
