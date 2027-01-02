import { build } from 'vite';
/** 内存构建独立组件用例，不连接 API 或写入生产构建目录。 */
export async function fixture(input = 'test/ModalFixture.tsx') {
  const { output } = await build({
    base: '/',
    logLevel: 'error',
    build: {
      write: false,
      rolldownOptions: { input },
    },
  });
  const files = new Map(output.map((asset) => ['/' + asset.fileName, asset]));
  const entry = output.find((a) => a.isEntry);
  const css = output.find((a) => a.fileName.endsWith('.css'));
  return (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/${css.fileName}"><div id="root"></div><script type="module" src="/${entry.fileName}"></script>`,
      });
    const asset = files.get(path);
    return asset
      ? route.fulfill({
          contentType: asset.type === 'chunk' ? 'text/javascript' : 'text/css',
          body: asset.code ?? asset.source,
        })
      : route.abort();
  };
}
