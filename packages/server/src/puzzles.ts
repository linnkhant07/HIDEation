import { randomInt, randomUUID } from 'node:crypto';
import type { Mark, Power, PuzzleBoard, PuzzleKind, PuzzleView } from '@hop/shared';

const WORDS = ['CRANE', 'PLANT', 'STONE', 'LIGHT', 'CLOUD', 'TRAIN', 'RADIO', 'SHELF', 'CLOAK', 'TRACK', 'WATER', 'VAULT'];
const SIZE = 4;
const TOTAL = SIZE * SIZE;
const MINE_COUNT = 3;
const SESSION_MS = 75_000;

type RandomIndex = (max: number) => number;

export function markWord(answer: string, guess: string): Mark[] {
  const marks: Mark[] = Array.from(guess, (letter, i) => letter === answer[i] ? 'correct' : 'absent');
  const spare = Array.from(answer, (letter, i) => marks[i] === 'correct' ? '' : letter);
  for (let i = 0; i < guess.length; i++) {
    if (marks[i] === 'correct') continue;
    const found = spare.indexOf(guess[i]);
    if (found < 0) continue;
    marks[i] = 'present';
    spare[found] = '';
  }
  return marks;
}

function neighbors(index: number): number[] {
  const x = index % SIZE;
  const y = Math.floor(index / SIZE);
  return Array.from({ length: TOTAL }, (_, i) => i).filter(i =>
    i !== index && Math.abs(i % SIZE - x) <= 1 && Math.abs(Math.floor(i / SIZE) - y) <= 1);
}

export class Puzzle {
  readonly id = randomUUID();
  readonly expiresAt = Date.now() + SESSION_MS;
  status: PuzzleView['status'] = 'playing';
  ack = 0;
  private answer = '';
  private guesses: { word: string; marks: Mark[] }[] = [];
  private mines = new Set<number>();
  private shown = new Set<number>();
  private flags = new Set<number>();

  constructor(readonly stationId: string, readonly game: PuzzleKind, readonly reward?: Power,
    private random: RandomIndex = randomInt) {
    if (game === 'word') this.answer = WORDS[random(WORDS.length)];
  }

  view(): PuzzleView {
    const board: PuzzleBoard = this.game === 'word'
      ? { game: 'word', guesses: this.guesses,
        ...(['won', 'lost'].includes(this.status) ? { answer: this.answer } : {}),
      }
      : { game: 'mines', size: SIZE, mines: MINE_COUNT,
        cells: Array.from({ length: TOTAL }, (_, i) => {
          if (this.status === 'lost' && this.mines.has(i)) return 'mine';
          if (this.shown.has(i)) return neighbors(i).filter(n => this.mines.has(n)).length;
          return this.flags.has(i) ? 'flag' : 'hidden';
        }),
      };
    return {
      id: this.id, stationId: this.stationId, expiresAt: this.expiresAt, status: this.status,
      board, ack: this.ack, reward: this.status === 'won' ? this.reward : undefined,
    };
  }

  move(seq: unknown, value: unknown): boolean {
    if (this.status !== 'playing' || seq !== this.ack + 1 || !value || typeof value !== 'object') return false;
    if (this.game === 'word') {
      if (!('guess' in value) || typeof value.guess !== 'string' || !/^[A-Z]{5}$/i.test(value.guess)) return false;
      const word = value.guess.toUpperCase();
      this.guesses.push({ word, marks: markWord(this.answer, word) });
      if (word === this.answer) this.status = 'won';
      else if (this.guesses.length >= 6) this.status = 'lost';
    } else {
      if (!('cell' in value) || typeof value.cell !== 'number' || !Number.isInteger(value.cell) ||
          value.cell < 0 || value.cell >= TOTAL || this.shown.has(value.cell) ||
          ('flag' in value && typeof value.flag !== 'boolean')) return false;
      const index = value.cell;
      if ('flag' in value && value.flag) {
        if (!this.flags.delete(index)) this.flags.add(index);
      } else {
        if (this.flags.has(index)) return false;
        this.reveal(index);
      }
    }
    this.ack++;
    return true;
  }

  private reveal(index: number) {
    if (this.mines.size === 0) {
      const pool = Array.from({ length: TOTAL }, (_, i) => i).filter(i => i !== index);
      while (this.mines.size < MINE_COUNT) this.mines.add(pool.splice(this.random(pool.length), 1)[0]);
    }
    if (this.mines.has(index)) {
      this.status = 'lost';
      return;
    }
    const queue = [index];
    while (queue.length) {
      const i = queue.pop()!;
      if (this.shown.has(i) || this.flags.has(i)) continue;
      this.shown.add(i);
      const adjacent = neighbors(i);
      if (!adjacent.some(n => this.mines.has(n))) queue.push(...adjacent);
    }
    if (this.shown.size === TOTAL - MINE_COUNT) this.status = 'won';
  }
}
