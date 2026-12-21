const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = name => readFileSync(join(__dirname, '..', name), 'utf8');
const { rules, practice, strokes } = runInNewContext(
  [source('match-rules.js'), source('strokes.js'), source('shot-practice.js'),
    '({ rules: MatchRules, practice: ShotPractice, strokes: Strokes })'].join('\n'),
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
