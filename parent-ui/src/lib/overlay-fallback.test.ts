import assert from 'node:assert/strict';
import test from 'node:test';
import { isOverlayFallbackMode, shouldExitOverlayAdminOnBack } from './overlay-fallback.ts';

test('isOverlayFallbackMode only activates on explicit overlay_fallback=1 query', () => {
  assert.equal(isOverlayFallbackMode('?overlay_fallback=1'), true);
  assert.equal(isOverlayFallbackMode('?a=1&overlay_fallback=1'), true);
  assert.equal(isOverlayFallbackMode('?overlay_fallback=0'), false);
  assert.equal(isOverlayFallbackMode(''), false);
});

test('shouldExitOverlayAdminOnBack exits at root admin route and steps back on sub-routes', () => {
  assert.equal(shouldExitOverlayAdminOnBack('/admin/', '', 1), true);
  assert.equal(shouldExitOverlayAdminOnBack('/admin/', '#/remote', 2), true);
  assert.equal(shouldExitOverlayAdminOnBack('/admin/', '#/settings', 2), false);
  assert.equal(shouldExitOverlayAdminOnBack('/admin/', '', 3), false);
});
