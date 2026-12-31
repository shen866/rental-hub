import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SearchField, Segments, Grid, Card } from '@rental-hub/ui';
import { entries, findEntry, type Entry } from './components/catalog';
import { BusinessDemo } from './components/BusinessDemo';
import { PatternPreview } from './patterns/PatternPreview';
import { BusinessExample } from './components/BusinessExample';
import { patterns, findPattern } from './patterns/catalog';
import './patterns/patterns.css';
import './examples.css';

const PatternsPage = lazy(() => import('./patterns/PatternsPage'));
const topics: {
  id: string;
  title: string;
  description: string;
  keywords: string;
  demo?: Entry['name'];
}[] = [
  ...entries.map(({ name, title, when }) => ({
    id: name,
    demo: name,
    title,
    description: when,
    keywords:
      name === 'OperatingAction' ? 'Action 共享业务组件' : '共享业务组件',
  })),
  ...patterns.map(({ id, title, summary, parts, aliases }) => ({
    id,
    title,
    description: summary,
    keywords: [
      '组件组合',
      ...parts.map((part) => part.name),
      ...(aliases ?? []),
    ].join(' '),
  })),
];
const themes = [
  { value: 'auto', label: '自动' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

function Examples() {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  const [query, search] = useState('');
  const [theme, setTheme] = useState('auto');
  useEffect(() => {
    function navigate() {
      setHash(location.hash.slice(1));
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const entry = findEntry(hash);
  const pattern = findPattern(hash);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const results = topics.filter(({ id, title, description, keywords }) => {
    const text = [id, title, description, keywords].join(' ').toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  return (
    <div className="tw:mx-auto tw:max-w-6xl">
      <header className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-md tw:p-lg">
        <a href="#overview">
          {entry || pattern ? '返回经营示例' : '经营组件示例'}
        </a>
        <Segments
          label="外观"
          value={theme}
          onChange={setTheme}
          items={themes}
        />
      </header>
      {entry ? (
        <BusinessExample key={entry.name} entry={entry} />
      ) : pattern ? (
        <Suspense fallback={<p>正在加载组件组合…</p>}>
          <PatternsPage pattern={pattern} />
        </Suspense>
      ) : (
        <main className="tw:grid tw:gap-lg tw:p-lg">
          <h1>经营组件与组合</h1>
          <p>使用本地模拟数据，示例操作不会修改经营记录。</p>
          <SearchField
            aria-label="搜索经营示例"
            placeholder="搜索组件、组合或使用场景"
            value={query}
            onChange={search}
          />
          {results.length ? (
            <Grid>
              {results.map((item) => (
                <Card stack key={item.id} className="tw:relative tw:min-w-0">
                  <a
                    className="tw:flex tw:justify-between tw:after:absolute tw:after:inset-0"
                    href={'#' + item.id}
                  >
                    <strong>{item.title}</strong>
                    <small>{item.id}</small>
                  </a>
                  <p className="tw:text-secondary">{item.description}</p>
                  {item.demo && (
                    <div inert className="tw:overflow-hidden">
                      <PatternPreview>
                        <BusinessDemo name={item.demo} />
                      </PatternPreview>
                    </div>
                  )}
                </Card>
              ))}
            </Grid>
          ) : (
            <button onClick={() => search('')}>无匹配结果，清空搜索</button>
          )}
        </main>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Examples />);
