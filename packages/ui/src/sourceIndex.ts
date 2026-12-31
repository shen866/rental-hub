/** 文档使用构建时提供的源码。重名时显式报错，避免按遍历顺序展示其他组件。 */
export function sourceIndex(files: Record<string, string>) {
  const byName = new Map<string, { path: string; code: string }>();
  for (const [key, code] of Object.entries(files)) {
    const path = key.replace(/^(\.\.\/)+/, '');
    const name = path
      .split('/')
      .at(-1)
      .replace(/\.tsx$/, '');
    if (byName.has(name)) throw new Error('组件源码重名 ' + name);
    byName.set(name, { path, code });
  }
  return (name: string) => {
    const source = byName.get(name);
    if (!source) throw new Error('未找到组件源码 ' + name);
    return source;
  };
}
