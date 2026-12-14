/** 仅上报构建资源位置，不发送异常文本、页面地址、表单内容或原始堆栈。 */
function report(
  kind: 'error' | 'rejection' | 'resource',
  source: string,
  line = 0,
  column = 0,
) {
  if (!import.meta.env.PROD || !navigator.sendBeacon || remaining <= 0) return;
  const file =
    source.match(/\/assets\/([\w.-]+\.(?:js|css))(?:$|[?:])/)?.[1] ?? 'unknown';
  remaining--;
  navigator.sendBeacon(`/client-errors/${kind}/${file}/${line}/${column}`);
}
let remaining = 10;
window.addEventListener(
  'error',
  (event: Event) => {
    if (event instanceof ErrorEvent)
      report('error', event.filename || '', event.lineno, event.colno);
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
          .match(/\/assets\/[\w.-]+\.js:(\d+):(\d+)/)
      : null;
  report(
    'rejection',
    frame?.[0] ?? '',
    Number(frame?.[1] ?? 0),
    Number(frame?.[2] ?? 0),
  );
});
