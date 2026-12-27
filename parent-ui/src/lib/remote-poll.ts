/** 检测当前是否运行在家长端远程中继隧道 WebView 内（通过端到端固定占位令牌识别）。 */
export function isRemoteRelayMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const bridge = (window as unknown as { StudyOnTVParent?: { getSavedToken?: () => string } }).StudyOnTVParent;
    return bridge?.getSavedToken?.() === 'sotv_remote_e2e';
  } catch {
    return false;
  }
}

/** 远程模式下自动拉长后台轮询周期，结合设备端事件推送既省中继流量又保持秒级同步。 */
export function pollInterval(lanMs: number, remoteMs: number): number {
  return isRemoteRelayMode() ? remoteMs : lanMs;
}
