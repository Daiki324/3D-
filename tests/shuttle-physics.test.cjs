const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const { physics, strokes, rules, practice } = runInNewContext(
  ['shuttle-physics.js', 'strokes.js', 'match-rules.js', 'shot-practice.js']
    .map(file => readFileSync(join(__dirname, '..', file), 'utf8'))
    .concat('({ physics: ShuttlePhysics, strokes: Strokes, rules: MatchRules, practice: ShotPractice })').join('\n'),
);
const net = physics.makeNet(6.1, 1.55);
const incoming = (y, vz, x = 0) => ({ x, y, z: 0.4, vx: 0, vy: 0, vz });

test('fast strikes hit the net at mesh height and clear it above the tape', () => {
  const low = incoming(1.45, -42);
  const high = incoming(2, -42);
  assert.equal(physics.advance(low, 0.08, net).contact, 'mesh');
  assert.ok(low.z > 0 && low.vz > 0 && low.vz < 6);
  assert.equal(physics.advance(high, 0.08, net).contact, null);
  assert.ok(high.z < 0 && high.vz < 0 && Math.abs(high.vz) < 42);
});

test('a tape clip can cross the net after losing speed', () => {
  const shuttle = incoming(1.626, -8);
  const landing = physics.forecast(shuttle, net);
  assert.equal(physics.advance(shuttle, 0.08, net).contact, 'tape');
  assert.ok(Math.abs(shuttle.vz) < 4);
  assert.equal(landing.touchedNet, true);
  assert.ok(landing.z < 0);
  assert.equal(landing.y, physics.floor);
});

test('a soft hairpin clip falls off the tape instead of settling on top of the net', () => {
  for (const facing of [-1, 1]) {
    const shuttle = { x: 0.33, y: 1.58, z: 0.74 * facing };
    const target = strokes.trajectory({ type: 'HAIRPIN', aim: 0.02 / 0.52, power: 0.15 }, 2.59);
    physics.launch(shuttle, target.x, -target.depth * facing, target.loft * Math.PI / 180);
    const predicted = physics.forecast(shuttle, net);
    let contacts = 0;
    for (let frame = 0; frame < 120; frame++) {
      const result = physics.advance(shuttle, 1 / 60, net);
      if (result.contact) contacts++;
      if (result.landed) break;
    }
    assert.equal(shuttle.y, physics.floor);
    assert.equal(shuttle.touchedNet, true);
    assert.ok(contacts > 0 && contacts <= 3);
    assert.ok(Math.hypot(shuttle.x - predicted.x, shuttle.z - predicted.z) < 0.015);
  }
});

test('the tutorial hairpin clears the tape and lands near the net', () => {
  const lesson = practice.lessons.find(lesson => lesson.type === 'HAIRPIN');
  const points = lesson.points.map(([x, y], index) => ({ x: x * 170, y: y * 170, t: lesson.ms * index }));
  const stroke = strokes.analyze(points, 170, false);
  const target = strokes.trajectory(stroke, rules.width(false) / 2);
  const shuttle = { x: 0.33, y: lesson.height, z: lesson.z - 0.61 };
  physics.launch(shuttle, target.x, -target.depth, target.loft * Math.PI / 180);
  const landing = physics.forecast(shuttle, net);
  assert.equal(landing.y, physics.floor);
  assert.equal(landing.touchedNet, false);
  assert.ok(landing.z < 0 && landing.z > -1.2);
});

test('a slightly slanted smash aims to either side while serves keep their aim', () => {
  const halfWidth = rules.width(false) / 2;
  for (const [type, time] of [['SMASH', 220], ['HALF_SMASH', 400], ['JUMP_SMASH', 220]]) {
    for (const direction of [-1, 0, 1]) {
      const stroke = strokes.analyze([{ x: 0, y: 0, t: 0 }, { x: 13 * direction, y: -92, t: time }], 170, type === 'JUMP_SMASH');
      assert.equal(stroke.type, type);
      const hit = strokes.trajectory(stroke, halfWidth);
      const serve = strokes.trajectory(stroke, halfWidth, true);
      assert.equal(serve.aim, stroke.aim);
      if (direction === 0) assert.equal(hit.x, 0);
      else assert.ok(hit.x * direction > 0.8 && Math.abs(hit.x) < halfWidth);
    }
  }
});

test('shots below the mesh and outside the net do not hit an invisible wall', () => {
  const low = incoming(0.5, -12);
  const wide = incoming(1.2, -20, 3.65);
  assert.equal(physics.advance(low, 0.10, net).contact, null);
  assert.equal(low.belowNet, true);
  assert.equal(physics.advance(wide, 0.10, net).contact, null);
  assert.ok(wide.z < 0);
});

