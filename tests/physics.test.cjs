const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script id="drum-physics">([\s\S]*?)<\/script>/)[1];
const physics = vm.runInNewContext(script + '\n({glass,radius,timeStep,gateDistance,gateAlong,gateNormal,gateLength,lipTop,crossing,chamberStep,chuteStep,airField,driveBall,collide})');
const { glass, radius, timeStep, chamberStep, chuteStep, gateDistance } = physics;

function ball(id, x, y) {
  return { id, x, y, vx: 0, vy: 0, angle: 0, omega: 0 };
}
function atGate(offset, position = physics.gateLength / 2) {
  return ball(1, physics.lipTop.x + position * physics.gateAlong.x + offset * physics.gateNormal.x,
                 physics.lipTop.y + position * physics.gateAlong.y + offset * physics.gateNormal.y);
}
const air = { phase: 2.4, swing: .8, beat: 4.2, rate: 1.13, power: 1.06, bias: -.02 };

test('the outlet accepts outward crossings inside the opening and rejects near misses', () => {
  function crossing(from, to, position) {
    const a = atGate(from, position), b = atGate(to, position);
    return physics.crossing({ ...b, prevX: a.x, prevY: a.y });
  }
  assert(Number.isFinite(crossing(-2, 2)));
  assert.equal(crossing(2, -2), Infinity);
  assert.equal(crossing(-3, -1), Infinity);
  assert.equal(crossing(-2, 2, radius / 3), Infinity);
  const b = atGate(-radius - 3);
  b.vx = 280 * physics.gateNormal.x; b.vy = 280 * physics.gateNormal.y;
  for (let i = 0; i < 90; i++) {
    assert.equal(chamberStep([b], timeStep, null, false), null);
    assert(gateDistance(b.x, b.y) < 0);
  }
});

test('gravity, lift and impact act on the bodies', () => {
  const a = ball(1, glass.x, glass.y + 185), b = { ...a, id: 2 };
  physics.driveBall(a, null, timeStep);
  physics.driveBall(b, { shift: 0, power: 1, tilt: 0 }, timeStep);
  assert(a.vy > 0 && b.vy < 0);
  const left = ball(1, 470, 330), right = ball(2, 552, 330);
  left.vx = 150; right.vx = -150;
  physics.collide(left, right, true);
  assert(left.vx < 0 && right.vx > 0);
  assert(Math.abs(left.vx + right.vx) < 1e-8);
});

test('the first physical crossing wins regardless of the printed number', () => {
  const initial = [ball(1, 490, 480), ball(2, 585, 480), ball(3, 530, 380)];
  const relabeled = initial.map(b => ({ ...b, id: 4 - b.id }));
  for (let i = 0; i < 120 * 60; i++) {
    const wind = physics.airField(air, i * timeStep);
    const winner = chamberStep(initial, timeStep, wind, true);
    const other = chamberStep(relabeled, timeStep, wind, true);
    if (!winner) { assert.equal(other, null); continue; }
    assert.equal(other.id, 4 - winner.id);
    assert.equal(winner.x, other.x); assert.equal(winner.y, other.y);
    assert(gateDistance(winner.prevX, winner.prevY) <= 0 && gateDistance(winner.x, winner.y) > 0);
    for (let k = 0; k < 120 * 15; k++) {
      chuteStep(winner);
      if (winner.x >= 1120 && winner.x <= 1275 && winner.y >= 581) return;
    }
    assert.fail('The outgoing ball did not reach the cup.');
  }
  assert.fail('No ball passed through the opening.');
});

test('a ball at the open lip can pass on the first step', () => {
  const b = atGate(-.4);
  b.vx = 120 * physics.gateNormal.x; b.vy = 120 * physics.gateNormal.y;
  assert.equal(chamberStep([b], timeStep, physics.airField(air, 0), true), b);
});

test('air keeps balls moving behind a closed gate; opening it allows a natural exit', () => {
  const list=[ball(1,470,345),ball(2,565,350),ball(3,625,440)];
  let fast=0;
  for(let k=0;k<20000;k++){
    const field=physics.airField(air,k*timeStep);
    assert.equal(chamberStep(list,timeStep,field,false),null);
    assert(list.every(b=>gateDistance(b.x,b.y)<0));
    if(list.some(b=>Math.hypot(b.vx,b.vy)>250))fast++;
  }
  assert(fast>4000);
  for(let k=20000;k<40000;k++){
    const out=chamberStep(list,timeStep,physics.airField(air,k*timeStep),true);
    if(out){assert(Number.isFinite(physics.crossing(out)));return}
  }
  assert.fail('no outward crossing after opening the gate');
});

test('a closing gate sends a ball still inside the mouth back into the drum', () => {
  const b=atGate(-.2);
  b.vx=550*physics.gateNormal.x;b.vy=550*physics.gateNormal.y;
  assert.equal(chamberStep([b],timeStep,physics.airField(air,0),0),null);
  assert(gateDistance(b.x,b.y)<=-radius+.01);
  const nose=atGate(-1),outside=atGate(1);
  const trace={...outside,prevX:nose.x,prevY:nose.y};
  assert.equal(physics.crossing(trace,.4),Infinity);
  assert(Number.isFinite(physics.crossing(trace,1)));
});

test('closed-gate mixing stays energetic in the last minute of a two-minute run', () => {
  for(const count of [1,9,15]){
    const balls=Array.from({length:count},(_,i)=>({
      ...ball(i+1,475+i%3*88,170+Math.floor(i/3)*81),vx:i%2?520:-520,vy:1470,
    }));
    const speeds=[];
    for(let step=0;step<Math.round(120/timeStep);step++){
      const t=step*timeStep;
      const out=chamberStep(balls,timeStep,physics.airField(air,t),false);
      assert.equal(out,null);
      if(t>=60 && step%24===0){
        const mean=balls.reduce((sum,b)=>sum+Math.hypot(b.vx,b.vy),0)/count;
        speeds.push(mean/(2*radius));
      }
    }
    speeds.sort((a,b)=>a-b);
    assert(speeds[Math.floor(speeds.length/2)]>=9,'median speed in ball diameters per second');
  }
});

test('opening the gate preserves the flight of a ball away from the outlet', () => {
  const closed={...ball(1,530,220),vx:600,vy:400},opened={...closed};
  for(let k=0;k<30;k++){
    const field=physics.airField(air,k*timeStep);
    chamberStep([closed],timeStep,field,false);
    chamberStep([opened],timeStep,field,true);
    assert.deepEqual(opened,closed);
  }
});
