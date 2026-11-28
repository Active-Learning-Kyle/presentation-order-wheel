const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script id="draw-mechanics">([\s\S]*?)<\/script>/)[1];
const {randomIndex, shuffled, wheelDraw, wheelPosition, wheelReading, wheelLampCues, wheelLampIndex, wheelFinishOrder, reelDraw, lockReels, reelPosition, reelSymbols, reelReading} =
  vm.runInNewContext(script + '\n({randomIndex, shuffled, wheelDraw, wheelPosition, wheelReading, wheelLampCues, wheelLampIndex, wheelFinishOrder, reelDraw, lockReels, reelPosition, reelSymbols, reelReading})');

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

test('every light change has exactly one bell cue, and the intervals widen as the wheel slows', () => {
  for (let n=1;n<=15;n++) {
    const ids=Array.from({length:n},(_,i)=>i+1);
    const run=wheelDraw(ids,.72,17,false,picks(n-1,true));
    const cues=wheelLampCues(run);
    assert(cues.length>12);
    for(const [i,cue] of cues.entries()){
      assert.equal(wheelLampIndex(run,cue.at+.001),cue.lamp);
      assert.notEqual(wheelLampIndex(run,cue.at-.001),cue.lamp);
      if(i>=2 && cues[i-2].at>run.duration*.14){
        assert(cue.at-cues[i-1].at>cues[i-1].at-cues[i-2].at);
      }
    }
    assert.equal(cues.at(-1).lamp,0);
  }
});

test('the last wheel spin orders both finalists exactly once', () => {
  for(const [remaining,winner,expected] of [[[2,4],2,[2,4]],[[2,4],4,[4,2]],[[2],2,[2]],[[2,4,7],4,[4]]]){
    assert.deepEqual(Array.from(wheelFinishOrder(remaining,winner)),expected);
  }
});

test('three independent full-number reels brake smoothly and match the eligible team', () => {
  for(const n of [1,2,9,15]){
    const ids=Array.from({length:n},(_,i)=>i+1);
    const eligible=ids.filter(i=>i%2===1 || i===n);
    for(const reduced of [false,true]) for(let pick=0;pick<eligible.length;pick++){
      const run=reelDraw(n,null,0,reduced,picks(0,true));
      assert.equal(run.winner,null);
      assert.equal(reelReading(run.lanes,run.decisionAt-1),null);
      for(const lane of run.lanes) assert.deepEqual(Array.from(lane.strip).sort((a,b)=>a-b),ids);
      if(n>=3 && !reduced){
        const tuples=new Set();
        for(let t=200;t<run.decisionAt;t+=47){
          const symbols=reelSymbols(run.lanes,t);
          if(new Set(symbols).size===3)tuples.add(symbols.join(','));
        }
        assert(tuples.size>=2);
      }
      lockReels(run,eligible,()=>pick);
      lockReels(run,eligible,()=>{throw Error('winner redrawn')});
      assert.equal(run.winner,eligible[pick]);
      assert.deepEqual(Array.from(reelSymbols(run.lanes,run.end)),Array(3).fill(run.winner));
      assert.equal(reelReading(run.lanes,run.end),run.winner);
      assert.equal(reelReading(run.lanes,run.lanes[2].duration-.01),null);
      if(!reduced){
        for(const lane of run.lanes){
          const t=lane.brakeAt,h=.02,pos=reelPosition(lane,t);
          const left=(pos-reelPosition(lane,t-h))/h,right=(reelPosition(lane,t+h)-pos)/h;
          assert(Math.abs(left-right)<.00001);
          assert.equal(reelPosition(lane,lane.duration+100),lane.stop);
        }
        assert(run.lanes[0].duration<run.lanes[1].duration && run.lanes[1].duration<run.lanes[2].duration);
      }
    }
  }
});
