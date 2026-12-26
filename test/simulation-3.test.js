// Split into files so they run at the same time.
import test from 'node:test';
import { playRandomGames } from './helpers/simulate.js';

test('1,240 random hands: chips add up, hidden cards never leak, hands verify', () => playRandomGames(31));
