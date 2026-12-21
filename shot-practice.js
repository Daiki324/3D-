// Gesture coordinates use the same units as the shot classifier.
const ShotPractice = (() => {
  const lessons = [
    { type: 'DRIVE', text: '右半分で、横へすばやくなぞります。線が長すぎるとサイドアウトになります。', points: [[0, 0], [0.39, -0.04]], ms: 195, height: 1.63, z: 2.8 },
    { type: 'DROP', text: '中くらいの長さを、ゆっくりまっすぐ上へ。', points: [[0, 0], [0.02, -0.27]], ms: 445, height: 1.86, z: 2.65 },
    { type: 'HAIRPIN', text: 'ネット際で、ごく短くゆっくり上へ。', points: [[0, 0], [0.02, -0.13]], ms: 285, height: 1.70, z: 1.00 },
    { type: 'CUT', text: '斜め上へ、短い弧をゆっくり描きます。', points: [[0, 0], [0.16, 0], [0.28, -0.09], [0.29, -0.29]], ms: 495, height: 2.10, z: 2.8 },
    { type: 'LOB', text: '左上か右上に向けて、大きく弧を描きます。', points: [[0, 0], [0.24, -0.02], [0.41, -0.18], [0.46, -0.54]], ms: 430, height: 1.05, z: 2.35 },
    { type: 'HIGH_CLEAR', text: '長い弧を描いて、始点のほぼ真上で離します。', points: [[0, 0], [-0.20, -0.14], [-0.20, -0.37], [0, -0.61]], ms: 620, height: 2.15, z: 3.4 },
    { type: 'HALF_SMASH', text: '中くらいの速さで長く上へ。左右に少し傾けると打ち分けられます。', points: [[0, 0], [-0.07, -0.46]], ms: 329, height: 2.27, z: 2.65 },
    { type: 'SMASH', text: '長く速く上へ。狙いたい側に線を少し傾けて離します。', points: [[0, 0], [0.08, -0.55]], ms: 222, height: 2.59, z: 2.15 },
    { type: 'JUMP_SMASH', text: 'ジャンプ中に長く速く上へ。線を少し傾けると左右を狙えます。', points: [[0, 0], [-0.08, -0.57]], ms: 223, height: 2.94, z: 2.2 },
  ];

  function draw(canvas, lesson, progress) {
    const ctx = canvas.getContext('2d');
    const scale = 90;
    const points = lesson.points.map(([x, y]) => [x * scale, y * scale]);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const ox = (canvas.width - Math.min(...xs) - Math.max(...xs)) / 2;
    const oy = (canvas.height - Math.min(...ys) - Math.max(...ys)) / 2;
    const color = Strokes.shots[lesson.type].color;
    const end = points.length - 1;
    const index = Math.min(end - 1, Math.floor(progress * end));
    const part = progress * end - index;
    const tipX = ox + points[index][0] + (points[index + 1][0] - points[index][0]) * part;
    const tipY = oy + points[index][1] + (points[index + 1][1] - points[index][1]) * part;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#394e61';
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x + ox, y + oy);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    for (let i = 1; i <= index; i++) ctx.lineTo(points[i][0] + ox, points[i][1] + oy);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox, oy, 5, 0, Math.PI * 2);
    ctx.fill();

    const [ax, ay] = points[end - 1];
    const [bx, by] = points[end];
    const angle = Math.atan2(by - ay, bx - ax);
    ctx.beginPath();
    ctx.moveTo(bx + ox, by + oy);
    ctx.lineTo(bx + ox - 9 * Math.cos(angle + 0.48), by + oy - 9 * Math.sin(angle + 0.48));
    ctx.lineTo(bx + ox - 9 * Math.cos(angle - 0.48), by + oy - 9 * Math.sin(angle - 0.48));
    ctx.closePath();
    ctx.fill();
  }

  return { lessons, draw };
})();
