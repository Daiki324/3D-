// Pack only rendered state, and rotate the court for guests on the far side.
const FriendMatch = (() => {
  const phases = new Set(['SERVE_WAIT', 'RALLY', 'POINT_OVER', 'INTERVAL', 'GAME_BREAK', 'MATCH_OVER']);
  const swings = new Set(['SERVE', 'SMASH', 'CLEAR', 'DRIVE', 'DROP', 'LIFT', 'OVERHEAD_DROP', 'BACKHAND']);
  const keys = [
    'x', 'y', 'z', 'vx', 'vy', 'vz', 'landSquash', 'jumpWindup', 'swingTimer',
    'swingDuration', 'swingStart', 'swingAim', 'strokeReachX', 'strokeReachY', 'strokeReachZ',
  ];
  const axes = ['x', 'y', 'z', 'vx', 'vy', 'vz'];
  const finite = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;
  const side = value => value === 'PLAYER' || value === 'CPU';
  const count = n => Number.isInteger(n) && n >= 0 && n <= 10000;

  function input(message, slot) {
    if (!finite(message.x, 1) || !finite(message.z, 1)) return null;
    const facing = slot === 'ally' ? 1 : -1;
    return { x: message.x * facing, z: message.z * facing };
  }

  function stroke(message) {
    if (typeof message.type !== 'string' || !Object.prototype.hasOwnProperty.call(Strokes.shots, message.type) ||
      !finite(message.aim, 1) || !finite(message.power, 1) || message.power < 0) return null;
    return { type: message.type, aim: message.aim, power: message.power };
  }

  function packActor(actor) {
    const values = Object.fromEntries(keys.map(key => [key, actor[key] ?? 0]));
    return { ...values, grounded: actor.grounded, swingType: actor.swingType,
      returnRecovery: actor.returnRecovery ?? 0, returnSteps: actor.returnSteps ?? 0,
      returnStepPhase: actor.returnStepPhase ?? 0, swingBackhand: actor.swingBackhand === true };
  }

  function pack(state, shot, status) {
    const { shuttle, landing } = state;
    return {
      kind: 'frame', phase: state.phase, server: state.server, lastHitter: state.lastHitter,
      rally: state.rally, hostScore: state.playerScore, guestScore: state.cpuScore,
      actors: Object.fromEntries(['player', 'cpu', 'ally', 'rival'].map(slot => [slot, packActor(state[slot])])),
      shuttle: { ...Object.fromEntries(axes.map(key => [key, shuttle[key]])), active: shuttle.active },
      landing: landing ? { x: landing.x, z: landing.z } : null,
      match: state.match, shot, status, pointTimer: state.pointTimer,
      pointReason: state.pointReason, service: !!state.service,
    };
  }

  function orient(actor, flip) {
    return { ...actor, x: actor.x * flip, z: actor.z * flip, vx: actor.vx * flip, vz: actor.vz * flip };
  }

  function actorValid(actor) {
    return actor && keys.every(key => finite(actor[key], 200)) &&
      (actor.returnRecovery === undefined || (finite(actor.returnRecovery, 1) && actor.returnRecovery >= 0)) &&
      [0, 1, 2].includes(actor.returnSteps ?? 0) &&
      (actor.returnStepPhase === undefined || (finite(actor.returnStepPhase, 2) && actor.returnStepPhase >= 0 && actor.returnStepPhase < 2)) &&
      (actor.swingBackhand === undefined || typeof actor.swingBackhand === 'boolean') &&
      actor.swingDuration > 0 && swings.has(actor.swingType) && typeof actor.grounded === 'boolean';
  }

  function matchValid(match) {
    return match && ['PLAYER', 'CPU'].every(s => count(match.games?.[s]) && [0, 1].includes(match.right?.[s])) &&
      [1, 2, 3].includes(match.game) && [-1, 1].includes(match.end) &&
      [15, 21].includes(match.format?.target) && [21, 30].includes(match.format?.cap);
  }

  function unpack(data, slot) {
    if (!phases.has(data.phase) || !side(data.server) ||
      (data.lastHitter !== null && !side(data.lastHitter)) ||
      !['player', 'cpu', 'ally', 'rival'].every(key => actorValid(data.actors?.[key])) ||
      !data.shuttle || !axes.every(key => finite(data.shuttle[key], 300)) ||
      typeof data.shuttle.active !== 'boolean' || !matchValid(data.match) ||
      ![data.rally, data.hostScore, data.guestScore].every(count)) return null;

    const flip = slot === 'ally' ? 1 : -1;
    const rival = slot === 'rival';
    const slotMap = flip === 1 ? ['ally', 'cpu', 'player', 'rival']
      : rival ? ['rival', 'player', 'cpu', 'ally'] : ['cpu', 'player', 'rival', 'ally'];
    const remap = id => flip === 1 || id === null ? id : MatchRules.opponent(id);
    const own = flip === 1 ? 'PLAYER' : 'CPU';
    const away = MatchRules.opponent(own);
    const shot = data.shot;
    const match = data.match;
    const ball = { ...Object.fromEntries(axes.map(key => [key, data.shuttle[key]])), active: data.shuttle.active };
    return {
      phase: data.phase,
      server: remap(data.server),
      lastHitter: remap(data.lastHitter),
      rally: data.rally,
      playerScore: flip === 1 ? data.hostScore : data.guestScore,
      cpuScore: flip === 1 ? data.guestScore : data.hostScore,
      ...Object.fromEntries(['player', 'cpu', 'ally', 'rival'].map((key, index) =>
        [key, orient(packActor(data.actors[slotMap[index]]), flip)])),
      shuttle: orient(ball, flip),
      landing: data.landing && finite(data.landing.x, 300) && finite(data.landing.z, 300)
        ? { x: data.landing.x * flip, z: data.landing.z * flip } : null,
      match: {
        format: match.format, doubles: match.doubles === true, game: match.game, end: match.end,
        games: { PLAYER: match.games[own], CPU: match.games[away] },
        right: { PLAYER: match.right[own] ^ (slot === 'cpu' ? 0 : 1), CPU: match.right[away] },
      },
      pointTimer: finite(data.pointTimer, 200) ? data.pointTimer : 0,
      pointReason: typeof data.pointReason === 'string' ? data.pointReason.slice(0, 40) : null,
      service: data.service === true,
      shot: shot && typeof shot.label === 'string' && typeof shot.detail === 'string' && /^#[0-9a-f]{6}$/i.test(shot.color)
        ? { label: shot.label.slice(0, 32), detail: shot.detail.slice(0, 64), color: shot.color } : null,
      status: typeof data.status === 'string' ? data.status.slice(0, 72) : '',
    };
  }

  return { input, stroke, pack, unpack };
})();
