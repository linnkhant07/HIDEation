import { expect, it } from 'vitest';
import { HUNT_FIXTURE, SIM_HZ, distance } from '@hop/shared';
import type { DepthNotice, DepthProfile, Power } from '@hop/shared';
import { HuntItem, HuntParticipant, HuntState } from '@hop/shared/hunt-state';
import { Player } from '@hop/shared/state';
import { HuntDepth } from '../packages/server/src/hunt-depth.js';
import { markWord, Puzzle } from '../packages/server/src/puzzles.js';

it('grades repeated letters and validates ordered puzzle moves without leaking solutions', () => {
  expect(markWord('SHEEP', 'EERIE')).toEqual(['present', 'present', 'absent', 'absent', 'absent']);
  const word = new Puzzle('word', 'word', 'proximity', () => 0);
  expect(word.view().board).toEqual({ game: 'word', guesses: [] });
  expect(word.move(2, { guess: 'CRANE' })).toBe(false);
  expect(word.move(1, { guess: 'crane' })).toBe(true);
  expect(word.view()).toMatchObject({ status: 'won', reward: 'proximity', ack: 1 });
  expect(word.move(1, { guess: 'CRANE' })).toBe(false);
  expect(word.move(2, { guess: 'CRANE' })).toBe(false);
});

it('keeps Minesweeper mines private, guarantees a safe first reveal, and requires every safe cell', () => {
  const mines = new Puzzle('mines', 'mines', undefined, () => 0);
  expect(mines.move(1, { cell: -1 })).toBe(false);
  expect(mines.move(1, { cell: 3, flag: true })).toBe(true);
  expect(mines.move(2, { cell: 3 })).toBe(false);
  expect(mines.move(2, { cell: 15 })).toBe(true);
  expect(mines.status).toBe('playing');
  expect(mines.view().board).not.toMatchObject({ cells: expect.arrayContaining(['mine']) });
  expect(mines.move(3, { cell: 3, flag: true })).toBe(true);
  for (let i = 3; i < 16 && mines.status === 'playing'; i++) {
    mines.move(mines.ack + 1, { cell: i });
  }
  expect(mines.view().status).toBe('won');
});

function rig() {
  const state = new HuntState();
  const messages = new Map<string, DepthNotice[]>();
  const profiles = new Map<string, DepthProfile>();
  for (const [id, x, z, team] of [['hider', 0, 0, 'hider'], ['mate', 0.4, 0, 'hider'], ['seeker', 0, 1, 'seeker']] as const) {
    const player = new Player();
    Object.assign(player, { name: id, x, z });
    state.players.set(id, player);
    const participant = new HuntParticipant();
    participant.team = team;
    state.round.participants.set(id, participant);
    messages.set(id, []);
  }
  let visible = true;
  const depth = new HuntDepth(state, HUNT_FIXTURE, (id, type, value) => {
    if (type === 'depth') profiles.set(id, value as DepthProfile);
    else messages.get(id)?.push(value as DepthNotice);
  }, (id, point, range) => {
    const from = state.players.get(id)!;
    return visible && distance({ x: from.x, y: from.y + 1, z: from.z }, point) <= range;
  }, () => {});
  for (const id of state.players.keys()) { depth.join(id); depth.sync(id); }
  state.round.phase = 'hunting';
  depth.reset();
  return { state, depth, profiles, messages, wall: () => { visible = false; } };
}

it('validates team and range, grants once per station, keeps tools private and enforces cooldowns', () => {
  const { state, depth, profiles, messages } = rig();
  const station = HUNT_FIXTURE.depth!.stations[0];
  expect(depth.canPuzzle('hider', station, 'snapshot')).toBe(false);
  expect(depth.canPuzzle('hider', station, 'proximity')).toBe(true);
  depth.grant('hider', station.id, 'proximity');
  depth.grant('hider', station.id, 'hint');
  expect(depth.canPuzzle('hider', station, 'hint')).toBe(false);
  expect(profiles.get('hider')?.tools.map(tool => tool.power)).toEqual(['proximity']);
  expect(profiles.get('seeker')?.tools).toEqual([]);

  depth.tick();
  depth.tick();
  expect(messages.get('hider')?.filter(message => /nearby/.test(message.text))).toHaveLength(1);
  expect(messages.get('mate')?.filter(message => /nearby/.test(message.text))).toHaveLength(0);
  state.players.get('seeker')!.y = 4;
  depth.tick();
  depth.tick();
  expect(messages.get('hider')?.filter(message => /nearby/.test(message.text))).toHaveLength(1);
  state.players.get('seeker')!.y = 0;
  depth.tick();
  expect(messages.get('hider')?.filter(message => /nearby/.test(message.text))).toHaveLength(2);

  function grant(id: string, power: Power) { depth.grant(id, `fixture-${power}`, power); }
  grant('hider', 'hint');
  grant('hider', 'stun');
  grant('hider', 'second-life');
  state.round.items.set(HUNT_FIXTURE.itemSpawns[0].id, new HuntItem());
  depth.use('hider', 'hint');
  expect(messages.get('hider')?.filter(message => message.pin)).toHaveLength(1);
  depth.use('hider', 'stun', 'seeker');
  expect(state.round.participants.get('seeker')?.stunnedUntilTick).toBe(0);
  state.round.tick += 3 * SIM_HZ;
  depth.use('hider', 'stun', 'seeker');
  expect(state.round.participants.get('seeker')?.stunnedUntilTick).toBe(state.round.tick + 2 * SIM_HZ);
  expect(depth.secondLife('hider')).toBe(true);
  expect(depth.secondLife('hider')).toBe(false);
  expect(messages.get('seeker')?.some(message => /second life/.test(message.text))).toBe(false);
});

