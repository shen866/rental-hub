import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { chapters, radii, spaces, typeScale, type Sample } from './catalog';
import { SpecSample } from './SpecSample';
import type { Tokens } from './useTokens';
/** 搜索范围包含规范说明、示例文案和当前主题的变量值。 */
function keywords(sample: Sample, tokens: Tokens) {
  const describe = (key: string) => '--' + key + ' ' + tokens[key];
  if ('rows' in sample)
    return sample.rows
      .map((r) => r.label + ' ' + r.keys.map(describe).join(' '))
      .join(' ');
  if (sample.kind === 'icons')
    return sample.items.map((icon) => icon.label + ' ' + icon.name).join(' ');
  if ('items' in sample)
    return sample.items
      .map(([key, label]) => label + ' ' + describe(key))
      .join(' ');
  if (sample.kind === 'type')
    return typeScale
      .map(([key, label, text]) => [describe(key), label, text].join(' '))
      .join(' ');
  if (sample.kind === 'spacing')
    return [
      ...spaces.map(describe),
      ...radii.map(([key, label]) => describe(key) + ' ' + label),
    ].join(' ');
  return '';
}

/** 目录与正文使用同一组可见章节，搜索时保留各色板选中的变量。 */
export default function LanguagePage({ tokens }: { tokens: Tokens }) {
  const [query, search] = useState('');
  const [active, highlight] = useState('');
  const nav = useRef<HTMLElement>(null);

  const groups = useMemo(
    () =>
      chapters.map((chapter) => {
        const specs = chapter.specs.map((spec) => ({
          ...spec,
          visible: [
            chapter.title,
            spec.title,
            spec.usage,
            spec.hint,
            keywords(spec.sample, tokens),
          ]
            .join(' ')
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        }));
        return {
          ...chapter,
          specs,
          visible: specs.some((spec) => spec.visible),
        };
      }),
    [query, tokens],
  );
  useLayoutEffect(() => {
    const id = location.hash.slice(1);
    if (!/^part\d+$/.test(id)) return;
    const target = document.getElementById(id);
    if (target) target.scrollIntoView();
    else history.replaceState(null, '', location.pathname + location.search);
  }, []);
  useLayoutEffect(() => {
    const visible = groups
      .filter((group) => group.visible)
      .map((group) => document.getElementById(group.id));
    function update() {
      const boundary = Math.max(136, innerHeight * 0.25);
      const current =
        visible.findLast(
          (node) => node.getBoundingClientRect().top <= boundary,
        ) ?? visible[0];
      highlight(current?.id ?? '');
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [groups]);
  useLayoutEffect(() => {
    const link =
      nav.current?.querySelector<HTMLAnchorElement>('a[aria-current]');
    if (link) nav.current.scrollLeft = link.offsetLeft - 20;
  }, [active]);
  return (
    <div id="book">
      <main id="pages">
        <div id="intro">
          <div>
            <h1>设计系统</h1>
            <p>RentalHub 的色彩、排版与空间规范</p>
          </div>
        </div>
        <input
          id="find"
          type="search"
          placeholder="搜索设计规范"
          aria-label="搜索设计规范"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            window.scrollTo(0, 0);
          }}
        />
        <nav id="chapters" ref={nav} aria-label="设计语言目录">
          {groups.map((g) => (
            <a
              key={g.id}
              href={'#' + g.id}
              hidden={!g.visible}
              aria-current={active === g.id ? 'location' : undefined}
            >
              <span>{g.number}</span>
              {g.title}
            </a>
          ))}
        </nav>
        <div id="catalog">
          {groups.map((g) => (
            <section
              className="chapter"
              key={g.id}
              id={g.id}
              hidden={!g.visible}
            >
              <h2>
                <span>{g.number}</span>
                {g.title}
              </h2>
              {g.specs.map((spec) => (
                <article
                  key={spec.title}
                  hidden={!spec.visible}
                  className="spec"
                >
                  <div className="desc">
                    <h3>{spec.title}</h3>
                    <p>{spec.usage}</p>
                    <small>{spec.hint}</small>
                  </div>
                  <div className="sample">
                    <SpecSample sample={spec.sample} tokens={tokens} />
                  </div>
                </article>
              ))}
            </section>
          ))}
        </div>
        <p id="nothing" hidden={groups.some((g) => g.visible)}>
          没有匹配的规范，请尝试其他关键词。
        </p>
      </main>
    </div>
  );
}