test('aiming a serve does not raise its launch angle to clear the net', () => {
  const start = { x: 0, y: 1.04, z: 3.9 };
  const flat = { ...start };
  const lifted = { ...start };
  const flatSpeed = physics.launch(flat, 0, -4.85, 0);
  const liftedSpeed = physics.launch(lifted, 0, -4.85, Math.PI / 5);
  assert.ok(flatSpeed > liftedSpeed);
  assert.equal(flat.vy, 0);
  const lowLanding = physics.forecast(flat, net);
  const highLanding = physics.forecast(lifted, net);
  assert.ok(lowLanding.touchedNet || lowLanding.belowNet);
  assert.ok(Math.abs(highLanding.z + 4.85) < 0.02 && !highLanding.touchedNet);
});

test('net assistance lifts recoverable shots and keeps genuine net faults', () => {
  for (const facing of [1, -1]) {
    const start = { x: 0.25, y: 2.18, z: 4.1 * facing };
    const strike = { ...start };
    const targetZ = -4.65 * facing;
    const angle = -17 * Math.PI / 180;
    physics.launch(strike, 0.7, targetZ, angle, 0.728);
    assert.ok(physics.forecast(strike, net).z * facing > 0);

    const { landing } = physics.launchWithNetAssist(start, 0.7, targetZ, angle, 0.728, net);
    assert.ok(landing.z * facing < 0 && !landing.belowNet);
    assert.ok(start.vy > strike.vy && start.vy < 0);
    assert.equal(landing.z, physics.forecast(start, net).z);

    const tooLow = { x: 0.25, y: 0.29, z: 0.4 * facing };
    const fault = physics.launchWithNetAssist(tooLow, 0.7, targetZ, Math.PI / 30, 1, net);
    assert.ok(fault.landing.belowNet || fault.landing.z * facing >= 0);
  }
});

test('landing prediction and frame-by-frame flight agree for both court sides', () => {
  for (const facing of [1, -1]) {
    const shuttle = { x: 0.25, y: 1.55, z: 3.2 * facing };
    physics.launch(shuttle, -0.65, -3.9 * facing, 0.35);
    const expected = physics.forecast(shuttle, net);
    for (let frame = 0; frame < 500; frame++) {
      if (physics.advance(shuttle, 1 / 60, net).landed) break;
    }
    assert.equal(shuttle.y, physics.floor);
    assert.ok(Math.hypot(shuttle.x - expected.x, shuttle.z - expected.z) < 0.015);
  }
});

test('extreme aim and power can land past the painted lines', () => {
  for (const doubles of [false, true]) {
    function drive(aim, power) {
      const body = { x: 0, y: 2.5, z: 2.1 };
      const target = strokes.trajectory({ type: 'DRIVE', aim, power }, rules.width(doubles) / 2);
      physics.launch(body, target.x, -target.depth, target.loft * Math.PI / 180);
      for (let frame = 0; frame < 500; frame++) {
        if (physics.advance(body, 1 / 60, net).landed) break;
      }
      assert.equal(body.y, physics.floor);
      assert.equal(body.touchedNet, false);
      return body;
    }

    const controlled = drive(0.7, 0.62);
    assert.equal(rules.rallyIn(controlled.x, controlled.z, doubles), true);
    for (const side of [-1, 1]) {
      const nearLine = drive(side, 0.86);
      assert.equal(rules.rallyIn(nearLine.x, nearLine.z, doubles), true);
      const wide = drive(side, 1);
      assert.ok(wide.x * side > rules.width(doubles) / 2);
      assert.equal(rules.rallyIn(wide.x, wide.z, doubles), false);
    }
    const long = drive(0, 1);
    assert.ok(-long.z > rules.halfLength);
    assert.equal(rules.rallyIn(long.x, long.z, doubles), false);
    assert.equal(rules.rallyIn(rules.width(doubles) / 2, rules.halfLength, doubles), true);
  }
});

test('a hard clear near the back line gets a small margin', () => {
  function clear(power) {
    const body = {x: 0, y: 2.5, z: 2.1};
    const target = strokes.trajectory({type: 'HIGH_CLEAR', aim: 0, power}, rules.width(false) / 2);
    physics.launch(body, target.x, -target.depth, target.loft * Math.PI / 180);
    return physics.forecast(body, net);
  }
  const hard = clear(0.95);
  assert.equal(rules.rallyIn(hard.x, hard.z, false), true);
  assert.ok(-hard.z > 6.45);
  const fullPower = clear(1);
  assert.equal(rules.rallyIn(fullPower.x, fullPower.z, false), false);
});

test('the strength gauge and the released gesture use the same power', () => {
  const shape = t => [{ x: 0, y: 0, t: 0 }, { x: 0, y: -85, t }];
  const normal = strokes.analyze(shape(180), 170, false);
  const hard = strokes.analyze(shape(95), 170, false);
  assert.equal(strokes.gesturePower(shape(180), 170), normal.power);
  assert.equal(strokes.gesturePower(shape(95), 170), hard.power);
  assert.ok(normal.power < strokes.hardPower && hard.power >= strokes.hardPower);
  assert.ok(strokes.gesturePower(shape(95), 170, 180) < hard.power);
});
