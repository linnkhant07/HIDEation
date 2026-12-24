import { expect, test } from '@playwright/test';
import { joinRoom, makeRoom, practiceCode } from './menu.js';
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

// Whether audio arrived over the last moment. Links stay up out of range, sending silence, so this measures new energy.
async function receivedAudio(page: Page) {
  return page.evaluate(async () => {
    const { hopVoiceConnections } = window as Window & { hopVoiceConnections?: RTCPeerConnection[] };
    const energy = async () => {
      let total = 0;
      for (const pc of hopVoiceConnections ?? []) {
        if (pc.connectionState !== 'connected') continue;
        for (const report of (await pc.getStats()).values()) {
          if (report.type === 'inbound-rtp' && report.kind === 'audio') total += report.totalAudioEnergy ?? 0;
        }
      }
      return total;
    };
    const before = await energy();
    await new Promise(resolve => setTimeout(resolve, 1000));
    return await energy() - before > 1e-6;
  });
}

test('exchanges microphone audio, drops distant peers, and resumes the same room after reload', async ({ browser, page }) => {
  test.setTimeout(70_000);
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  try {
    const guest = await other.newPage();
    await Promise.all([observeAudio(page), observeAudio(guest)]);
    await page.goto('/');
    await makeRoom(page);
    const code = await practiceCode(page);
    await guest.goto('/');
    await joinRoom(guest, code);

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
    expect(await practiceCode(guest)).toBe(code);
    await guest.getByRole('button', { name: 'Diagnostics' }).click();
    await expect.poll(x).toBeGreaterThan(before - 0.5);
    await expect(page.getByRole('button', { name: 'Players 2 of 6' })).toBeVisible();
  } finally {
    await other.close();
  }
});
