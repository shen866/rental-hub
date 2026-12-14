export function isConnectionTimeout(error: unknown) {
  return (
    error instanceof Error &&
    (error.message === 'timeout exceeded when trying to connect' ||
      error.message === 'Connection terminated due to connection timeout')
  );
}

/** 仅保留错误类别、驱动代码和源码位置。消息、SQL、参数和堆栈首行可能包含个人信息。 */
export function diagnostic(error: unknown) {
  if (!(error instanceof Error)) return 'unknown';
  if (isConnectionTimeout(error)) return 'DB_CONNECTION_TIMEOUT';
  const code =
    'code' in error &&
    typeof error.code === 'string' &&
    /^(?:[0-9A-Z]{5}|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EPIPE)$/.test(
      error.code,
    )
      ? error.code
      : '';
  const frames = (error.stack ?? '').split('\n').flatMap((line) => {
    const match = /^\s+at .*\/([\w.-]+\.[jt]s:\d+:\d+)\)?$/.exec(line);
    return match ? [match[1]] : [];
  });
  return [error.constructor.name, code, ...frames.slice(0, 5)]
    .filter(Boolean)
    .join(' ');
}
