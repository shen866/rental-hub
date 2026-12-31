import { useEffect, useRef, useState } from 'react';
import { componentCount, sections, findEntry } from './catalog';
import { ComponentCard } from './ComponentCard';
import { ComponentExample } from './ComponentExample';

/** 目录与卡片共享筛选结果，保留旧组件书签和浏览器前进、后退行为。 */
export default function ComponentsPage({ hash }: { hash: string }) {
  const input = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const entry = findEntry(hash);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const groups = sections
    .map((section) => ({
      ...section,
      rows: section.rows.filter((row) =>
        terms.every((term) => row.keywords.includes(term)),
      ),
    }))
    .filter((section) => section.rows.length);
  const total = groups.reduce((sum, g) => sum + g.rows.length, 0);

  function search(text: string) {
    setQuery(text);

    window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (entry) setQuery('');
    if (hash.startsWith('category-'))
      document.getElementById(hash)?.scrollIntoView();
  }, [hash, entry]);
  useEffect(() => {
    function focusSearch(e: KeyboardEvent) {
      if (e.key === '/' && !entry && document.activeElement !== input.current) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, [entry]);
  return (
    <div id="guide">
      <main id="overview">
        {entry ? (
          <ComponentExample key={entry.name} entry={entry} />
        ) : (
          <>
            <h1>组件总览</h1>
            <p id="intro">
              RentalHub 提供 {componentCount}{' '}
              个通用组件。点击卡片查看使用说明和交互示例。
            </p>
            <p className="origin">
              运行 <code>pnpm dev:examples</code> 后可打开
              <a
                href={
                  'http://localhost:5181/#' +
                  (hash.startsWith('category-')
                    ? 'overview'
                    : encodeURIComponent(hash))
                }
              >
                经营组件与组合示例
              </a>
              。
            </p>
            <div className="search">
              <input
                ref={input}
                id="query"
                type="search"
                autoComplete="off"
                placeholder="搜索组件"
                aria-label="搜索组件或使用场景"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="7" />
                <path d="m15 15 6 6" />
              </svg>
            </div>
            {!total && (
              <button id="clear" onClick={() => search('')}>
                无匹配结果，清空搜索
              </button>
            )}
            <p id="result" role="status">
              {query.trim() ? '找到 ' + total + ' 个组件' : ''}
            </p>
            <div id="groups">
              {groups.map(({ id, group, rows }) => (
                <section key={id} id={id}>
                  <h2>
                    {group}
                    <span>{rows.length}</span>
                  </h2>
                  <div className="grid">
                    {rows.map((row) => (
                      <ComponentCard key={row.name} entry={row} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
