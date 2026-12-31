import { withBase } from '@rental-hub/api-client';
const maxReportsPerPage = 10;
let remaining = maxReportsPerPage;
const assets = new URL(import.meta.env.BASE_URL + 'assets/', location.origin)
  .href;

/** 仅允许本站构建资源的文件名进入日志，丢弃查询参数、片段和其他路径。 */
function assetName(source: string) {
  if (!source.startsWith(assets)) return 'unknown';
  const file = source.slice(assets.length).split(/[?#]/, 1)[0];
  return /^[\w.-]+\.(js|css)$/.test(file) ? file : 'unknown';
}

/** Nginx 只记录路径。上报失败时静默结束，避免触发新的未处理拒绝。 */
function report(
  kind: 'error' | 'resource' | 'rejection',
  source = '',
  line = 0,
  column = 0,
) {
  if (!remaining) return;
  remaining--;
  const path = `client-errors/${kind}/${assetName(source)}/${line}/${column}`;
  void fetch(withBase('/' + path), {
    method: 'POST',
    keepalive: true,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  }).catch(() => undefined);
}

if (import.meta.env.PROD) {
  window.addEventListener(
    'error',
    (event: Event) => {
      if (event instanceof ErrorEvent)
        report('error', event.filename, event.lineno, event.colno);
      else if (event.target instanceof HTMLScriptElement)
        report('resource', event.target.src);
      else if (event.target instanceof HTMLLinkElement)
        report('resource', event.target.href);
    },
    true,
  );
  window.addEventListener('unhandledrejection', (event) => {
    const frame =
      event.reason instanceof Error
        ? event.reason.stack
            ?.split('\n')
            .slice(1)
            .join('\n')
            .match(/(?:\s|@|\()(https?:\/\/[^\s()]+\.js):(\d+):(\d+)\)?$/m)
        : null;
    report(
      'rejection',
      frame?.[1],
      Number(frame?.[2] ?? 0),
      Number(frame?.[3] ?? 0),
    );
  });
}