it('keeps scan coordinates and radio peers private and gates capture attempts', () => {
  const { state, depth, profiles, messages, wall } = rig();
  depth.grant('seeker', 'scan', 'snapshot');
  depth.use('seeker', 'snapshot', 'hider');
  expect(messages.get('seeker')?.at(-1)?.pin?.position).toEqual({ x: 0, y: 0, z: 0 });
  expect(messages.get('hider')?.at(-1)).toMatchObject({ text: expect.stringContaining('revealed') });
  expect(messages.get('hider')?.at(-1)?.pin).toBeUndefined();
  expect(messages.get('mate')).toEqual([]);

  depth.grant('hider', 'radio-1', 'radio');
  depth.grant('mate', 'radio-2', 'radio');
  state.round.participants.get('mate')!.status = 'jailed';
  depth.publishAll();
  expect(profiles.get('hider')?.radioPeers).toEqual([{ id: 'mate', jailed: true }]);
  expect(profiles.get('seeker')?.radioPeers).toEqual([]);
  state.round.participants.get('mate')!.status = 'escaped';
  depth.publishAll();
  expect(profiles.get('hider')?.radioPeers).toEqual([]);

  // CCTV is no longer a remote tool: it is only reachable at a monitor (tests/cctv.test.ts).
  expect(profiles.get('seeker')).not.toHaveProperty('cameras');
  state.round.captureMode = 'name-tag';
  depth.publishAll();
  const code = profiles.get('seeker')?.codes.find(value => value.id === 'hider')?.code;
  expect(code).toMatch(/^\d{4}$/);
  expect(profiles.get('hider')?.codes).toEqual([]);
  expect(depth.captureAllowed('seeker', 'hider', 'name-tag', 'wrong')).toBe(false);
  expect(depth.captureAllowed('seeker', 'hider', 'name-tag', code)).toBe(false);
  state.round.tick += SIM_HZ;
  expect(depth.captureAllowed('seeker', 'hider', 'name-tag', code)).toBe(true);
  state.round.tick += SIM_HZ;
  state.players.get('seeker')!.yaw = Math.PI;
  expect(depth.captureAllowed('seeker', 'hider', 'water', undefined)).toBe(false);
  state.round.tick += SIM_HZ;
  state.players.get('seeker')!.yaw = 0;
  expect(depth.captureAllowed('seeker', 'hider', 'water', undefined)).toBe(true);
  state.round.tick += SIM_HZ;
  wall();
  expect(depth.captureAllowed('seeker', 'hider', 'water', undefined)).toBe(false);
});

it('tags only a hider the seeker faces, up close', () => {
  const { state, depth, messages } = rig();
  const seeker = state.players.get('seeker')!;
  const tag = () => depth.captureAllowed('seeker', 'hider', 'tag', undefined);
  // The hider is 1 m away toward -z, which is yaw 0.
  for (const yaw of [Math.PI, Math.PI / 2, -Math.PI / 2]) {
    seeker.yaw = yaw;
    state.round.tick += SIM_HZ;
    expect(tag(), `yaw ${yaw}`).toBe(false);
    expect(messages.get('seeker')!.at(-1)?.text).toBe('Face the hider to tag.');
  }
  seeker.yaw = 0;
  expect(tag()).toBe(true);
  seeker.z = 1.7;
  expect(tag()).toBe(false);
});

it('privately distinguishes range, a blocked capture, and a capture cooldown', () => {
  const { state, depth, messages, wall } = rig();
  const seeker = state.players.get('seeker')!;
  const attempt = () => depth.captureAllowed('seeker', 'hider', 'water', undefined);
  const feedback = () => messages.get('seeker')!.at(-1)?.text;
  seeker.z = 9;
  expect(attempt()).toBe(false);
  expect(feedback()).toBe('Move closer to capture.');
  seeker.z = 1;
  state.round.tick += SIM_HZ;
  expect(attempt()).toBe(true);
  expect(attempt()).toBe(false);
  expect(feedback()).toBe('Capture is cooling down.');
  state.round.tick += SIM_HZ;
  wall();
  expect(attempt()).toBe(false);
  expect(feedback()).toBe('Capture blocked. Clear the line of sight.');
  expect(messages.get('hider')).toEqual([]);
});
