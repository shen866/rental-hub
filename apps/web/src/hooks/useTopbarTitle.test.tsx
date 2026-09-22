import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  TopbarTitleProvider,
  useTopbarTitle,
  useTopbarTitleValue,
} from './useTopbarTitle';

function Publisher({ title }: { title: string }) {
  useTopbarTitle(title);
  return null;
}

function Display() {
  const title = useTopbarTitleValue();
  return <span data-testid="title">{title ?? 'fallback'}</span>;
}

describe('useTopbarTitle', () => {
  it('页面发布的标题会同步到顶栏', () => {
    render(
      <TopbarTitleProvider>
        <Display />
        <Publisher title="租客管理" />
      </TopbarTitleProvider>,
    );

    expect(screen.getByTestId('title')).toHaveTextContent('租客管理');
  });

  it('未发布标题时回退为占位值', () => {
    render(
      <TopbarTitleProvider>
        <Display />
      </TopbarTitleProvider>,
    );

    expect(screen.getByTestId('title')).toHaveTextContent('fallback');
  });

  it('标题更新时顶栏随之更新，卸载后清除', () => {
    const { rerender } = render(
      <TopbarTitleProvider>
        <Display />
        <Publisher title="账单 · 收款" />
      </TopbarTitleProvider>,
    );
    expect(screen.getByTestId('title')).toHaveTextContent('账单 · 收款');

    rerender(
      <TopbarTitleProvider>
        <Display />
        <Publisher title="收支流水" />
      </TopbarTitleProvider>,
    );
    expect(screen.getByTestId('title')).toHaveTextContent('收支流水');

    rerender(
      <TopbarTitleProvider>
        <Display />
      </TopbarTitleProvider>,
    );
    expect(screen.getByTestId('title')).toHaveTextContent('fallback');
  });

  it('无 Provider 时调用不报错', () => {
    expect(() => render(<Publisher title="孤立页面" />)).not.toThrow();
  });
});
