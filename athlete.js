/* global THREE, ATHLETE_HEADS */
const Athlete = (() => {
  const clamp = THREE.MathUtils.clamp;
  const mix = THREE.MathUtils.lerp;
  const smooth = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const down = new THREE.Vector3(0, -1, 0);
  const forward = new THREE.Vector3(0, 0, -1);
  const thighLength = 0.425;
  const shinLength = 0.405;
  const ankleHeight = 0.082;

  function mesh(parent, geometry, material) {
    const part = new THREE.Mesh(geometry, material);
    part.castShadow = true;
    parent.add(part);
    return part;
  }

  function ellipsoid(parent, material, x, y, z, width, height, depth) {
    const part = mesh(parent, new THREE.SphereGeometry(1, 18, 12), material);
    part.position.set(x, y, z);
    part.scale.set(width, height, depth);
    return part;
  }

  // Elliptical sections from bottom to top. Depth and center vary along the body.
  function contour(rings, segments = 24, fold = 0) {
    const positions = [];
    const uvs = [];
    const indices = [];
    rings.forEach(([y, width, depth, centerZ = 0], row) => {
      for (let i = 0; i < segments; i++) {
        const angle = i * Math.PI * 2 / segments;
        const wrinkle = 1 + fold * Math.sin(angle * 5 + row * 0.82);
        positions.push(
          Math.sin(angle) * width * wrinkle,
          y + Math.cos(angle * 3 - row * 0.57) * fold * 0.12,
          centerZ - Math.cos(angle) * depth * wrinkle,
        );
        uvs.push(i / segments, row / (rings.length - 1));
        if (row + 1 === rings.length) continue;
        const a = row * segments + i;
        const b = row * segments + (i + 1) % segments;
        indices.push(a, a + segments, b, b, a + segments, b + segments);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  const fabricCanvas = document.createElement('canvas');
  fabricCanvas.width = fabricCanvas.height = 64;
  const fabricContext = fabricCanvas.getContext('2d');
  fabricContext.fillStyle = '#e7e7e7';
  fabricContext.fillRect(0, 0, 64, 64);
  for (let row = 0; row < 64; row += 2) {
    fabricContext.fillStyle = '#c9c9c9';
    for (let x = (row % 4); x < 64; x += 4) fabricContext.fillRect(x, row, 2, 1);
  }
  const fabric = new THREE.CanvasTexture(fabricCanvas);
  fabric.wrapS = fabric.wrapT = THREE.RepeatWrapping;
  fabric.repeat.set(5, 5);

  function headGeometry(data) {
    function bytes(encoded) {
      return Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0)).buffer;
    }
    const position = Float32Array.from(new Int16Array(bytes(data.positions)), (value) => value * 0.0001);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(data.indices)), 1));
    geometry.computeVertexNormals();
    return geometry;
  }

  function buildHead(group, profile, skin, hair, dark) {
    const face = headGeometry(profile.head);
    const facePosition = face.getAttribute('position');
    const colors = [];
    const skinColor = new THREE.Color(1, 1, 1);
    for (let i = 0; i < facePosition.count; i++) {
      const x = Math.abs(facePosition.getX(i));
      const y = facePosition.getY(i);
      const z = facePosition.getZ(i);
      const front = smooth((-z - 0.062) / 0.035);
      const brow = y - (0.183 - (x - 0.035) ** 2 * 8);
      const eyebrow = Math.exp(-((brow / 0.004) ** 2)) * front *
        smooth((x - 0.013) / 0.009) * smooth((0.062 - x) / 0.014);
      const lip = Math.exp(-(((y - 0.111) / 0.007) ** 2)) * front * smooth((0.032 - x) / 0.014);
      skinColor.setRGB(1 - eyebrow * 0.68, 1 - eyebrow * 0.73 - lip * 0.16, 1 - eyebrow * 0.72 - lip * 0.10);
      colors.push(skinColor.r, skinColor.g, skinColor.b);
    }
    face.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const faceMaterial = skin.clone();
    faceMaterial.vertexColors = true;
    mesh(group, face, faceMaterial);
    mesh(group, headGeometry(profile.hair), hair);

    const sclera = new THREE.MeshStandardMaterial({ color: '#dcd7cd', roughness: 0.38 });
    for (const [x, y, z, rx, ry, rz] of profile.eyes) {
      ellipsoid(group, sclera, x, y, z + 0.0018, rx, ry, rz);
      ellipsoid(group, dark, x, y, z - rz + 0.0024, 0.0055, 0.0055, 0.0018);
    }
  }

  function articulatedLimb(parent, geometry, material, upperLength, blendWidth, x, y) {
    const upper = new THREE.Bone();
    const hinge = new THREE.Bone();
    hinge.position.y = -upperLength;
    upper.add(hinge);

    const positions = geometry.getAttribute('position');
    const indices = [];
    const weights = [];
    for (let i = 0; i < positions.count; i++) {
      const lower = smooth((-positions.getY(i) - upperLength + blendWidth) / (2 * blendWidth));
      indices.push(0, 1, 0, 0);
      weights.push(1 - lower, lower, 0, 0);
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    const limb = new THREE.SkinnedMesh(geometry, material);
    limb.add(upper);
    limb.bind(new THREE.Skeleton([upper, hinge]));
    limb.position.set(x, y, 0);
    limb.castShadow = true;
    limb.frustumCulled = false;
    parent.add(limb);
    return { upper, hinge };
  }

  function create(uniform, profile, racketTexture, facing = 0) {
    const standard = (color, roughness, map) => new THREE.MeshStandardMaterial({ color, roughness, map });
    const skin = standard(uniform.skin, 0.63, null);
    const skinning = skin.clone();
    skinning.skinning = true;
    const jersey = standard(uniform.jersey, 0.88, fabric);
    const accent = standard(uniform.accent, 0.79, fabric);
    const seam = standard(uniform.panel, 0.85, fabric);
    const shorts = standard(uniform.shorts, 0.89, fabric);
    const sock = standard('#d7deeb', 0.90, fabric);
    const sole = standard('#e4e7e5', 0.71, null);
    const tread = standard('#566064', 0.9, null);
    const shoe = standard(uniform.shoe, 0.61, fabric);
    const hair = standard(uniform.hair, 0.79, null);
    const dark = standard('#211816', 0.42, null);
    const root = new THREE.Group();
    root.rotation.y = facing;
    const pelvis = new THREE.Group();
    const torso = new THREE.Group();
    root.add(pelvis);
    pelvis.add(torso);

    mesh(pelvis, contour([
      [-0.15, 0.112, 0.064], [-0.10, 0.158, 0.096, 0.012],
      [-0.04, 0.178, 0.115, 0.013], [0.045, 0.163, 0.101, 0.006],
      [0.08, 0.151, 0.090, 0.004],
    ], 24, 0.018), shorts);

    const shirt = mesh(torso, contour([
      [0.027, 0.171, 0.111, 0.007], [0.067, 0.160, 0.106, 0.006],
      [0.13, 0.152, 0.095, 0.002], [0.21, 0.165, 0.101, 0.001],
      [0.30, 0.187, 0.117, -0.005], [0.37, 0.210, 0.121, -0.004],
      [0.425, 0.208, 0.100, 0.004], [0.463, 0.145, 0.082, 0.004],
      [0.488, 0.070, 0.062, 0.006], [0.491, 0.057, 0.055, 0.006],
    ], 32, 0.022), [jersey, seam]);
    const geometry = shirt.geometry;
    for (let row = 0; row < 9; row++) {
      for (let segment = 0; segment < 32; segment++) {
        const sidePanel = (segment >= 6 && segment <= 9) || (segment >= 22 && segment <= 25);
        geometry.addGroup((row * 32 + segment) * 6, 6, sidePanel ? 1 : 0);
      }
    }
    // Batch both fabrics into two draw calls.
    const panels = [[], []];
    const shirtIndices = geometry.index.array;
    for (const group of geometry.groups) {
      for (let index = group.start; index < group.start + group.count; index++) {
        panels[group.materialIndex].push(shirtIndices[index]);
      }
    }
    geometry.setIndex(panels.flat());
    geometry.clearGroups();
    geometry.addGroup(0, panels[0].length, 0);
    geometry.addGroup(panels[0].length, panels[1].length, 1);

    mesh(torso, contour([
      [0.465, 0.078, 0.067, 0.006], [0.478, 0.075, 0.066, 0.006],
      [0.493, 0.060, 0.056, 0.006], [0.496, 0.058, 0.055, 0.006],
    ]), accent);

    const head = new THREE.Group();
    head.position.set(0, 0.479, -0.008);
    torso.add(head);
    buildHead(head, profile, skin, hair, dark);

    function buildArm(side) {
      const arm = articulatedLimb(torso, contour([
        [-0.549, 0.024, 0.021, -0.002], [-0.514, 0.026, 0.024],
        [-0.450, 0.032, 0.031, 0.002], [-0.388, 0.044, 0.040, 0.004],
        [-0.344, 0.042, 0.039, 0.005], [-0.299, 0.040, 0.039, 0.003],
        [-0.267, 0.044, 0.046, 0.001], [-0.214, 0.050, 0.051, -0.005],
        [-0.155, 0.055, 0.055, -0.007], [-0.073, 0.055, 0.058],
        [-0.016, 0.045, 0.050], [0.02, 0.019, 0.025],
      ]), skinning, 0.294, 0.060, side * 0.191, 0.403);
      mesh(arm.upper, contour([
        [-0.139, 0.057, 0.057, -0.005], [-0.11, 0.062, 0.059, -0.004],
        [-0.058, 0.072, 0.072], [-0.008, 0.075, 0.077],
        [0.037, 0.051, 0.058, 0.007], [0.056, 0.024, 0.032, 0.007],
        [0.060, 0.004, 0.004, 0.007],
      ], 24, 0.028), jersey);
      mesh(arm.upper, contour([
        [-0.144, 0.057, 0.059, -0.005], [-0.128, 0.061, 0.060, -0.005],
      ], 24, 0.018), accent);
      const hand = new THREE.Group();
      hand.position.y = -0.245;
      arm.hinge.add(hand);
      ellipsoid(hand, skin, 0, -0.033, -0.001, 0.036, 0.049, 0.020);
      for (let finger = 0; finger < 4; finger++) {
        const joint = ellipsoid(hand, skin, side * (finger * 0.014 - 0.021), -0.069,
          side === 1 ? -0.012 : -0.005, 0.009, 0.022 - Math.abs(finger - 1) * 0.002, 0.010);
        joint.rotation.x = side === 1 ? -0.83 : -0.31;
      }
      const thumb = ellipsoid(hand, skin, -side * 0.031, -0.032, -0.015, 0.011, 0.026, 0.011);
      thumb.rotation.z = -side * 0.56;
      return { ...arm, hand };
    }

    const right = buildArm(1);
    const left = buildArm(-1);
    const racket = new THREE.Group();
    racket.position.set(0, -0.055, -0.016);
    right.hand.add(racket);
    const handleMaterial = standard('#171c22', 0.84, null);
    const shaftMaterial = standard('#c0c9d1', 0.28, null);
    shaftMaterial.metalness = 0.62;
    const frameMaterial = standard(uniform.accent, 0.47, null);
    mesh(racket, new THREE.CylinderGeometry(0.013, 0.015, 0.143, 12), handleMaterial).position.y = 0.021;
    mesh(racket, new THREE.CylinderGeometry(0.0057, 0.008, 0.31, 10), shaftMaterial).position.y = 0.237;
    const frame = mesh(racket, new THREE.TorusGeometry(0.112, 0.008, 10, 36), frameMaterial);
    frame.scale.set(0.86, 1.22, 1);
    frame.position.y = 0.524;
    const strings = new THREE.Mesh(new THREE.CircleGeometry(0.108, 36), new THREE.MeshBasicMaterial({
      map: racketTexture, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    }));
    strings.scale.copy(frame.scale);
    strings.position.copy(frame.position);
    racket.add(strings);

    function buildLeg(side) {
      const hipX = side * 0.097;
      const leg = articulatedLimb(pelvis, contour([
        [-0.838, 0.040, 0.039], [-0.801, 0.039, 0.038], [-0.738, 0.045, 0.048, 0.003],
        [-0.665, 0.050, 0.058, 0.015], [-0.584, 0.061, 0.069, 0.017],
        [-0.524, 0.064, 0.067, 0.012], [-0.467, 0.057, 0.056, 0.002],
        [-0.425, 0.052, 0.056, -0.007], [-0.383, 0.058, 0.064, -0.006],
        [-0.322, 0.071, 0.073], [-0.263, 0.078, 0.085],
        [-0.179, 0.084, 0.095, 0.003], [-0.055, 0.088, 0.099, 0.008],
        [0.047, 0.081, 0.092, 0.004],
      ]), skinning, thighLength, 0.071, hipX, -0.035);
      mesh(leg.upper, contour([
        [-0.262, 0.084, 0.095, 0.006], [-0.240, 0.091, 0.098, 0.004],
        [-0.175, 0.094, 0.104, 0.001], [-0.084, 0.098, 0.109, 0.009],
        [-0.019, 0.093, 0.114, 0.012], [0.048, 0.084, 0.096, 0.008],
      ], 24, 0.027), shorts);
      mesh(leg.upper, contour([
        [-0.259, 0.086, 0.096, 0.006], [-0.246, 0.090, 0.098, 0.005],
      ], 24, 0.025), seam);
      mesh(leg.hinge, contour([
        [-0.419, 0.042, 0.041], [-0.383, 0.042, 0.042], [-0.334, 0.045, 0.047, 0.002],
        [-0.304, 0.050, 0.052, 0.004], [-0.292, 0.049, 0.052, 0.004],
      ]), sock);

      const foot = new THREE.Group();
      foot.position.y = -shinLength;
      leg.hinge.add(foot);
      mesh(foot, contour([
        [-0.082, 0.046, 0.112, -0.064], [-0.075, 0.057, 0.132, -0.066],
        [-0.065, 0.059, 0.135, -0.066], [-0.051, 0.058, 0.130, -0.067],
      ]), sole);
      mesh(foot, contour([
        [-0.083, 0.044, 0.108, -0.069], [-0.079, 0.054, 0.131, -0.068],
      ]), tread);
      mesh(foot, contour([
        [-0.059, 0.056, 0.132, -0.067], [-0.038, 0.055, 0.127, -0.067],
        [-0.014, 0.049, 0.106, -0.053], [0.012, 0.043, 0.069, -0.024],
        [0.034, 0.042, 0.040, 0.001], [0.038, 0.036, 0.038, 0.005],
      ]), shoe);
      for (let i = 0; i < 4; i++) {
        const lace = ellipsoid(foot, sole, 0, 0.016 - i * 0.007, -0.075 - i * 0.017, 0.024, 0.003, 0.004);
        lace.rotation.y = 0.13 * side;
      }
      return { ...leg, foot, hipX };
    }
    const legs = [buildLeg(-1), buildLeg(1)];
    return { root, pelvis, torso, head, left, right, racket, frame, legs, facing, phase: 0, moveX: 0, moveZ: 0 };
  }

  const axis = new THREE.Vector3(1, 0, 0);
  const direction = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const upperDir = new THREE.Vector3();
  const lowerDir = new THREE.Vector3();
  const inverse = new THREE.Quaternion();
  const footLocal = new THREE.Quaternion();
  const euler = new THREE.Euler();

  function poseLeg(leg, x, y, z, pelvisY, toeOut, pitch) {
    direction.set(x - leg.hipX, y - pelvisY + 0.035, z);
    const actualDistance = direction.length();
    const distance = clamp(actualDistance, 0.18, thighLength + shinLength - 0.001);
    direction.divideScalar(actualDistance || 1);
    bend.copy(forward).addScaledVector(direction, -forward.dot(direction)).normalize();
    const midpoint = (thighLength ** 2 - shinLength ** 2 + distance ** 2) / (2 * distance);
    const kneeHeight = Math.sqrt(Math.max(0, thighLength ** 2 - midpoint ** 2));
    upperDir.copy(direction).multiplyScalar(midpoint).addScaledVector(bend, kneeHeight);
    lowerDir.copy(direction).multiplyScalar(distance).sub(upperDir);
    leg.upper.quaternion.setFromUnitVectors(down, upperDir.normalize());
    inverse.copy(leg.upper.quaternion).invert();
    leg.hinge.quaternion.setFromUnitVectors(down, lowerDir.normalize().applyQuaternion(inverse));
    footLocal.setFromEuler(euler.set(0, toeOut, 0));
    footLocal.multiply(footPitch.setFromAxisAngle(axis, pitch));
    leg.foot.quaternion.copy(leg.hinge.quaternion).invert().multiply(inverse).multiply(footLocal);
  }
  const footPitch = new THREE.Quaternion();

  // Positive shoulder pitch lifts the racket in front of the body (-Z).
  // Values: torso pitch, torso turn, shoulder pitch/spread, elbow, wrist pitch/roll, off-arm pitch.
  const swings = {
    SMASH: [
      [0.32, [0.12, -0.70, 2.20, 0.35, 1.07, -2.62, -0.13, 1.75]],
      [0.52, [-0.11, 0.17, 2.57, 0.31, 0.22, -2.51, -0.28, 0.78]],
      [0.74, [-0.34, 0.60, 0.68, -0.38, 0.48, -2.29, 0.48, 0.27]],
    ],
    CLEAR: [
      [0.34, [0.05, -0.55, 2.00, 0.41, 1.14, -2.58, -0.14, 1.47]],
      [0.55, [-0.10, 0.13, 2.42, 0.24, 0.29, -2.24, -0.24, 0.78]],
      [0.76, [-0.24, 0.43, 1.02, -0.16, 0.65, -2.38, 0.32, 0.40]],
    ],
    DRIVE: [
      [0.30, [-0.19, -0.40, 0.84, 0.74, 0.98, -2.07, -0.9, 0.95]],
      [0.52, [-0.24, 0.05, 1.21, 0.57, 0.42, -1.65, -0.93, 0.52]],
      [0.73, [-0.21, 0.37, 1.17, -0.10, 0.51, -1.95, 0.29, 0.42]],
    ],
    DROP: [
      [0.33, [-0.24, -0.19, 0.84, 0.48, 0.92, -1.89, -0.53, 0.88]],
      [0.56, [-0.43, 0.04, 0.52, 0.31, 0.29, -1.26, -0.46, 0.51]],
      [0.75, [-0.28, 0.14, 0.94, 0.24, 0.49, -1.81, -0.39, 0.49]],
    ],
    LIFT: [
      [0.29, [-0.29, -0.35, 0.06, 0.62, 0.38, 0.67, -0.42, 0.71]],
      [0.53, [-0.45, 0.05, 0.50, 0.31, 0.23, 1.16, -0.30, 0.48]],
      [0.76, [-0.13, 0.33, 1.41, 0.18, 0.71, 2.46, 0.04, 0.41]],
    ],
    SERVE: [
      [0.35, [-0.14, -0.41, 0.02, 0.46, 0.38, 0.83, -0.44, 0.81]],
      [0.55, [-0.18, 0.07, 0.54, 0.23, 0.34, 1.18, -0.27, 0.88]],
      [0.77, [-0.08, 0.25, 1.13, 0.21, 0.64, 2.78, 0.10, 0.49]],
    ],
  };

  function blendSwing(base, keys, progress) {
    let startTime = 0;
    let start = base;
    for (const [endTime, end] of [...keys, [1, base]]) {
      if (progress <= endTime) {
        const t = smooth((progress - startTime) / (endTime - startTime));
        return start.map((value, index) => mix(value, end[index], t));
      }
      startTime = endTime;
      start = end;
    }
    return base;
  }

  function update(rig, entity, shuttle, dt) {
    entity.animTime += dt;
    entity.landSquash = Math.max(0, entity.landSquash - dt * 2.3);
    entity.swingTimer = Math.max(0, entity.swingTimer - dt);
    const t = entity.animTime;
    const facing = Math.cos(rig.facing);
    const damp = 1 - Math.exp(-dt * 13);
    rig.moveX = mix(rig.moveX, entity.vx * facing, damp);
    rig.moveZ = mix(rig.moveZ, entity.vz * facing, damp);
    const speed = Math.hypot(rig.moveX, rig.moveZ);
    const moving = smooth(speed / 1.5);
    const stride = mix(0.55, 0.99, Math.min(1, speed / 5.6));
    if (entity.grounded) rig.phase = (rig.phase + dt * speed / stride) % 1;
    const sway = Math.sin(rig.phase * Math.PI * 2) * moving;
    const sideLean = clamp(-rig.moveX * 0.038, -0.24, 0.24);
    const ready = [-0.23 - moving * 0.06, sway * 0.18, 0.74 + sway * 0.14, 0.24, 1.29, -2.23, -0.30, 0.72 - sway * 0.27];
    const progress = 1 - entity.swingTimer / entity.swingDuration;
    const swing = swings[entity.swingType] || swings.CLEAR;
    const [lean, turn, shoulder, spread, elbow, wrist, roll, offArm] =
      entity.swingTimer > 0 ? blendSwing(ready, swing, progress) : ready;
    const contact = entity.swingTimer > 0 ? Math.sin(progress * Math.PI) ** 2 : 0;
    const low = entity.swingType === 'DROP' || entity.swingType === 'LIFT';
    const overhead = entity.swingType === 'SMASH' || entity.swingType === 'CLEAR';
    const lunge = low ? contact : contact * 0.25;
    const flight = entity.grounded ? 0 : smooth(entity.y / 0.37);

    rig.root.position.set(entity.x, entity.y, entity.z);
    const pelvisY = 0.855 + 0.008 * Math.sin(t * 3.3) + Math.abs(sway) * 0.016
      - entity.landSquash * 0.42 - 0.11 * lunge + flight * 0.031;
    rig.pelvis.position.set(0, pelvisY, 0);
    const aimX = clamp((shuttle.x - entity.x) * facing, -1.35, 1.35);
    const aimZ = Math.max(0.45, (entity.z - shuttle.z) * facing);
    const gaze = clamp(-Math.atan2(aimX, aimZ), -0.58, 0.58);
    rig.torso.rotation.set(lean + flight * (entity.vy > 0 ? 0.16 : -0.04), turn + gaze * 0.25, sideLean);
    rig.head.rotation.set(clamp((shuttle.y - entity.y - 1.58) * 0.28 - lean * 0.54, -0.38, 0.48), gaze * 0.68 - turn * 0.35, -sideLean * 0.55);
    rig.right.upper.rotation.set(shoulder, contact * (entity.swingAim || 0) * -0.34, spread);
    rig.right.hinge.rotation.x = elbow;
    rig.left.upper.rotation.set(offArm + flight * 0.33, 0.14, -0.31 - lunge * 0.45);
    rig.left.hinge.rotation.x = 1.04 + 0.21 * (1 - contact);
    rig.racket.rotation.set(wrist, 0.20 + contact * (entity.swingAim || 0) * 0.39, roll);

    rig.legs.forEach((leg, index) => {
      const side = index * 2 - 1;
      const step = (rig.phase + index * 0.5) % 1;
      const planted = step < 0.61;
      const stepT = planted ? step / 0.61 : (step - 0.61) / 0.39;
      const offset = planted ? 0.5 - stepT : smooth(stepT) - 0.5;
      const footTravel = stride * 0.61 * offset * moving;
      const dx = rig.moveX / Math.max(0.4, speed) * footTravel;
      const dz = rig.moveZ / Math.max(0.4, speed) * footTravel;
      const lift = planted ? 0 : Math.sin(stepT * Math.PI) * 0.15 * moving;
      const x = side * (0.196 - moving * 0.043) + dx + side * lunge * 0.07;
      const z = -side * 0.10 + dz - (side > 0 ? lunge * 0.28 : -lunge * 0.12);
      const airBend = flight * (side > 0 && overhead ? 0.27 : 0.18);
      poseLeg(leg, x, ankleHeight + lift + airBend, z + airBend * 0.67, pelvisY,
        -side * 0.15 + rig.moveX * 0.023, lift * 1.3 - flight * 0.29);
    });
  }

  return { create, update };
})();
