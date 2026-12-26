/* Gesture distances are normalized independently of the input surface. Positive y is down. */
const Strokes = (() => {
  const shots = {
    JUMP_SMASH: { label: 'ジャンプスマッシュ', animation: 'SMASH', color: '#fbbf24', depth: [3.55, 4.80], loft: null, overhit: 2.3 },
    SMASH: { label: 'スマッシュ', animation: 'SMASH', color: '#fb7185', depth: [3.55, 4.85], loft: null, overhit: 2.3 },
    HALF_SMASH: { label: 'ハーフスマッシュ', animation: 'SMASH', color: '#fb923c', depth: [3.30, 4.55], loft: null },
    DRIVE: { label: 'ドライブ', animation: 'DRIVE', color: '#facc15', depth: [4.3, 5.75], loft: [12, 6], overhit: 1.55 },
    HIGH_CLEAR: { label: 'ハイクリア', animation: 'CLEAR', color: '#38bdf8', depth: [5.45, 6.24], loft: [42, 49], overhit: 1.15 },
    LOB: { label: 'ロブ', animation: 'LIFT', color: '#22d3ee', depth: [4.8, 6.03], loft: [49, 54], overhit: 1.3 },
    CUT: { label: 'カット', animation: 'DROP', color: '#a78bfa', depth: [1.32, 2.21], loft: [19, 13] },
    DROP: { label: 'ドロップ', animation: 'DROP', color: '#2dd4bf', depth: [1.55, 2.75], loft: [25, 17] },
    HAIRPIN: { label: 'ヘアピン', animation: 'DROP', color: '#34d399', depth: [0.48, 1.12], loft: [47, 33] },
  };
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = ([start, end], p) => start + (end - start) * p;
  const hardPower = 0.90;

  function swipeSpeed(start, end, distance, time = end.t) {
    return distance / Math.max(0.065, (time - start.t) / 1000);
  }

  const powerForSpeed = speed => clamp(speed / 5.2, 0.12, 1);
  const excessPower = power => clamp((power - hardPower) / (1 - hardPower), 0, 1) ** 2;

  function gesturePower(points, size, time) {
    if (points.length < 2 || size <= 0) return 0;
    const start = points[0];
    const end = points[points.length - 1];
    const distance = Math.hypot(end.x - start.x, end.y - start.y) / size;
    return distance < 0.055 ? 0 : powerForSpeed(swipeSpeed(start, end, distance, time));
  }

  function analyze(points, size, airborne) {
    if (points.length < 2 || size <= 0) return null;
    const start = points[0];
    const end = points[points.length - 1];
    const dx = (end.x - start.x) / size;
    const up = (start.y - end.y) / size;
    const distance = Math.hypot(dx, up);
    if (distance < 0.055) return null;

    let path = 0;
    let bow = 0;
    let previous = start;
    for (const point of points.slice(1, -1)) {
      const step = Math.hypot(point.x - previous.x, point.y - previous.y) / size;
      if (step < 0.012) continue;
      path += step;
      previous = point;
      const cross = Math.abs(dx * (start.y - point.y) - up * (point.x - start.x));
      bow = Math.max(bow, cross / (size * distance));
    }
    path += Math.hypot(end.x - previous.x, end.y - previous.y) / size;
    if (path > distance * 2.55) return null;

    const speed = swipeSpeed(start, end, distance);
    const diagonal = Math.abs(dx) >= up * 0.50;
    const horizontal = Math.abs(dx) >= Math.abs(up) * 1.35;
    const curved = bow > Math.max(0.055, distance * 0.11) && distance / path < 0.98;
    const power = powerForSpeed(speed);
    const aim = clamp(dx / 0.52, -1, 1);
    let type;

    if (horizontal && distance >= 0.16 && speed >= 0.72 && !curved) {
      type = 'DRIVE';
    } else if (up < 0.042) {
      return null;
    } else if (curved && distance >= 0.22) {
      if (diagonal) type = speed < 1.15 && distance < 0.57 ? 'CUT' : 'LOB';
      else type = distance >= 0.38 ? 'HIGH_CLEAR' : 'DROP';
    } else if (distance < 0.19 && speed < 1.15) {
      type = 'HAIRPIN';
    } else if (distance >= 0.34 && speed >= 2.05) {
      type = airborne ? 'JUMP_SMASH' : 'SMASH';
    } else if (distance >= 0.32 && speed >= 1.05) {
      type = 'HALF_SMASH';
    } else {
      type = 'DROP';
    }
    return { type, aim, power };
  }

  function trajectory(stroke, halfWidth, serving = false) {
    const shot = shots[stroke.type];
    const smash = !serving && shot.animation === 'SMASH';
    const aim = smash ? stroke.aim * (1 + 2.4 * (1 - Math.abs(stroke.aim)) ** 2) : stroke.aim;
    const wideAim = clamp((Math.abs(aim) - 0.76) / 0.24, 0, 1) ** 2;
    const overhit = excessPower(stroke.power);
    return {
      aim,
      x: aim * (halfWidth - 0.32) + Math.sign(aim) * wideAim * overhit * 0.82,
      depth: lerp(shot.depth, stroke.power) + (shot.overhit ?? 0) * overhit,
      loft: shot.loft ? lerp(shot.loft, stroke.power) : null,
    };
  }

  return { analyze, shots, trajectory, gesturePower, hardPower, excessPower };
})();
