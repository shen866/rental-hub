import { Icon } from '../../src/components/ui/Icon';
import { radii, spaces, typeScale, type Sample } from './catalog';
import { ColorPanel } from './ColorPanel';
import type { Tokens } from './useTokens';

function foreground(hex = '') {
  const linear = (start: number) => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return linear(1) * 0.2126 + linear(3) * 0.7152 + linear(5) * 0.0722 > 0.179
    ? 'black'
    : 'white';
}

/** 设计示例使用客户端的变量和图标，色板及尺寸显示实际计算值。 */
export function SpecSample({
  sample,
  tokens,
}: {
  sample: Sample;
  tokens: Tokens;
}) {
  switch (sample.kind) {
    case 'roles':
    case 'palette':
    case 'charts':
      return <ColorPanel sample={sample} tokens={tokens} />;
    case 'colors':
    case 'shadows':
      return (
        <>
          <div className="swatches">
            {sample.items.map(([key, label]) => (
              <div
                key={key}
                className="swatch"
                style={{
                  background: 'var(--' + key + ')',
                  color: foreground(tokens[key]),
                }}
              >
                {label}
                <code data-color={key}>{tokens[key]}</code>
              </div>
            ))}
          </div>
          {sample.kind === 'shadows' && (
            <div className="shadeDemo">
              <div>
                <b>前景层</b>
                <p className="muted">通过遮罩与阴影区分层次</p>
              </div>
            </div>
          )}
        </>
      );
    case 'type':
      return (
        <div className="stage">
          {typeScale.map(([key, label, text, weight]) => (
            <div className="typeRow" key={key}>
              <small>
                {label} · <span data-size={key}>{tokens[key]}</span>
              </small>
              <span
                style={{ fontSize: 'var(--' + key + ')', fontWeight: weight }}
              >
                {text}
              </span>
            </div>
          ))}
        </div>
      );
    case 'money':
      return (
        <div className="stage">
          <div className="amounts">
            <b>本月收入</b>
            <span style={{ color: 'var(--income-fg)' }}>+¥12,560.00</span>
            <b>本月支出</b>
            <span style={{ color: 'var(--expense-fg)' }}>−¥860.50</span>
          </div>
        </div>
      );
    case 'spacing':
      return (
        <div className="stage">
          <div className="measure">
            {spaces.map((key) => (
              <span key={key}>
                <i style={{ width: 'var(--' + key + ')' }} />
                {tokens[key]}
              </span>
            ))}
          </div>
          <div className="stateSet">
            {radii.map(([key, label]) => (
              <div key={key}>
                <div
                  className="radiusSample"
                  style={{ borderRadius: 'var(--' + key + ')' }}
                />
                <small>
                  {label} {tokens[key]}
                </small>
              </div>
            ))}
          </div>
        </div>
      );
    case 'icons':
      return (
        <div className="stage">
          <div className="iconLibrary">
            {sample.items.map(({ name, label, size, tone }) => (
              <div key={name}>
                <span
                  style={{ color: tone ? 'var(--' + tone + ')' : undefined }}
                >
                  <Icon name={name} size={size} />
                </span>
                <small>{label}</small>
              </div>
            ))}
          </div>
        </div>
      );
    case 'hit':
      return (
        <div className="stage">
          <div className="stateSet">
            {[44, 48].map((size) => (
              <div key={size}>
                <div className="hit" style={{ width: size, height: size }}>
                  <Icon name="Home" size={18} />
                </div>
                <small>{size} px</small>
              </div>
            ))}
          </div>
        </div>
      );
    case 'motion':
      return (
        <div className="stage">
          <div className="rhythm" tabIndex={0}>
            悬停或用键盘聚焦，查看颜色变化
          </div>
        </div>
      );
  }
}
