import test from 'node:test';
import assert from 'node:assert/strict';
import { madeHand } from '../public/js/ui.js';

test('the winning hand leaves out spare cards, except when it is only a high card', () => {
  const shows = (five, made) => assert.equal(madeHand(five.split(' ')).join(' '), made);
  shows('Kh 2c Kd 9s 7h', 'Kh Kd');
  shows('7h Kh 7d Kc As', 'Kh Kc 7h 7d');
  shows('2h 2d As 2c Kh', '2h 2d 2c');
  shows('9h As 9d 9c 9s', '9h 9d 9c 9s');
  shows('7h Qh 7d Qc Qs', 'Qh Qc Qs 7h 7d');
  shows('9h Kd 7c As Jh', 'As Kd Jh 9h 7c'); // high card: all five
  shows('5h 8d 6c 9s 7h', '9s 8d 7h 6c 5h'); // straight
  shows('2h 8h 6h Kh 7h', 'Kh 8h 7h 6h 2h'); // flush
});
