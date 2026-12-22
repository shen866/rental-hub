import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Brand } from './Brand';
import LanguagePage from './language/LanguagePage';
import { useTokens } from './language/useTokens';
import { findEntry, sections } from './components/catalog';
import { findPattern, patterns } from './patterns/catalog';
import '../src/global.css';
import './language/language.css';
import './components/react-guide.css';
import './site.css';

const ComponentsPage = lazy(() => import('./components/ComponentsPage'));
const PatternsPage = lazy(() => import('./patterns/PatternsPage'));
const links = [
  ['book', '设计系统'],
  ['overview', '组件总览'],
];
const themes = { auto: '自动', light: '浅色', dark: '深色' };

/** 章节与组件共用站点导航，主题在页面切换时保持不变。 */
function Guide() {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  const [theme, setTheme] = useState('auto');
  const tokens = useTokens(theme);
  const language = !hash || hash === 'book' || /^part\d+$/.test(hash);
  const entry = language ? undefined : findEntry(hash);
  const pattern = language ? undefined : findPattern(hash);
  const [expanded, setExpanded] = useState(false);
  const active = language ? 'book' : (pattern?.id ?? entry?.name ?? 'overview');
  useLayoutEffect(() => {
    document
      .querySelector('#directory [aria-current]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, expanded]);
  useLayoutEffect(() => {
    function navigate() {
      setHash(location.hash.slice(1));
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useLayoutEffect(() => {
    const title = language
      ? '设计系统'
      : (pattern?.title ?? entry?.title ?? '组件总览');
    document.title = title + ' · RentalHub 设计系统';
    if (!hash.startsWith('part') && !hash.startsWith('category-'))
      window.scrollTo(0, 0);
  }, [hash, language]);
  return (
    <div className="docs">
      <button
        className="toggleNav"
        aria-controls="sidebar"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? '× 关闭目录' : '☰ 文档目录'}
      </button>
      <aside id="sidebar" className={expanded ? 'expanded' : ''}>
        <a className="siteBrand" href="#book">
          <Brand />
        </a>
        <nav
          id="directory"
          aria-label="文档目录"
          onClick={(e) => {
            if (e.target instanceof Element && e.target.closest('a'))
              setExpanded(false);
          }}
        >
          {links.map(([id, title]) => (
            <a
              key={id}
              href={'#' + id}
              aria-current={id === active ? 'page' : undefined}
            >
              {title}
            </a>
          ))}
          {sections.map(({ id, group, rows }) => (
            <section key={id}>
              <h2>{group}</h2>
              {rows.map((row) => (
                <a
                  key={row.name}
                  href={'#' + row.name}
                  aria-current={active === row.name ? 'page' : undefined}
                >
                  {row.name}
                  <span>{row.title}</span>
                </a>
              ))}
            </section>
          ))}
          <section>
            <h2>业务场景</h2>
            {patterns.map((item) => (
              <a
                key={item.id}
                href={'#' + item.id}
                aria-current={active === item.id ? 'page' : undefined}
              >
                {item.title}
              </a>
            ))}
          </section>
        </nav>
        <div id="themes" role="group" aria-label="外观">
          {Object.entries(themes).map(([value, label]) => (
            <button
              key={value}
              data-theme={value}
              aria-pressed={theme === value}
              onClick={() => setTheme(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </aside>
      {language ? (
        <LanguagePage tokens={tokens} />
      ) : pattern ? (
        <Suspense fallback={<p>正在加载业务场景…</p>}>
          <PatternsPage pattern={pattern} />
        </Suspense>
      ) : (
        <Suspense fallback={<p>正在加载组件…</p>}>
          <ComponentsPage hash={hash} />
        </Suspense>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Guide />);
