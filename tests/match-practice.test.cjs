const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = name => readFileSync(join(__dirname, '..', name), 'utf8');
const { rules, practice, strokes, online } = runInNewContext(
  [source('match-rules.js'), source('strokes.js'), source('shot-practice.js'),
    source('online-match.js'), '({ rules: MatchRules, practice: ShotPractice, strokes: Strokes, online: FriendMatch })'].join('\n'),
);

test('all nine animated demonstrations produce the advertised game shot', () => {
  assert.equal(new Set(practice.lessons.map(lesson => lesson.type)).size, 9);
  for (const lesson of practice.lessons) {
    for (const size of [145, 180, 290]) {
      const points = lesson.points.map(([x, y], i) => ({
        x: x * size, y: y * size, t: lesson.ms * i / (lesson.points.length - 1),
      }));
      const result = strokes.analyze(points, size, lesson.type === 'JUMP_SMASH');
      assert.equal(result?.type, lesson.type);
    }
  }
});

test('uses the BWF rule set effective when a match starts', () => {
  const old = rules.current(Date.UTC(2027, 0, 3, 23, 59));
  const current = rules.current(Date.UTC(2027, 0, 4));
  assert.equal(old.target, 21);
  assert.equal(old.cap, 30);
  assert.equal(current.target, 15);
  assert.equal(current.cap, 21);
  assert.equal(rules.gameWon(21, 20, old), false);
  assert.equal(rules.gameWon(22, 20, old), true);
  assert.equal(rules.gameWon(30, 29, old), true);
  assert.equal(rules.gameWon(15, 14, current), false);
  assert.equal(rules.gameWon(16, 14, current), true);
  assert.equal(rules.gameWon(21, 20, current), true);
});

test('best of three, change of ends, and the deciding-game interval', () => {
  const match = rules.match(rules.current(Date.UTC(2027, 0, 4)));
  assert.equal(rules.recordPoint(match, 'PLAYER', 15, 12, 'PLAYER'), 'GAME_BREAK');
  rules.nextGame(match);
  assert.equal(match.end, -1);
  assert.equal(rules.recordPoint(match, 'CPU', 15, 13, 'PLAYER'), 'GAME_BREAK');
  rules.nextGame(match);
  assert.equal(match.end, 1);
  assert.equal(rules.recordPoint(match, 'PLAYER', 8, 7, 'CPU'), 'INTERVAL');
  assert.equal(match.end, -1);
  assert.equal(rules.recordPoint(match, 'CPU', 8, 8, 'PLAYER'), 'POINT_OVER');
  assert.equal(rules.recordPoint(match, 'PLAYER', 15, 13, 'PLAYER'), 'MATCH_OVER');
});

test('doubles keeps the serving partner on a won service point and enforces diagonal bounds', () => {
  const match = rules.match(rules.current(), true);
  assert.equal(rules.serverIndex(match, 'PLAYER', 0), 0);
  rules.recordPoint(match, 'PLAYER', 1, 0, 'PLAYER');
  assert.equal(rules.serverIndex(match, 'PLAYER', 1), 0);
  rules.recordPoint(match, 'CPU', 1, 1, 'PLAYER');
  assert.equal(rules.serverIndex(match, 'CPU', 1), 1);
  assert.equal(rules.receiverIndex(match, 'CPU', 1), 0);
  assert.equal(rules.serviceIn(-1.2, -5.2, 'PLAYER', 0, true), true);
  assert.equal(rules.serviceIn(1.2, -5.2, 'PLAYER', 0, true), false);
  assert.equal(rules.serviceIn(1.2, -5.2, 'PLAYER', 1, true), true);
  assert.equal(rules.serviceIn(1.2, -6.2, 'PLAYER', 1, true), false);
  assert.equal(rules.serviceIn(1.2, -6.2, 'PLAYER', 1, false), true);
  assert.equal(rules.rallyIn(2.9, 5, true), true);
  assert.equal(rules.rallyIn(2.9, 5, false), false);
});

test('each online doubles seat sees itself and its own service order', () => {
  const actor = (x, z) => ({ x, z, grounded: true, swingType: 'CLEAR', swingDuration: 0.42 });
  const state = {
    phase: 'RALLY', server: 'CPU', lastHitter: 'CPU', rally: 1,
    playerScore: 2, cpuScore: 3, match: rules.match(rules.current(), true),
    player: actor(0.7, 3), ally: actor(-1.2, 5), cpu: actor(-0.7, -3), rival: actor(1.2, -5),
    shuttle: { x: 0.3, y: 1.9, z: 2.1, vx: 0.2, vy: -1, vz: 0.4, active: true },
    landing: { x: 0.7, z: 4.6 }, pointTimer: 0, service: {},
  };
  state.rival.returnRecovery = 0.65;
  state.rival.returnSteps = 2;
  state.cpu.returnSteps = 2;
  state.cpu.returnStepPhase = 1.35;
  state.cpu.swingBackhand = true;
  const packet = online.pack(state, null, '');
  for (const slot of ['cpu', 'ally', 'rival']) {
    const frame = online.unpack(packet, slot);
    const facing = slot === 'ally' ? 1 : -1;
    assert.equal(frame.player.x, state[slot].x * facing);
    assert.equal(frame.player.z, state[slot].z * facing);
    assert.equal(frame.player.returnRecovery, state[slot].returnRecovery ?? 0);
    assert.equal(frame.player.returnSteps, state[slot].returnSteps ?? 0);
    assert.equal(frame.player.returnStepPhase, state[slot].returnStepPhase ?? 0);
    assert.equal(frame.player.swingBackhand, state[slot].swingBackhand ?? false);
    assert.equal(frame.landing.x, state.landing.x * facing);
    assert.equal(frame.playerScore, slot === 'ally' ? 2 : 3);
    assert.equal(frame.server, slot === 'ally' ? 'CPU' : 'PLAYER');
    const score = frame.server === 'PLAYER' ? frame.playerScore : frame.cpuScore;
    const serverIndex = rules.serverIndex(frame.match, frame.server, score);
    const server = frame.server === 'PLAYER'
      ? [frame.player, frame.ally][serverIndex] : [frame.cpu, frame.rival][serverIndex];
    assert.equal(server.x, state.rival.x * facing);
    assert.equal(online.input({ x: 0.5, z: -1 }, slot).x, 0.5 * facing);
  }
  assert.equal(online.input({ x: 2, z: 0 }, 'cpu'), null);
  assert.equal(online.stroke({ type: 'DRIVE', aim: 0, power: 2 }), null);
  assert.equal(online.unpack({ ...packet, actors: {} }, 'cpu'), null);
  delete packet.actors.rival.returnRecovery;
  assert.equal(online.unpack(packet, 'rival').player.returnRecovery, 0);
  delete packet.actors.cpu.returnSteps;
  delete packet.actors.cpu.returnStepPhase;
  delete packet.actors.cpu.swingBackhand;
  const oldFrame = online.unpack(packet, 'cpu');
  assert.equal(oldFrame.player.returnSteps, 0);
  assert.equal(oldFrame.player.returnStepPhase, 0);
  assert.equal(oldFrame.player.swingBackhand, false);
  packet.actors.rival.returnRecovery = 1.1;
  assert.equal(online.unpack(packet, 'rival'), null);
});
