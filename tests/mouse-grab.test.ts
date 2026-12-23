import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GRAB_RETRY_MS, createMouseGrab } from '../packages/client/src/mouse-grab.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

// A browser that can refuse to hand over the mouse, as Chrome does just after Escape.
function browser() {
  const page = { held: false, refuse: false, wanted: true, asked: 0 };
  const grab = createMouseGrab({
    held: () => page.held,
    wanted: () => page.wanted,
    request: async () => {
      page.asked++;
      if (page.refuse) throw new Error('refused');
      page.held = true;
      grab.changed();
    },
  });
  const escape = () => { page.held = false; grab.changed(); page.refuse = true; };
  return { page, grab, escape };
}

it('takes the mouse back after Escape, even when the first click comes too soon', async () => {
  const { page, grab, escape } = browser();
  expect(grab.click()).toBe(false);
  expect(page.held).toBe(true);
  expect(grab.click()).toBe(true);

  escape();
  expect(grab.click()).toBe(false);
  await vi.advanceTimersByTimeAsync(GRAB_RETRY_MS - 100);
  expect(page.held).toBe(false);
  page.refuse = false;
  await vi.advanceTimersByTimeAsync(200);
  expect(page.held).toBe(true);

  // If the second try is refused too, a later click still works and uses nothing.
  escape();
  grab.click();
  await vi.advanceTimersByTimeAsync(GRAB_RETRY_MS * 3);
  expect(page.held).toBe(false);
  page.refuse = false;
  expect(grab.click()).toBe(false);
  expect(page.held).toBe(true);
});

it('does not take the mouse later when the game no longer wants it', async () => {
  const { page, grab, escape } = browser();
  grab.click();
  for (const stop of [() => { page.wanted = false; }, () => { page.wanted = true; grab.cancel(); }]) {
    escape();
    grab.click();
    await vi.advanceTimersByTimeAsync(0);
    stop();
    page.refuse = false;
    await vi.advanceTimersByTimeAsync(GRAB_RETRY_MS * 2);
    expect(page.held).toBe(false);
    page.wanted = true;
    grab.click();
    expect(page.held).toBe(true);
  }
});

it('uses clicks directly where the browser never gives the mouse', async () => {
  const { page, grab } = browser();
  page.refuse = true;
  expect(grab.click()).toBe(false);
  await vi.advanceTimersByTimeAsync(0);
  expect(grab.click()).toBe(true);
  expect(createMouseGrab({ held: () => false, wanted: () => true }).click()).toBe(true);
});
