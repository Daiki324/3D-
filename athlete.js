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
  function contour(rings, segments = 24, fold = 0, shape) {
    const positions = [];
    const uvs = [];
    const indices = [];
    rings.forEach(([y, width, depth, centerZ = 0], row) => {
      for (let i = 0; i < segments; i++) {
        const angle = i * Math.PI * 2 / segments;
        const wrinkle = 1 + fold * Math.sin(angle * 5 + row * 0.82);
        const x = Math.sin(angle) * width * wrinkle;
        const height = y + Math.cos(angle * 3 - row * 0.57) * fold * 0.12;
        const z = centerZ - Math.cos(angle) * depth * wrinkle;
        positions.push(x, height, z + (shape ? shape(x, height, z) : 0));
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
      const lip = Math.exp(-(((y - 0.111) / 0.006) ** 2)) * front * smooth((0.030 - x) / 0.012);
      const cheek = Math.exp(-(((x - 0.055) / 0.023) ** 2 + ((y - 0.142) / 0.021) ** 2)) * front;
      const eyeSocket = Math.exp(-(((x - 0.033) / 0.025) ** 2 + ((y - 0.157) / 0.010) ** 2)) * front;
      const jawShadow = smooth((0.093 - y) / 0.075) * smooth((z + 0.03) / 0.11);
      skinColor.setRGB(
        1 - eyebrow * 0.68 - eyeSocket * 0.075 - jawShadow * 0.12,
        1 - eyebrow * 0.73 - lip * 0.19 - cheek * 0.09 - eyeSocket * 0.11 - jawShadow * 0.15,
        1 - eyebrow * 0.72 - lip * 0.13 - cheek * 0.08 - eyeSocket * 0.085 - jawShadow * 0.13,
      );
      colors.push(skinColor.r, skinColor.g, skinColor.b);
    }
    face.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const faceMaterial = skin.clone();
    faceMaterial.vertexColors = true;
    mesh(group, face, faceMaterial);
    const hairstyle = headGeometry(profile.hair);
    const hairPosition = hairstyle.getAttribute('position');
    const shades = [];
    for (let i = 0; i < hairPosition.count; i++) {
      const x = hairPosition.getX(i);
      const y = hairPosition.getY(i);
      const z = hairPosition.getZ(i);
      const grain = Math.sin(x * 290 + z * 140 + y * 97) * Math.sin(z * 170 - y * 110);
      const light = 0.83 + 0.11 * grain + 0.10 * smooth((y - 0.18) / 0.09);
      shades.push(light, light, light);
    }
    hairstyle.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
    hair.vertexColors = true;
    mesh(group, hairstyle, hair);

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
    jersey.bumpMap = fabric;
    jersey.bumpScale = 0.0014;
    const accent = standard(uniform.accent, 0.79, fabric);
    const seam = standard(uniform.panel, 0.85, fabric);
    const shorts = standard(uniform.shorts, 0.89, fabric);
    const sock = standard('#d7deeb', 0.90, fabric);
    const sole = standard('#e4e7e5', 0.71, null);
    const tread = standard('#566064', 0.9, null);
    const shoe = standard(uniform.shoe, 0.61, fabric);
    const hair = standard(uniform.hair, profile === ATHLETE_HEADS.player ? 0.66 : 0.83, null);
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
      [0.010, 0.180, 0.123, 0.009], [0.029, 0.178, 0.121, 0.009], [0.061, 0.167, 0.109, 0.008],
      [0.13, 0.155, 0.095, 0.004], [0.21, 0.172, 0.103, 0.001],
      [0.30, 0.190, 0.115, -0.004], [0.37, 0.208, 0.118, -0.006],
      [0.423, 0.204, 0.101, 0.003], [0.459, 0.151, 0.081, 0.005],
      [0.483, 0.073, 0.064, 0.008], [0.491, 0.057, 0.055, 0.008],
    ], 32, 0.033, (x, y, z) => {
      // Give the jersey volume at the shoulder blades, rib cage and chest.
      const back = Math.exp(-(((Math.abs(x) - 0.103) / 0.056) ** 2 + ((y - 0.349) / 0.073) ** 2));
      const chest = Math.exp(-(((Math.abs(x) - 0.082) / 0.068) ** 2 + ((y - 0.368) / 0.073) ** 2));
      return 0.015 * back * smooth(z / 0.095) - 0.013 * chest * smooth(-z / 0.095);
    }), [jersey, seam]);
    const geometry = shirt.geometry;
    for (let row = 0; row < geometry.index.count / (32 * 6); row++) {
      for (let segment = 0; segment < 32; segment++) {
        const sidePanel = row === 0 || (segment >= 6 && segment <= 9) || (segment >= 22 && segment <= 25);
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
      return {
        ...leg, foot, hipX, side,
        anchor: new THREE.Vector2(), liftOff: new THREE.Vector2(),
        target: new THREE.Vector2(), position: new THREE.Vector2(),
        stepTime: 0, stepDuration: 0,
      };
    }
    const legs = [buildLeg(-1), buildLeg(1)];
    return { root, pelvis, torso, head, left, right, racket, frame, legs, facing, moveX: 0, moveZ: 0 };

  }

  const axis = new THREE.Vector3(1, 0, 0);
  const direction = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const upperDir = new THREE.Vector3();
  const lowerDir = new THREE.Vector3();
  const inverse = new THREE.Quaternion();
  const footLocal = new THREE.Quaternion();
  const euler = new THREE.Euler();

  function poseLeg(leg, x, y, z, pelvis, toeOut, pitch) {
    direction.set(x - leg.hipX - pelvis.x, y - pelvis.y + 0.035, z - pelvis.z);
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
    OVERHEAD_DROP: [
      [0.31, [0.05, -0.47, 2.01, 0.33, 1.05, -2.48, -0.18, 1.40]],
      [0.52, [-0.09, 0.05, 2.50, 0.25, 0.34, -2.33, -0.26, 0.76]],
      [0.75, [-0.21, 0.26, 1.52, 0.02, 0.52, -2.29, 0.19, 0.43]],
    ],
    BACKHAND: [
      [0.31, [-0.21, 0.44, 0.89, -0.59, 1.12, -1.87, 0.82, 0.82]],
      [0.52, [-0.27, 0.21, 1.09, -0.66, 0.54, -1.87, 0.43, 0.51]],
      [0.74, [-0.20, -0.14, 1.40, -0.38, 0.60, -2.07, -0.27, 0.46]],
    ],
    BACKHAND_OVERHEAD: [
      [0.31, [0.02, 0.77, 1.83, -0.57, 1.25, -2.31, 0.80, 0.98]],
      [0.52, [-0.09, 0.45, 2.53, -0.43, 0.26, -2.48, 0.36, 0.63]],
      [0.76, [-0.23, -0.20, 1.42, -0.21, 0.62, -2.04, -0.28, 0.39]],
    ],
    BACKHAND_UNDERARM: [
      [0.31, [-0.28, 0.47, 0.30, -0.62, 0.80, 0.36, 0.70, 0.69]],
      [0.52, [-0.37, 0.25, 0.65, -0.52, 0.29, 1.05, 0.42, 0.51]],
      [0.76, [-0.19, -0.09, 1.10, -0.24, 0.58, 1.98, -0.27, 0.39]],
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
        return start.map((value, i) => mix(value, end[i], t));
      }
      startTime = endTime;
      start = end;
    }
    return base;
  }

  function resetFeet(rig, x, z) {
    rig.legs.forEach((leg) => {
      leg.anchor.set(x + leg.side * 0.192, z - leg.side * 0.082);
      leg.position.copy(leg.anchor);
      leg.stepDuration = 0;
    });
  }

  function updateFeet(rig, entity, dt, speed, lunge, reachX, reachZ, flight, overhead) {
    const facing = Math.cos(rig.facing);
    const x = entity.x * facing;
    const z = entity.z * facing;
    const reset = !rig.footRoot || Math.hypot(x - rig.footRoot.x, z - rig.footRoot.y) > 0.75;
    if (!rig.footRoot) rig.footRoot = new THREE.Vector2();
    rig.footRoot.set(x, z);
    if (reset || (entity.grounded && !rig.wasGrounded)) resetFeet(rig, x, z);
    rig.wasGrounded = entity.grounded;

    if (!entity.grounded) {
      for (const leg of rig.legs) {
        leg.stepDuration = 0;
        const leading = leg.side < 0 ? 1 : -1;
        const scissors = overhead ? smooth((0.9 - entity.vy) / 3.4) * leading : 0;
        poseLeg(leg, leg.side * (0.176 + flight * 0.04),
          ankleHeight + flight * (0.14 + 0.08 * leading + 0.04 * scissors),
          -leg.side * 0.085 + flight * (0.13 + scissors * 0.21), rig.pelvis.position,
          -leg.side * 0.13, -0.22 * flight);
      }
      return;
    }

    const stepPhase = entity.returnStepPhase ?? 0;
    const stride = stepPhase > 0 ? Math.floor(stepPhase) : -1;
    const firstFoot = Math.abs(reachX) > 0.22 ? Math.sign(reachX) : reachZ > 0 ? -1 : 1;
    const forcedFoot = stride >= 0 ? rig.legs.find(leg => leg.side === (stride === 0 ? firstFoot : -firstFoot)) : null;
    if (forcedFoot && rig.returnStride !== stride) {
      for (const leg of rig.legs) {
        if (leg.stepDuration > 0) leg.anchor.copy(leg.position);
        leg.stepDuration = 0;
      }
      forcedFoot.liftOff.copy(forcedFoot.anchor);
    }
    rig.returnStride = stride;
    let swinging = forcedFoot ?? rig.legs.find((leg) => leg.stepDuration > 0);
    let next = null;
    let largestLag = 0;
    const stanceWidth = mix(0.190, 0.160, smooth(speed / 4));
    const stepThreshold = 0.105 + Math.min(speed, 5.6) * 0.038;
    const leadFactor = Math.min(0.16, 0.31 / Math.max(0.3, speed));
    for (const leg of rig.legs) {
      const racketFoot = leg.side > 0 ? 1 : 0;
      const lateral = reachX * lunge * (racketFoot ? 0.30 : -0.06);
      const forward = reachZ * lunge * (racketFoot ? 0.33 : -0.08);
      const neutralX = x + leg.side * stanceWidth + lateral;
      const neutralZ = z - leg.side * 0.092 + forward;
      const lag = Math.hypot(leg.anchor.x - neutralX, leg.anchor.y - neutralZ);
      leg.target.set(neutralX + rig.moveX * leadFactor, neutralZ + rig.moveZ * leadFactor);
      if (lag > largestLag) {
        largestLag = lag;
        next = leg;
      }
    }
    if (!swinging && next && largestLag > stepThreshold) {
      swinging = next;
      swinging.liftOff.copy(swinging.anchor);
      swinging.stepTime = 0;
      swinging.stepDuration = mix(0.225, 0.128, smooth(speed / 5.6)) - lunge * 0.026;
    }

    for (const leg of rig.legs) {
      let lift = 0;
      let pitch = 0;
      if (leg === swinging) {
        if (!forcedFoot) leg.stepTime += dt;
        const progress = forcedFoot ? stepPhase - stride : clamp(leg.stepTime / leg.stepDuration, 0, 1);
        leg.position.copy(leg.liftOff).lerp(leg.target, smooth(progress));
        lift = Math.sin(progress * Math.PI) * (0.063 + Math.min(speed, 5.6) * 0.014);
        pitch = 0.25 * Math.sin(progress * Math.PI * 2) * smooth(speed / 1.5 + lunge);
        if (forcedFoot || progress === 1) {
          leg.anchor.copy(leg.position);
          leg.stepDuration = 0;
        }
      } else {
        leg.position.copy(leg.anchor);
      }

      const footX = leg.position.x - x;
      const footZ = leg.position.y - z;
      // Recover on the floor when a sudden direction change exhausts leg reach.
      const pelvis = rig.pelvis.position;
      const hipX = leg.hipX + pelvis.x;
      const dx = footX - hipX;
      const dz = footZ - pelvis.z;
      const vertical = pelvis.y - 0.035 - ankleHeight - lift;
      const maxTravel = Math.sqrt(Math.max(0.025, (thighLength + shinLength - 0.012) ** 2 - vertical ** 2));
      const reach = Math.min(1, maxTravel / Math.max(0.001, Math.hypot(dx, dz)));
      const plantedX = hipX + dx * reach;
      const plantedZ = pelvis.z + dz * reach;
      if (reach < 1 && leg.stepDuration === 0) leg.anchor.set(x + plantedX, z + plantedZ);
      poseLeg(leg, plantedX, ankleHeight + lift, plantedZ,
        rig.pelvis.position, -leg.side * 0.13 + clamp(rig.moveX * 0.045, -0.21, 0.21), pitch);
    }
  }

  function update(rig, entity, shuttle, dt) {
    entity.animTime += dt;
    entity.landSquash = Math.max(0, entity.landSquash - dt * 1.65);
    entity.swingTimer = Math.max(0, entity.swingTimer - dt);
    const facing = Math.cos(rig.facing);
    const damp = 1 - Math.exp(-dt * 14);
    rig.moveX = mix(rig.moveX, entity.vx * facing, damp);
    rig.moveZ = mix(rig.moveZ, entity.vz * facing, damp);
    const speed = Math.hypot(rig.moveX, rig.moveZ);
    const moving = smooth(speed / 2.5);
    const prepare = entity.jumpWindup > 0 ? smooth(1 - entity.jumpWindup / 0.105) : 0;
    const sideLean = clamp(-rig.moveX * 0.049, -0.25, 0.25);
    const stepping = rig.legs.find((leg) => leg.stepDuration > 0);
    const counter = stepping ? stepping.side * Math.sin(Math.PI * stepping.stepTime / stepping.stepDuration) * moving : 0;
    const ready = [
      -0.19 - moving * 0.12 + clamp(rig.moveZ * 0.016, -0.07, 0.07),
      counter * 0.15, 0.83 + counter * 0.13, 0.25, 1.26, -2.33, -0.23, 0.70 - counter * 0.22,
    ];
    const progress = 1 - entity.swingTimer / entity.swingDuration;
    const low = entity.swingType === 'DROP' || entity.swingType === 'LIFT';
    const overhead = ['SMASH', 'CLEAR', 'OVERHEAD_DROP'].includes(entity.swingType);
    let swing = swings[entity.swingType] || swings.CLEAR;
    if (entity.swingBackhand) {
      if (overhead) swing = swings.BACKHAND_OVERHEAD;
      else if (low || entity.swingType === 'SERVE') swing = swings.BACKHAND_UNDERARM;
      else swing = swings.BACKHAND;
    }
    const active = entity.swingTimer > 0;
    const windUp = active ? smooth((progress - (entity.swingStart ?? 0)) / 0.15) : 0;
    const desired = active ? blendSwing(ready, swing, progress) : ready;
    const [lean, turn, shoulder, spread, elbow, wrist, roll, offArm] =
      desired.map((value, i) => mix(ready[i], value, windUp));
    const contact = active ? Math.sin(progress * Math.PI) ** 2 * windUp : 0;
    const recovery = entity.grounded ? smooth(entity.returnRecovery ?? 0) : 0;
    const reaching = entity.grounded && entity.returnStepPhase > 0;
    const extended = entity.returnSteps === 2;
    const lunge = entity.grounded ? Math.max(contact * (low ? 1 : 0.24), recovery, reaching ? 0.40 : 0) : 0;
    const reachX = clamp(entity.strokeReachX ?? 0, -0.75, 0.75);
    const reachZ = clamp(entity.strokeReachZ ?? -0.55, -0.83, recovery > 0 || reaching ? 0.65 : -0.18);
    const flight = entity.grounded ? 0 : smooth(entity.y / 0.46);
    const tilt = recovery * (extended ? 0.57 : 0.41);
    const pelvisY = 0.849 + 0.005 * Math.sin(entity.animTime * 3.5)
      - moving * 0.044 - prepare * 0.105 - entity.landSquash * 0.56 - 0.139 * lunge
      - (extended ? 0.155 : 0.095) * recovery + 0.035 * flight;
    rig.root.position.set(entity.x, entity.y, entity.z);
    rig.pelvis.position.set(counter * 0.035 + (lunge * 0.19 + tilt * 0.15) * reachX,
      pelvisY, (lunge * 0.17 + tilt * 0.12) * reachZ);

    const aimX = clamp((shuttle.x - entity.x) * facing, -1.35, 1.35);
    const aimZ = Math.max(0.45, (entity.z - shuttle.z) * facing);
    const gaze = clamp(-Math.atan2(aimX, aimZ), -0.58, 0.58);
    const strokeHeight = clamp((entity.strokeReachY ?? 1.55) - (overhead ? 2.04 : 1.04), -0.58, 0.72);
    const wristFlex = Math.sin(wrist + Math.PI / 2) * 0.44;

    rig.torso.rotation.set(lean - prepare * 0.23 + flight * (entity.vy > 0 ? 0.13 : -0.04) + tilt * reachZ,
      turn + gaze * 0.19, sideLean - (contact * 0.11 + tilt) * reachX);
    rig.head.rotation.set(clamp((shuttle.y - entity.y - 1.58) * 0.28 - lean * 0.54, -0.37, 0.47),
      gaze * 0.68 - turn * 0.36, -sideLean * 0.64);
    rig.right.upper.rotation.set(shoulder + contact * strokeHeight * 0.34,
      -contact * reachX * 0.44, spread + contact * reachX * 0.30);
    rig.right.hinge.rotation.x = elbow;
    rig.right.hand.rotation.set(wristFlex, contact * roll * 0.24, 0);
    rig.left.upper.rotation.set(offArm - prepare * 0.24 + flight * 0.26, 0.14, -0.34 - lunge * 0.40 - tilt * 0.48);
    rig.left.hinge.rotation.x = 1.03 + 0.20 * (1 - contact);
    rig.racket.rotation.set(wrist - wristFlex, 0.20 + contact * (entity.swingAim || 0) * 0.34, roll);

    updateFeet(rig, entity, dt, speed, lunge, reachX, reachZ, flight, overhead);
  }

  return { create, update };
})();
