// Reads what a player typed. Returns the number, or a message saying what is allowed.

import { MAX_SPEED } from './match.ts';

function read(text: string, min: number, max: number): number | string {
  const value = /^\d+([.,]\d)?$/.test(text.trim()) ? Number(text.replace(',', '.')) : NaN;
  return value >= min && value <= max ? value : `${min} to ${max}, 1 decimal max`;
}

export const readAngle = (text: string) => read(text, 0, 90);
export const readVelocity = (text: string) => read(text, 1, MAX_SPEED);

const MAX_NAME = 16;

// The name without outer spaces, wrapped so that it differs from a message.
export function readName(text: string): { name: string } | string {
  const name = text.trim();
  const length = [...name].length;
  return length >= 1 && length <= MAX_NAME ? { name } : `1 to ${MAX_NAME} characters`;
}

// The own name against the bot, whose name is taken.
export function readNameAgainstBot(text: string): { name: string } | string {
  const result = readName(text);
  return typeof result !== 'string' && result.name.toLowerCase() === 'bot' ? 'The bot is called Bot' : result;
}

// The names for a tournament. A name that differs from an earlier one only in case or in repeated spaces counts as the same.
export function readNames(texts: string[]): ({ name: string } | string)[] {
  const seen: string[] = [];
  return texts.map((text) => {
    const result = readName(text);
    const key = typeof result === 'string' ? '' : result.name.normalize().replace(/\s+/g, ' ').toLowerCase();
    const earlier = key === '' ? -1 : seen.indexOf(key);
    seen.push(key);
    return earlier < 0 ? result : `Same as player ${earlier + 1}`;
  });
}
