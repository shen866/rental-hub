import { useEffect, useState } from 'react';
import { catalog } from './examples/catalog';
import { Sample } from './examples/Sample';
import { Segments } from './ui/Controls';
import { logo } from './Icon';
import './examples/examples.css';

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
];
const starts = [0, 12, 21, 26, 29, 36, 45, 47, 53, 57, 61];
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
      items: catalog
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
              <article className="spec" key={name}>
                <div className="desc">
                  <h3>{name}</h3>
                  <p>{usage}</p>
                  <small>{states}</small>
                </div>
                <div className="sample">
                  <Sample id={id} />
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
