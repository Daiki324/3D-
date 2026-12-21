const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const physics = runInNewContext(
  readFileSync(join(__dirname, '../shuttle-physics.js'), 'utf8') + '\nShuttlePhysics',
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
