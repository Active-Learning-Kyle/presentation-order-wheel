const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script id="draw-mechanics">([\s\S]*?)<\/script>/)[1];
const {randomIndex, shuffled, wheelDraw, wheelPosition, wheelReading, wheelLampState, stopWheel, wheelFinishOrder, reelDraw, lockReels, reelPosition, reelSymbols, reelReading} =
  vm.runInNewContext(script + '\n({randomIndex, shuffled, wheelDraw, wheelPosition, wheelReading, wheelLampState, stopWheel, wheelFinishOrder, reelDraw, lockReels, reelPosition, reelSymbols, reelReading})');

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
test('the wheel free-runs until Stop and then lands smoothly on each eligible team', () => {
  for (let n=1;n<=15;n++){
    const ids=Array.from({length:n},(_,i)=>15-i);
    for (const pause of [0,501,120000]) for(const reduced of [false,true]){
      for(let pick=0;pick<n;pick++){
        const run=wheelDraw(ids,1,0,reduced);
        const before=wheelPosition(run,pause);
        assert.equal(run.winner,null);
        assert.equal(run.end,Infinity);
        if(pause>1000&&!reduced)assert(before>wheelPosition(run,pause-1000));
        stopWheel(run,pause,()=>pick);
        stopWheel(run,pause+10,()=>{throw Error('redrawn')});
        if(!reduced){
          assert.equal(before,wheelPosition(run,pause));
          const t=run.brakeAt,h=.02;
          const v=(wheelPosition(run,t)-wheelPosition(run,t-h))/h;
          assert(Math.abs(v-(wheelPosition(run,t+h)-wheelPosition(run,t))/h)<.00001);
          assert(wheelPosition(run,t+200)-wheelPosition(run,t+100)<wheelPosition(run,t+100)-wheelPosition(run,t));
        }
        for(const jitter of [-.01,0,.01])assert.equal(wheelReading(ids,wheelPosition(run,run.end+5)+jitter),ids[pick]);
      }
    }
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
      assert.equal(reelReading(run.lanes,120000),null);
      for(const lane of run.lanes) assert.deepEqual(Array.from(lane.strip).sort((a,b)=>a-b),ids);
      if(n>=3 && !reduced){
        const tuples=new Set();
        for(let t=200;t<1500;t+=47){
          const symbols=reelSymbols(run.lanes,t);
          if(new Set(symbols).size===3)tuples.add(symbols.join(','));
        }
        assert(tuples.size>=2);
      }
      assert.equal(run.end,Infinity);
      lockReels(run,eligible,120000,()=>pick);
      lockReels(run,eligible,120010,()=>{throw Error('winner redrawn')});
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

test('the chasing bulb meets the pointer and remains on its own numbered slice', () => {
  for(let n=1;n<=15;n++){
    const ids=Array.from({length:n},(_,i)=>i+1);
    for(let i=0;i<n;i++){
      const run=wheelDraw(ids,.13,0,false);
      stopWheel(run,1247,()=>i);
      const angle=wheelPosition(run,run.end);
      const lamp=wheelLampState(ids,angle,run);
      assert.equal(lamp.id,ids[i]);
      assert(Math.abs(Math.sin(lamp.head/2))<1e-8);
      assert.equal(wheelLampState(ids,run.landing,null).id,lamp.id);
      const t=run.brakeAt;
      const before=wheelLampState(ids,wheelPosition(run,t-.01),run).head;
      assert(Math.abs(before-wheelLampState(ids,wheelPosition(run,t+.01),run).head)<.001);
    }
  }
});
