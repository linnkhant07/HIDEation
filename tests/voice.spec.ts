import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function observeAudio(page: Page) {
  await page.addInitScript(() => {
    // Feed a deterministic tone into the real WebRTC transport without a physical microphone.
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const destination = context.createMediaStreamDestination();
      gain.gain.value = 0.1;
      oscillator.connect(gain).connect(destination);
      oscillator.start();
      await context.resume();
      return destination.stream;
    };
    const connections: RTCPeerConnection[] = [];
    Object.assign(window, { hopVoiceConnections: connections });
    const Original = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Original {
      constructor(configuration?: RTCConfiguration) {
        super(configuration);
        connections.push(this);
      }
    };
  });
}

async function receivedAudio(page: Page) {
  return page.evaluate(async () => {
    const { hopVoiceConnections } = window as Window & { hopVoiceConnections?: RTCPeerConnection[] };
    for (const pc of hopVoiceConnections ?? []) {
      if (pc.connectionState !== 'connected') continue;
      const reports = await pc.getStats();
      if (Array.from(reports.values()).some(report => report.type === 'inbound-rtp' && report.kind === 'audio' &&
        report.packetsReceived > 0 && report.totalAudioEnergy > 0)) return true;
    }
    return false;
  });
}

test('exchanges microphone audio, drops distant peers, and resumes the same room after reload', async ({ browser, page }) => {
  test.setTimeout(70_000);
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  try {
    const guest = await other.newPage();
    await Promise.all([observeAudio(page), observeAudio(guest)]);
    await page.goto('/');
    await page.getByRole('button', { name: 'Create private room' }).click();
    const room = page.getByTestId('room-code');
    await expect(room).toHaveText(/^[A-F0-9]{10}$/);
    const code = (await room.textContent())!;
    await guest.goto('/');
    await guest.getByLabel('Room code').fill(code);
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(guest.getByTestId('room-code')).toHaveText(code);

    for (const client of [page, guest]) {
      await client.bringToFront();
      await client.getByRole('button', { name: 'Join voice' }).click();
      await expect(client.getByRole('button', { name: 'Mute mic' })).toBeVisible();
    }
    for (const client of [page, guest]) {
      await expect(client.getByTestId('voice-peers')).toHaveText('1 voice peer', { timeout: 10_000 });
      await expect.poll(() => receivedAudio(client), { timeout: 10_000 }).toBe(true);
    }

    await guest.bringToFront();
    await guest.getByRole('button', { name: 'Diagnostics' }).click();
    const position = guest.getByTestId('server-position');
    const x = async () => Number((await position.textContent())?.split(',')[0]);
    await guest.keyboard.down('KeyD');
    try {
      await expect.poll(x, { timeout: 8_000, intervals: [75] }).toBeGreaterThan(4.5);
    } finally {
      await guest.keyboard.up('KeyD');
    }
    await expect(page.getByTestId('voice-peers')).toHaveText('0 voice peers');
    await expect(guest.getByTestId('voice-peers')).toHaveText('0 voice peers');
    await expect.poll(() => receivedAudio(page)).toBe(false);
    const before = await x();
    await guest.reload();
    await expect(guest.getByTestId('room-code')).toHaveText(code, { timeout: 10_000 });
    await guest.getByRole('button', { name: 'Diagnostics' }).click();
    await expect.poll(x).toBeGreaterThan(before - 0.5);
    await expect(page.getByRole('button', { name: 'Players 2 of 6' })).toBeVisible();
  } finally {
    await other.close();
  }
});
