const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script id="draw-mechanics">([\s\S]*?)<\/script>/)[1];
const {randomIndex, shuffled, wheelDraw, wheelPosition, wheelReading, reelDraw, reelPosition, reelReading} =
  vm.runInNewContext(script + '\n({randomIndex, shuffled, wheelDraw, wheelPosition, wheelReading, reelDraw, reelPosition, reelReading})');

test('index sampling rejects the incomplete range of 32-bit values', () => {
  const words = [4294967295, 4294967294, 14];
  assert.equal(randomIndex(7, () => words.shift()), 0);
  assert.equal(words.length, 0);
  assert.equal(randomIndex(1, () => 4294967295), 0);
  assert.equal(randomIndex(8, () => 4294967295), 7);
});

test('uniform label allocation gives a fixed physical slot each team equally often', () => {
  const all = new Set(), counts = [0, 0, 0];
  for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) {
    const picks = [a, b], labels = shuffled([1, 2, 3], () => picks.shift());
    all.add(labels.join(',')); counts[labels[1]-1]++;
  }
  assert.equal(all.size, 6); assert.deepEqual(counts, [2, 2, 2]);
});

function picks(first, high) {
  let index = 0;
  return n => index++ === 0 ? first : high ? n - 1 : 0;
}
test('every equal wheel sector lands unambiguously under the fixed pointer', () => {
  for (let n = 1; n <= 15; n++) {
    const ids = Array.from({length:n}, (_, i) => 15 - i);
    for (const high of [false,true]) for (let i = 0; i < n; i++) {
      const angle = n * .39;
      const run = wheelDraw(ids, angle, 17, false, picks(i,high));
      assert.equal(wheelPosition(run,17), angle);
      const mid = wheelPosition(run,17+run.duration*.55);
      assert(mid > angle && mid < angle+run.distance);
      for (const offset of [-.012,0,.012]) {
        assert.equal(wheelReading(ids,wheelPosition(run,17+run.end)+offset),ids[i]);
      }
    }
  }
});

test('both fixed digit strips settle on the chosen eligible team, with the left drum stopping first', () => {
  const eligible = [15, 1, 9, 10, 3];
  for (let previous=0; previous<=15; previous++) for (let i=0;i<eligible.length;i++) {
    for (const reduced of [false,true]) {
      const run=reelDraw(eligible,previous,0,reduced,picks(i,true));
      assert.equal(reelReading(run.lanes,0),previous);
      assert.equal(reelReading(run.lanes,run.end),eligible[i]);
      for(const lane of run.lanes){
        assert.equal(reelPosition(lane,0),lane.from);
        assert.equal(reelPosition(lane,lane.duration+300),lane.from+lane.steps);
      }
      if(!reduced){
        assert(run.lanes[0].duration<run.lanes[1].duration);
        const t=run.lanes[0].duration;
        assert.equal(reelPosition(run.lanes[0],t),reelPosition(run.lanes[0],t+10));
        assert(reelPosition(run.lanes[1],t)<reelPosition(run.lanes[1],t+10));
      }
    }
  }
});
