// Lengths in metres, time in seconds and velocities in metres per second.
const ShuttlePhysics = (() => {
  const gravity = 9.81;
  const dragPerMetre = 0.20;
  const floor = 0.04;
  const radius = 0.045;
  const separation = 0.0001;
  const stepSize = 1 / 120;
  const maxFlight = 6;
  const axes = ['x', 'y', 'z'];
  const velocityAxes = ['vx', 'vy', 'vz'];

  function makeNet(courtWidth, top) {
    const width = courtWidth + 0.30;
    const height = 0.76;
    const bottom = top - height;
    const tape = { width: width + 0.02, height: 0.07, depth: 0.03 };
    const post = { x: width / 2, radius: 0.045, height: top + 0.08 };
    const bounds = (type, left, right, base, ceiling, halfDepth) => ({
      type,
      min: { x: left - radius, y: base - radius, z: -halfDepth - radius },
      max: { x: right + radius, y: ceiling + radius, z: halfDepth + radius },
    });
    return {
      width, height, bottom, top, tape, post,
      colliders: [
        bounds('tape', -tape.width / 2, tape.width / 2, top - tape.height / 2, top + tape.height / 2, tape.depth / 2),
        bounds('mesh', -width / 2, width / 2, bottom, top - tape.height / 2, 0),
        bounds('post', -post.x - post.radius, -post.x + post.radius, 0, post.height, post.radius),
        bounds('post', post.x - post.radius, post.x + post.radius, 0, post.height, post.radius),
      ],
    };
  }

  // Midpoint integration for gravity and quadratic drag. A descending shuttle
  // approaches its terminal speed instead of accelerating indefinitely.
  function integrate(body, time) {
    const initialDrag = dragPerMetre * Math.hypot(body.vx, body.vy, body.vz);
    const half = time / 2;
    const vx = body.vx * (1 - initialDrag * half);
    const vy = body.vy - (gravity + initialDrag * body.vy) * half;
    const vz = body.vz * (1 - initialDrag * half);
    const middleDrag = dragPerMetre * Math.hypot(vx, vy, vz);
    return {
      x: body.x + vx * time,
      y: body.y + vy * time,
      z: body.z + vz * time,
      vx: body.vx - middleDrag * vx * time,
      vy: body.vy - (gravity + middleDrag * vy) * time,
      vz: body.vz - middleDrag * vz * time,
    };
  }

  function sweepBox(from, to, box) {
    let enter = -Infinity;
    let leave = 1;
    let face;
    let normal;
    for (const axis of axes) {
      const delta = to[axis] - from[axis];
      if (Math.abs(delta) < 1e-10) {
        if (from[axis] < box.min[axis] || from[axis] > box.max[axis]) return null;
        continue;
      }
      const a = (box.min[axis] - from[axis]) / delta;
      const b = (box.max[axis] - from[axis]) / delta;
      const near = Math.min(a, b);
      if (near > enter) {
        enter = near;
        face = axis;
        normal = -Math.sign(delta);
      }
      leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) return null;
    }
    if (enter < 0 || !face) return null;
    return { fraction: enter, face, normal, type: box.type, box };
  }

  function firstCollision(from, to, net) {
    let closest = to.y <= floor && to.y < from.y
      ? { type: 'floor', fraction: Math.max(0, (from.y - floor) / (from.y - to.y)) }
      : null;
    if (net && (Math.abs(from.z) < 0.20 || Math.abs(to.z) < 0.20 || from.z * to.z < 0)) {
      for (const box of net.colliders) {
        const collision = sweepBox(from, to, box);
        if (collision && (!closest || collision.fraction < closest.fraction)) closest = collision;
      }
    }
    return closest;
  }

  function crossedBelowNet(from, to, net) {
    if (!net || Math.sign(from.z) === Math.sign(to.z) || from.z === 0) return false;
    const fraction = -from.z / (to.z - from.z);
    const x = from.x + (to.x - from.x) * fraction;
    const y = from.y + (to.y - from.y) * fraction;
    return Math.abs(x) < net.width / 2 && y + radius < net.bottom;
  }

  function bounce(body, collision, net) {
    const { type, face, normal, box } = collision;
    const glancingTape = type === 'tape' && face === 'z' && body.y >= net.top + net.tape.height / 2;
    if (glancingTape) {
      // A tape clip carries the shuttle over the top of the tape collider.
      body.vx *= 0.45;
      body.vy = Math.max(0.22, body.vy * 0.15);
      body.vz *= 0.31;
      body.y = Math.max(body.y, box.max.y + separation);
      body.z -= normal * separation;
      return;
    }

    if (face === 'y' && normal > 0 && Math.abs(body.vy) < 0.55) {
      // A shuttle settling on the narrow top falls off the nearer side.
      const edge = Math.sign(body.z || body.vz) || 1;
      body.z = edge > 0 ? box.max.z + separation : box.min.z - separation;
      body.vz = edge * Math.abs(body.vz) * 0.64;
      return;
    }

    const normalVelocity = 'v' + face;
    const restitution = type === 'mesh' ? 0.09 : type === 'post' ? 0.32 : 0.22;
    const tangentDamping = type === 'mesh' ? 0.32 : 0.64;
    for (const axis of velocityAxes) body[axis] *= axis === normalVelocity ? -restitution : tangentDamping;
    body[face] += normal * separation;
  }

  function advance(body, duration, net = null) {
    let remaining = duration;
    let contact = null;
    while (remaining > 1e-7) {
      const time = Math.min(remaining, stepSize);
      const next = integrate(body, time);
      const collision = firstCollision(body, next, net);
      if (!collision) {
        if (crossedBelowNet(body, next, net)) body.belowNet = true;
        Object.assign(body, next);
        remaining -= time;
        continue;
      }

      const impactTime = time * collision.fraction;
      for (const key of [...axes, ...velocityAxes]) body[key] += (next[key] - body[key]) * collision.fraction;
      if (collision.type === 'floor') {
        body.y = floor;
        body.vx = body.vy = body.vz = 0;
        return { landed: true, contact };
      }
      body.touchedNet = true;
      contact = collision.type;
      bounce(body, collision, net);
      remaining -= Math.max(impactTime, 0.00001);
    }
    return { landed: false, contact };
  }

  function forecast(body, net) {
    const prediction = { ...body };
    advance(prediction, maxFlight, net);
    return prediction;
  }

  function positionAfter(body, time, net) {
    const prediction = { ...body };
    advance(prediction, time, net);
    return prediction;
  }

  function launch(body, targetX, targetZ, angle, speedFactor = 1) {
    const dx = targetX - body.x;
    const dz = targetZ - body.z;
    const distance = Math.hypot(dx, dz);
    const horizontal = Math.cos(angle);
    const xPerSpeed = horizontal * dx / Math.max(distance, 0.001);
    const yPerSpeed = Math.sin(angle);
    const zPerSpeed = horizontal * dz / Math.max(distance, 0.001);
    const trial = {};

    // Aim using the unobstructed flight. Obstacles participate only after launch,
    // so a shot aimed too low still hits the net instead of acquiring extra lift.
    let low = 0;
    let high = 95;
    for (let i = 0; i < 15; i++) {
      const speed = (low + high) / 2;
      Object.assign(trial, body, {
        vx: xPerSpeed * speed,
        vy: yPerSpeed * speed,
        vz: zPerSpeed * speed,
      });
      advance(trial, maxFlight);
      if (Math.hypot(trial.x - body.x, trial.z - body.z) < distance) low = speed;
      else high = speed;
    }

    const speed = (low + high) / 2 * speedFactor;
    body.vx = xPerSpeed * speed;
    body.vy = yPerSpeed * speed;
    body.vz = zPerSpeed * speed;
    body.touchedNet = false;
    body.belowNet = false;
    return Math.hypot(body.vx, body.vy, body.vz);
  }

  function launchWithNetAssist(body, targetX, targetZ, angle, speedFactor, net) {
    const speed = launch(body, targetX, targetZ, angle, speedFactor);
    const landing = forecast(body, net);
    const reachesOtherSide = spot => spot.z * targetZ > 0 && !spot.belowNet;
    if (reachesOtherSide(landing)) return { speed, landing };

    // Rescue marginal shots at launch so the net and the landing marker share one flight.
    const trial = { ...body };
    const maxAngle = angle < 0 ? Math.max(angle, -Math.PI / 180) : Math.PI * 0.37;
    for (const lift of [5, 10, 15]) {
      const adjusted = Math.min(maxAngle, angle + lift * Math.PI / 180);
      if (adjusted <= angle) break;
      const adjustedSpeed = launch(trial, targetX, targetZ, adjusted, speedFactor);
      const adjustedLanding = forecast(trial, net);
      if (reachesOtherSide(adjustedLanding)) {
        Object.assign(body, trial);
        return { speed: adjustedSpeed, landing: adjustedLanding };
      }
      if (adjusted === maxAngle) break;
    }
    return { speed, landing };
  }

  return { floor, makeNet, launch, launchWithNetAssist, advance, forecast, positionAfter };
})();
