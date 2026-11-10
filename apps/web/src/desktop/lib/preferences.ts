/** 单人模式偏好：默认隐藏团队/角色入口，浏览器本地记忆，不进入服务端契约。 */
export const TEAM_MODE_STORAGE_KEY = 'rental-hub.teamMode';

export function readTeamMode(): boolean {
  try {
    return localStorage.getItem(TEAM_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeTeamMode(enabled: boolean): void {
  try {
    localStorage.setItem(TEAM_MODE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // 隐私模式禁用存储时静默降级：仅本次会话生效
  }
}
