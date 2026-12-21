/* Gesture distances are normalized independently of the input surface. Positive y is down. */
const Strokes = (() => {
  const shots = {
    JUMP_SMASH: { label: 'ジャンプスマッシュ', animation: 'SMASH', color: '#fbbf24', depth: [3.55, 4.80], time: [0.66, 0.47] },
    SMASH: { label: 'スマッシュ', animation: 'SMASH', color: '#fb7185', depth: [3.55, 4.85], time: [0.74, 0.56] },
    HALF_SMASH: { label: 'ハーフスマッシュ', animation: 'SMASH', color: '#fb923c', depth: [3.30, 4.55], time: [0.85, 0.69] },
    DRIVE: { label: 'ドライブ', animation: 'DRIVE', color: '#facc15', depth: [4.3, 5.75], time: [1.03, 0.76] },
    HIGH_CLEAR: { label: 'ハイクリア', animation: 'CLEAR', color: '#38bdf8', depth: [5.45, 6.31], time: [1.42, 1.62] },
    LOB: { label: 'ロブ', animation: 'LIFT', color: '#22d3ee', depth: [4.8, 6.03], time: [1.32, 1.51] },
    CUT: { label: 'カット', animation: 'DROP', color: '#a78bfa', depth: [1.32, 2.21], time: [0.84, 0.77] },
    DROP: { label: 'ドロップ', animation: 'DROP', color: '#2dd4bf', depth: [1.55, 2.75], time: [0.95, 0.86] },
    HAIRPIN: { label: 'ヘアピン', animation: 'DROP', color: '#34d399', depth: [0.48, 1.12], time: [0.73, 0.64] },
  };
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = ([start, end], p) => start + (end - start) * p;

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

    const seconds = Math.max(0.065, (end.t - start.t) / 1000);
    const speed = distance / seconds;
    const diagonal = Math.abs(dx) >= up * 0.50;
    const horizontal = Math.abs(dx) >= Math.abs(up) * 1.35;
    const curved = bow > Math.max(0.055, distance * 0.11) && distance / path < 0.98;
    const power = clamp(speed / 3.1, 0.12, 1);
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

  function trajectory(stroke, halfWidth) {
    const shot = shots[stroke.type];
    return {
      x: stroke.aim * (halfWidth - 0.32),
      depth: lerp(shot.depth, stroke.power),
      time: lerp(shot.time, stroke.power),
    };
  }

  return { analyze, shots, trajectory };
})();
