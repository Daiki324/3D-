// BWF Laws of Badminton sections 7–11 and 16.
const MatchRules = (() => {
  const since = Date.UTC(2027, 0, 4);
  const current = (when = Date.now()) => when >= since
    ? { target: 15, cap: 21, interval: 8 }
    : { target: 21, cap: 30, interval: 11 };
  const facing = side => side === 'PLAYER' ? 1 : -1;
  const opponent = side => side === 'PLAYER' ? 'CPU' : 'PLAYER';
  const serviceSide = (side, points) => facing(side) * (points % 2 === 0 ? 1 : -1);
  const width = doubles => doubles ? 6.1 : 5.18;
  const halfLength = 6.7;
  const shortLine = 1.98;
  const lineHalfWidth = 0.02;

  function match(format = current(), doubles = false) {
    return {
      format, doubles, game: 1, games: { PLAYER: 0, CPU: 0 },
      right: { PLAYER: 0, CPU: 0 }, end: 1, intervalTaken: false,
    };
  }

  function gameWon(points, other, format) {
    return points >= format.cap || (points >= format.target && points - other >= 2);
  }

  function recordPoint(matchState, winner, points, opposingPoints, previousServer) {
    const format = matchState.format;
    if (matchState.doubles && winner === previousServer) matchState.right[winner] ^= 1;

    if (gameWon(points, opposingPoints, format)) {
      matchState.games[winner]++;
      return matchState.games[winner] === 2 ? 'MATCH_OVER' : 'GAME_BREAK';
    }
    if (!matchState.intervalTaken && points === format.interval) {
      matchState.intervalTaken = true;
      if (matchState.game === 3) matchState.end *= -1;
      return 'INTERVAL';
    }
    return 'POINT_OVER';
  }

  function nextGame(matchState) {
    matchState.game++;
    matchState.end *= -1;
    matchState.intervalTaken = false;
    matchState.right.PLAYER = matchState.right.CPU = 0;
  }

  function serverIndex(matchState, side, points) {
    return matchState.doubles ? matchState.right[side] ^ (points % 2) : 0;
  }

  function receiverIndex(matchState, servingSide, points) {
    return serverIndex(matchState, opponent(servingSide), points);
  }

  function serviceIn(x, z, servingSide, points, doubles) {
    const depth = -facing(servingSide) * z;
    const horizontal = -serviceSide(servingSide, points) * x;
    const back = halfLength - (doubles ? 0.76 : 0);
    return horizontal >= -lineHalfWidth && horizontal <= width(doubles) / 2 + lineHalfWidth &&
      depth >= shortLine - lineHalfWidth && depth <= back + lineHalfWidth;
  }

  function rallyIn(x, z, doubles) {
    return Math.abs(x) <= width(doubles) / 2 + lineHalfWidth &&
      Math.abs(z) <= halfLength + lineHalfWidth;
  }

  return { current, facing, opponent, width, halfLength, serviceSide, match, gameWon, recordPoint, nextGame,
    serverIndex, receiverIndex, serviceIn, rallyIn };
})();
