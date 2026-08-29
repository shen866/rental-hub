import { render, screen } from '@testing-library/react';
import MoneyText from './MoneyText';

describe('MoneyText', () => {
  it('null/undefined/NaN 渲染为占位符', () => {
    const { container, rerender } = render(<MoneyText value={null} />);
    expect(container.textContent).toBe('-');
    rerender(<MoneyText value={undefined} />);
    expect(container.textContent).toBe('-');
    rerender(<MoneyText value={Number.NaN} />);
    expect(container.textContent).toBe('-');
  });

  it('千分位 + 两位小数展示金额', () => {
    render(<MoneyText value={1234567.891} />);
    expect(screen.getByText('1,234,567.89')).toBeInTheDocument();
  });

  it('plusSign 时正数带 + 号，非正数不带', () => {
    const { container, rerender } = render(<MoneyText value={100} plusSign />);
    expect(container.textContent).toBe('+100.00');
    rerender(<MoneyText value={-100} plusSign />);
    expect(container.textContent).toBe('-100.00');
    rerender(<MoneyText value={0} plusSign />);
    expect(container.textContent).toBe('0.00');
  });

  it('tone 语义色与 strong 加粗映射到类名', () => {
    const { container } = render(
      <MoneyText value={1} tone="green" strong={false} />,
    );
    const span = container.querySelector('span');
    expect(span?.className).toContain('ux-money--green');
    expect(span?.className).not.toContain('ux-money--strong');
  });

  it('默认加粗且为中性色', () => {
    const { container } = render(<MoneyText value={1} />);
    const span = container.querySelector('span');
    expect(span?.className).toContain('ux-money--strong');
    expect(span?.className).not.toContain('ux-money--green');
    expect(span?.className).not.toContain('ux-money--red');
  });
});
