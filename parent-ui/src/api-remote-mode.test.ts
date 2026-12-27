import assert from 'node:assert/strict';
import { isRemoteRelayMode, pollInterval } from './lib/remote-poll.ts';

const originalWindow = globalThis.window;

try {
  // 1. 普通浏览器与局域网模式保持原轮询频率
  (globalThis as any).window = {};
  assert.equal(isRemoteRelayMode(), false);
  assert.equal(pollInterval(5000, 25000), 5000);

  (globalThis as any).window = { StudyOnTVParent: { getSavedToken: () => 'lan_session_token' } };
  assert.equal(isRemoteRelayMode(), false);
  assert.equal(pollInterval(5000, 25000), 5000);

  // 2. 家长端远程中继端到端模式切换为低频兜底轮询
  (globalThis as any).window = { StudyOnTVParent: { getSavedToken: () => 'sotv_remote_e2e' } };
  assert.equal(isRemoteRelayMode(), true);
  assert.equal(pollInterval(5000, 25000), 25000);
  assert.equal(pollInterval(15000, 60000), 60000);
} finally {
  if (originalWindow === undefined) {
    delete (globalThis as any).window;
  } else {
    (globalThis as any).window = originalWindow;
  }
}

console.log('api-remote-mode tests passed');
