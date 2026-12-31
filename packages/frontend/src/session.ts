/** 两端共享账号，同一标签页的经营选择和助手记录只属于当前登录。 */
export function clearAccountState() {
  for (const key of Object.keys(sessionStorage)) {
    if (
      ['directory-admin:', 'assistant:', 'operating-selection:'].some(
        (prefix) => key.startsWith(prefix),
      )
    )
      sessionStorage.removeItem(key);
  }
}

/** 另一标签换号、退出或清空存储时，销毁当前应用的缓存和表单。 */
export function watchAccount() {
  window.addEventListener('storage', (event) => {
    if (
      event.storageArea !== localStorage ||
      (event.key !== null && event.key !== 'token')
    )
      return;
    clearAccountState();
    location.reload();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
}
