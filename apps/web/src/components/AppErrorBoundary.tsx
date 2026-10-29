import { Button, ErrorBlock } from 'antd-mobile';
import { Component, type ReactNode } from 'react';

/** 将页面运行时错误转为可恢复的错误态，避免整个应用空白。 */
export default class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  /** 渲染正常子树或可重试的错误说明。 */
  render() {
    if (this.state.error)
      return (
        <div className="page">
          <ErrorBlock
            status="default"
            title="页面暂时无法显示"
            description={this.state.error.message}
          >
            <Button
              color="primary"
              onClick={() => this.setState({ error: null })}
            >
              重试
            </Button>
          </ErrorBlock>
        </div>
      );
    return this.props.children;
  }
}
