window.TennisGame = (() => {
  // Exact painted white lines of court.png (960x720 scaled to 900x620)
  // Inner (singles) sidelines: left ~260.6 (top) to 257.8 (bottom), right ~645.9 (top) to 645.0 (bottom)
  // Baselines: top 40.5-42.2, bottom 576.9-578.7; net band: y = 305.7-314.3 (center 310)
  const COURT = {
    left: 260,
    right: 645,
    singlesLeftTop: 260.6,
    singlesLeftBottom: 257.8,
    singlesRightTop: 645.9,
    singlesRightBottom: 645.0,
    top: 40.5,
    bottom: 578.7,
    netY: 310,
    netHalfBand: 4,
    netHeight: 14,
    width: 385,
    height: 538
  };

  const POINTS_TO_WIN = 5;
  const GRAVITY = 940;
  const VISOR_TIME_SCALE = 0.85;

  let canvas, ctx;
  let rafId = null;
  let lastTime = 0;
  let running = false;
  let paused = false;

  let camX = 0;
  let camY = 0;
  let shakeMag = 0;
  let bounceSquash = 0;

  const keys = {};
  const particles = [];
  const ballTrail = [];
  let lastBounceMark = null;

  const pointer = {
    inside: false,
    x: 450,
    y: 135
  };

  const aimTarget = {
    x: 450,
    y: 135
  };

  const courtImg = new Image();
  courtImg.src = 'court.png';
  let courtImgReady = false;
  courtImg.onload = () => { courtImgReady = true; };

  const playerImg = new Image();
  playerImg.src = 'player.png';
  let playerImgReady = false;
  playerImg.onload = () => { playerImgReady = true; };

  const serenaImg = new Image();
  serenaImg.src = 'serena.png';
  let serenaImgReady = false;
  serenaImg.onload = () => { serenaImgReady = true; };

  const racketImg = new Image();
  racketImg.src = 'racket.png';
  let racketImgReady = false;
  racketImg.onload = () => { racketImgReady = true; };

  let state = {
    playerScore: 0,
    serenaScore: 0,
    difficulty: 0,
    upgrades: { shoes: false, racket: false, band: false, magnet: false, visor: false, prize: false },
    server: 'player',
    phase: 'serve',
    bannerText: '',
    bannerSub: '',
    phaseTimer: 0,
    lastHitter: null,
    bouncesSinceHit: 0
  };

  const player = {
    x: 450,
    y: 490,
    vx: 0,
    vy: 0,
    radius: 17,
    swingTimer: 0,
    swingDuration: 0.30,
    swingCooldown: 0,
    stride: 0
  };

  const serena = {
    x: 450,
    y: 130,
    vx: 0,
    vy: 0,
    radius: 18,
    swingTimer: 0,
    swingDuration: 0.25,
    swingCooldown: 0,
    targetX: 450,
    targetY: 130,
    reactionTimer: 0,
    aimOffsetX: 0,
    stride: 0
  };

  const ball = {
    x: 450,
    y: 470,
    z: 18,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 7
  };

  let callbacks = {
    onScoreChange: () => {},
    onPointWon: () => {},
    onMatchEnd: () => {}
  };

  function init(canvasEl, cb) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    callbacks = cb || callbacks;

    window.addEventListener('keydown', (e) => {
      keys[e.code] = true;
      if (running && !paused && (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'Enter')) {
        e.preventDefault();
        triggerPlayerAction();
      }
    });

    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.inside = true;
      pointer.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
      pointer.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    });

    canvas.addEventListener('mouseleave', () => {
      pointer.inside = false;
    });

    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width && rect.height) {
        pointer.inside = true;
        pointer.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
        pointer.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
        updateAimTarget();
      }
      if (running && !paused) triggerPlayerAction();
    });
  }

  function startMatch({ upgrades, difficulty = 0 }) {
    state.playerScore = 0;
    state.serenaScore = 0;
    state.difficulty = difficulty;
    state.upgrades = { ...upgrades };
    state.server = 'player';
    particles.length = 0;
    ballTrail.length = 0;
    lastBounceMark = null;
    camX = 0;
    camY = 0;
    shakeMag = 0;
    bounceSquash = 0;
    paused = false;
    running = true;

    callbacks.onScoreChange(state.playerScore, state.serenaScore);
    setupPoint();

    lastTime = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function setPaused(val) {
    paused = !!val;
    if (!paused) {
      lastTime = performance.now();
    }
  }

  function stop() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function setupPoint() {
    player.x = 450;
    player.y = 490;
    player.vx = 0;
    player.vy = 0;
    player.swingTimer = 0;
    player.swingCooldown = 0;

    serena.x = 450;
    serena.y = 130;
    serena.vx = 0;
    serena.vy = 0;
    serena.swingTimer = 0;
    serena.swingCooldown = 0;
    serena.targetX = 450;
    serena.targetY = 130;
    serena.reactionTimer = 0;
    serena.aimOffsetX = 0;

    ballTrail.length = 0;
    lastBounceMark = null;
    state.phase = 'serve';
    state.bouncesSinceHit = 0;
    state.lastHitter = state.server;

    if (state.server === 'player') {
      ball.x = player.x + 18;
      ball.y = player.y - 16;
      ball.z = 26;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      state.bannerText = 'YOUR SERVE';
      state.bannerSub = 'Press SPACE or Click to serve!';
    } else {
      ball.x = serena.x - 18;
      ball.y = serena.y + 16;
      ball.z = 26;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      state.phaseTimer = 0.9;
      state.bannerText = "SERENA'S SERVE";
      state.bannerSub = 'Watch the landing target ring!';
    }
  }

  function triggerPlayerAction() {
    if (state.phase === 'serve' && state.server === 'player') {
      const { left, right } = getInnerSidelinesAtY(player.y);
      if (player.x >= left && player.x <= right && player.y >= COURT.netY + 20 && player.y <= COURT.bottom) {
        serveBall('player');
      }
      return;
    }
    if (player.swingCooldown <= 0) {
      const swingDuration = state.upgrades.band ? 0.40 : 0.30;
      player.swingDuration = swingDuration;
      player.swingTimer = swingDuration;
      player.swingCooldown = 0.28;
    }
  }

  function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        color,
        size: 2 + Math.random() * 3
      });
    }
  }

  function getBallTimeScale() {
    return (state.upgrades.visor && state.lastHitter === 'serena') ? VISOR_TIME_SCALE : 1.0;
  }

  function getCombatPowerupCount() {
    let count = 0;
    if (state.upgrades.shoes) count += 1;
    if (state.upgrades.racket) count += 1;
    if (state.upgrades.band) count += 1;
    if (state.upgrades.magnet) count += 1;
    if (state.upgrades.visor) count += 1;
    return count;
  }

  function getInnerSidelinesAtY(y) {
    const t = Math.max(0, Math.min(1, (y - COURT.top) / (COURT.bottom - COURT.top)));
    return {
      left: COURT.singlesLeftTop + (COURT.singlesLeftBottom - COURT.singlesLeftTop) * t,
      right: COURT.singlesRightTop + (COURT.singlesRightBottom - COURT.singlesRightTop) * t
    };
  }

  function isPointInCourt(x, y, side) {
    const { left, right } = getInnerSidelinesAtY(y);
    // Strict singles court: bounce center must land on or inside the painted singles sidelines & baselines
    if (x < left || x > right) return false;
    if (side === 'serena') {
      return y >= COURT.top && y <= COURT.netY - COURT.netHalfBand;
    }
    return y >= COURT.netY + COURT.netHalfBand && y <= COURT.bottom;
  }

  function updateAimTarget() {
    if (pointer.inside) {
      // Allow aiming anywhere on Serena's side (including slightly outside lines so line discipline matters)
      aimTarget.x = Math.max(165, Math.min(740, pointer.x));
      if (pointer.y < COURT.netY - 12) {
        aimTarget.y = Math.max(18, Math.min(COURT.netY - 22, pointer.y));
      } else {
        // When cursor is on the player's half, keep X aiming and map depth cleanly onto Serena's half
        const depthT = Math.max(0, Math.min(1, (pointer.y - COURT.netY) / (canvas.height - COURT.netY)));
        aimTarget.y = 220 - depthT * 145;
      }
      return;
    }

    // Keyboard directional aiming fallback (WASD / Arrow keys)
    const moveLeft = keys['ArrowLeft'] || keys['KeyA'];
    const moveRight = keys['ArrowRight'] || keys['KeyD'];
    const moveUp = keys['ArrowUp'] || keys['KeyW'];
    const moveDown = keys['ArrowDown'] || keys['KeyS'];

    if (moveLeft && !moveRight) {
      aimTarget.x = COURT.left + 22;
    } else if (moveRight && !moveLeft) {
      aimTarget.x = COURT.right - 22;
    } else {
      aimTarget.x = 450 + (450 - player.x) * 0.35;
    }

    if (moveUp && !moveDown) {
      aimTarget.y = COURT.top + 28;
    } else if (moveDown && !moveUp) {
      aimTarget.y = COURT.netY - 78;
    } else {
      aimTarget.y = 135;
    }
  }

  // Exact ballistic arc solver: lands at (targetX, targetY, z=0) in flightTime
  // and guarantees clean net clearance above COURT.netHeight.
  function launchBallToTarget(targetX, targetY, desiredFlightTime, minNetClearance = 24) {
    let T = Math.max(0.42, desiredFlightTime);
    const z0 = Math.max(18, ball.z);
    ball.z = z0;

    const dyTotal = targetY - ball.y;
    const dyNet = COURT.netY - ball.y;
    const crossesNet = (dyTotal > 0 && dyNet > 0 && dyNet < dyTotal) ||
                       (dyTotal < 0 && dyNet < 0 && dyNet > dyTotal);

    if (crossesNet) {
      const frac = dyNet / dyTotal;
      // Ensure z(t_net) = z0*(1 - frac) + 0.5*G*T^2*frac*(1 - frac) >= minNetClearance
      const denom = 0.5 * GRAVITY * frac * (1 - frac);
      const needed = minNetClearance - z0 * (1 - frac);
      if (needed > 0 && denom > 0) {
        const minT = Math.sqrt(needed / denom);
        if (T < minT) T = minT;
      }
    }

    ball.vx = (targetX - ball.x) / T;
    ball.vy = (targetY - ball.y) / T;
    ball.vz = (0.5 * GRAVITY * T * T - z0) / T;
  }

  function serveBall(who) {
    state.phase = 'rally';
    state.bannerText = '';
    state.bannerSub = '';
    state.bouncesSinceHit = 0;
    state.lastHitter = who;
    ballTrail.length = 0;
    lastBounceMark = null;
    window.SoundFX.hit();

    if (who === 'player') {
      updateAimTarget();
      player.swingDuration = 0.26;
      player.swingTimer = 0.26;
      const speedBoost = state.upgrades.racket ? 1.18 : 1.0;
      ball.x = player.x + 14;
      ball.y = player.y - 18;
      ball.z = 36;
      const dist = Math.hypot(aimTarget.x - ball.x, aimTarget.y - ball.y);
      const flightTime = Math.max(0.56, Math.min(0.84, (dist / 540) / speedBoost));
      launchBallToTarget(aimTarget.x, aimTarget.y, flightTime, 24);
      const pCount = getCombatPowerupCount();
      serena.reactionTimer = Math.max(0.05, 0.06 + pCount * 0.035 - state.difficulty * 0.02);
      serena.aimOffsetX = (Math.random() - 0.5) * Math.max(4, 4 + pCount * 4 - state.difficulty * 3);
      spawnParticles(ball.x, ball.y - ball.z, '#fef08a', 12);
    } else {
      serena.swingDuration = 0.24;
      serena.swingTimer = 0.24;
      const pCount = getCombatPowerupCount();
      const targetSide = Math.random() < 0.5 ? -1 : 1;
      const targetX = 450 + targetSide * (70 + Math.random() * 95);
      const targetY = 455 + Math.random() * 65;
      // Note: Slow-Mo Visor slows ball time cleanly in updateBall(), keeping arc & net clearance identical
      const speedFactor = 1 + state.difficulty * 0.06;
      const baseServeFlight = 0.68 + pCount * 0.022;
      const flightTime = Math.max(0.56, baseServeFlight / speedFactor);
      ball.x = serena.x - 14;
      ball.y = serena.y + 18;
      ball.z = 38;
      launchBallToTarget(targetX, targetY, flightTime, 26);
      spawnParticles(ball.x, ball.y - ball.z, '#f472b6', 10);
    }
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;

    if (!paused) {
      update(dt);
    }
    render();

    if (running) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function update(dt) {

    const targetCamX = Math.max(-12, Math.min(12, (450 - ball.x) * 0.035));
    const targetCamY = Math.max(-6, Math.min(6, (315 - ball.y) * 0.025));
    camX += (targetCamX - camX) * Math.min(1, dt * 6);
    camY += (targetCamY - camY) * Math.min(1, dt * 6);
    shakeMag = Math.max(0, shakeMag - dt * 28);
    bounceSquash = Math.max(0, bounceSquash - dt * 5);

    updateParticles(dt);
    updatePlayer(dt);
    updateAimTarget();
    if (lastBounceMark) {
      lastBounceMark.life = Math.max(0, lastBounceMark.life - dt);
      if (lastBounceMark.life <= 0) lastBounceMark = null;
    }

    if (state.phase === 'serve') {
      if (state.server === 'player') {
        ball.x = player.x + 18;
        ball.y = player.y - 16;
        ball.z = 24 + Math.sin(performance.now() * 0.006) * 4;
      } else {
        state.phaseTimer -= dt;
        ball.x = serena.x - 18;
        ball.y = serena.y + 16;
        if (state.phaseTimer <= 0) {
          serveBall('serena');
        }
      }
      return;
    }

    if (state.phase === 'point_over') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        if (state.playerScore >= POINTS_TO_WIN) {
          running = false;
          callbacks.onMatchEnd(true, state.playerScore, state.serenaScore);
          return;
        }
        if (state.serenaScore >= POINTS_TO_WIN) {
          running = false;
          callbacks.onMatchEnd(false, state.playerScore, state.serenaScore);
          return;
        }
        state.server = state.server === 'player' ? 'serena' : 'player';
        setupPoint();
      }
      return;
    }

    updateSerena(dt);
    updateBall(dt);
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function getPlayerReach() {
    let reach = 42;
    if (state.upgrades.racket) reach += 10;
    if (state.upgrades.magnet) reach += 12;
    return reach;
  }

  function updatePlayer(dt) {
    let dx = 0;
    let dy = 0;
    if (keys['ArrowLeft'] || keys['KeyA']) dx -= 1;
    if (keys['ArrowRight'] || keys['KeyD']) dx += 1;
    if (keys['ArrowUp'] || keys['KeyW']) dy -= 1;
    if (keys['ArrowDown'] || keys['KeyS']) dy += 1;

    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.SQRT2;
      dx *= inv;
      dy *= inv;
    }

    const baseSpeed = 345 * (state.upgrades.shoes ? 1.25 : 1.0);
    player.vx = dx * baseSpeed;
    player.vy = dy * baseSpeed;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    if (dx !== 0 || dy !== 0) {
      player.stride += dt * 14;
    }

    if (state.phase === 'serve' && state.server === 'player') {
      const { left, right } = getInnerSidelinesAtY(player.y);
      // Player can only serve from inside the inner court boundaries
      player.x = Math.max(left + 14, Math.min(right - 20, player.x));
      player.y = Math.max(COURT.netY + 34, Math.min(COURT.bottom - 10, player.y));
    } else {
      player.x = Math.max(65, Math.min(835, player.x));
      player.y = Math.max(COURT.netY + 26, Math.min(605, player.y));
    }

    if (player.swingTimer > 0) player.swingTimer = Math.max(0, player.swingTimer - dt);
    if (player.swingCooldown > 0) player.swingCooldown = Math.max(0, player.swingCooldown - dt);

    if (state.phase === 'rally' && state.upgrades.magnet && state.lastHitter === 'serena') {
      const dist = Math.hypot(ball.x - player.x, ball.y - player.y);
      if (dist < 130 && dist > 10) {
        ball.x += ((player.x - ball.x) / dist) * 95 * dt;
        ball.y += ((player.y - ball.y) / dist) * 95 * dt;
      }
    }

    if (state.phase === 'rally' && player.swingTimer > 0 && state.lastHitter !== 'player') {
      const reach = getPlayerReach();
      const dist = Math.hypot(ball.x - player.x, ball.y - player.y);
      if (dist <= reach && ball.z <= 52) {
        hitBallByPlayer();
      }
    }
  }

  function hitBallByPlayer() {
    updateAimTarget();
    state.lastHitter = 'player';
    state.bouncesSinceHit = 0;
    shakeMag = Math.max(shakeMag, state.upgrades.racket ? 5.5 : 3.5);
    window.SoundFX.hit();
    spawnParticles(ball.x, ball.y - ball.z, '#fef08a', 14);

    const powerMult = state.upgrades.racket ? 1.2 : 1.0;
    const forwardBonus = (keys['ArrowUp'] || keys['KeyW']) ? 1.08 : 1.0;

    const targetX = aimTarget.x;
    const targetY = aimTarget.y;
    const shotDist = Math.hypot(targetX - ball.x, targetY - ball.y);

    // Shorter dropshots get slightly softer arc; deep/power shots travel faster
    const baseSpeed = 540 * powerMult * forwardBonus;
    const flightTime = Math.max(0.52, Math.min(0.86, shotDist / baseSpeed));
    ball.z = Math.max(ball.z, 22);
    launchBallToTarget(targetX, targetY, flightTime, 24);

    // Serena starts ferocious with 0 powerups and becomes progressively more beatable as you equip upgrades
    const pCount = getCombatPowerupCount();
    const angleSharpness = Math.abs(targetX - serena.x) / COURT.width;
    serena.reactionTimer = Math.max(
      0.05,
      0.06 + pCount * 0.035 + angleSharpness * (0.02 + pCount * 0.012) - state.difficulty * 0.02
    );
    serena.aimOffsetX = (Math.random() - 0.5) * Math.max(4, 4 + pCount * 4 - state.difficulty * 3);
  }

  function updateSerena(dt) {
    if (serena.swingTimer > 0) serena.swingTimer = Math.max(0, serena.swingTimer - dt);
    if (serena.swingCooldown > 0) serena.swingCooldown = Math.max(0, serena.swingCooldown - dt);
    if (serena.reactionTimer > 0) serena.reactionTimer = Math.max(0, serena.reactionTimer - dt);

    const pCount = getCombatPowerupCount();
    // 0 powerups: 288 px/s boss speed -> scales down smoothly to 218 px/s at 5 powerups (plus difficulty scaling)
    const serenaSpeed = Math.max(205, 288 - pCount * 14) + state.difficulty * 28;
    const recoveryMult = Math.max(0.74, 0.94 - pCount * 0.04);
    const serenaReach = Math.max(41, 50 - pCount * 1.6);

    if (ball.vy < 0 && state.lastHitter === 'player') {
      if (serena.reactionTimer <= 0) {
        const landing = getPredictedLanding();
        if (landing && !isPointInCourt(landing.x, landing.y, 'serena')) {
          // Ball is heading out of bounds — Serena holds position and lets it bounce OUT
          serena.targetX = 450;
          serena.targetY = 135;
        } else {
          const aimY = landing
            ? Math.max(COURT.top + 18, Math.min(COURT.netY - 46, landing.y - 10))
            : Math.max(75, Math.min(235, ball.y < 230 ? ball.y - 14 : 135));
          const timeToSerena = Math.max(0.05, (aimY - ball.y) / ball.vy);
          const predictedX = ball.x + ball.vx * Math.min(timeToSerena, 0.72) + serena.aimOffsetX;
          serena.targetX = Math.max(COURT.left - 18, Math.min(COURT.right + 18, predictedX));
          serena.targetY = aimY;
        }
      }
    } else {
      serena.targetX = 450;
      serena.targetY = 135;
    }

    const dx = serena.targetX - serena.x;
    const dy = serena.targetY - serena.y;
    const distToTarget = Math.hypot(dx, dy);

    const effectiveSpeed = (ball.vy < 0 && state.lastHitter === 'player')
      ? serenaSpeed
      : serenaSpeed * recoveryMult;

    if (distToTarget > 4) {
      const step = Math.min(distToTarget, effectiveSpeed * dt);
      serena.x += (dx / distToTarget) * step;
      serena.y += (dy / distToTarget) * step;
      serena.stride += dt * 12;
    }

    if (state.lastHitter === 'player' && serena.swingCooldown <= 0) {
      const landing = getPredictedLanding();
      const goingOut = state.bouncesSinceHit === 0 && landing && !isPointInCourt(landing.x, landing.y, 'serena');
      if (!goingOut) {
        const distToBall = Math.hypot(ball.x - serena.x, ball.y - serena.y);
        if (distToBall <= serenaReach && ball.z <= 54 && ball.y < COURT.netY - 12) {
          hitBallBySerena(distToBall);
        }
      }
    }
  }

  function hitBallBySerena(contactDist = 20) {
    state.lastHitter = 'serena';
    state.bouncesSinceHit = 0;
    serena.swingDuration = 0.24;
    serena.swingTimer = 0.24;
    serena.swingCooldown = 0.34;
    window.SoundFX.hit();
    spawnParticles(ball.x, ball.y - ball.z, '#f472b6', 12);

    const pCount = getCombatPowerupCount();
    // With 0 powerups, Serena punishes corners relentlessly; with more powerups, pulling her wide forces softer replies
    const stretched = contactDist > 32 || Math.abs(serena.x - 450) > 135;
    const defensiveChance = Math.min(0.65, 0.15 + pCount * 0.10);
    let targetX;
    if (stretched && Math.random() < defensiveChance) {
      targetX = 365 + Math.random() * 170;
    } else {
      targetX = player.x < 450
        ? 500 + Math.random() * 118
        : 282 + Math.random() * 118;
    }
    targetX = Math.max(COURT.left + 20, Math.min(COURT.right - 20, targetX));

    const targetY = stretched
      ? 410 + Math.random() * 85
      : 465 + Math.random() * 75;

    // Base shot pace is fierce at 0 powerups and eases slightly per powerup; Slow-Mo Visor scales ball dt cleanly
    const speedFactor = 1 + state.difficulty * 0.065;
    const baseFlight = (stretched ? 0.78 : 0.66) + pCount * 0.025 - Math.min(0.12, state.difficulty * 0.025);
    const flightTime = Math.max(0.54, baseFlight / speedFactor);

    ball.z = Math.max(ball.z, 22);
    launchBallToTarget(targetX, targetY, flightTime, 26);
  }

  function updateBall(dt) {
    const timeScale = getBallTimeScale();
    const bdt = dt * timeScale;

    ballTrail.push({ x: ball.x, y: ball.y - ball.z });
    if (ballTrail.length > 9) ballTrail.shift();

    const prevX = ball.x;
    const prevY = ball.y;
    const prevZ = ball.z;
    const prevVz = ball.vz;

    ball.x += ball.vx * bdt;
    ball.y += ball.vy * bdt;
    ball.z += prevVz * bdt - 0.5 * GRAVITY * bdt * bdt;
    ball.vz = prevVz - GRAVITY * bdt;

    // Exact net crossing check using linear interpolation at y = COURT.netY
    if ((prevY < COURT.netY && ball.y >= COURT.netY) || (prevY > COURT.netY && ball.y <= COURT.netY)) {
      const denom = ball.y - prevY;
      const frac = denom !== 0 ? Math.max(0, Math.min(1, (COURT.netY - prevY) / denom)) : 0.5;
      const tCross = bdt * frac;
      const zAtNet = prevZ + prevVz * tCross - 0.5 * GRAVITY * tCross * tCross;
      const xAtNet = prevX + (ball.x - prevX) * frac;

      if (zAtNet < COURT.netHeight) {
        ball.x = xAtNet;
        ball.y = COURT.netY;
        ball.z = Math.max(0, zAtNet);
        shakeMag = Math.max(shakeMag, 6);
        window.SoundFX.bounce();
        spawnParticles(ball.x, COURT.netY - 10, '#f4efe6', 10);
        const winner = state.lastHitter === 'player' ? 'serena' : 'player';
        awardPoint(winner, 'INTO THE NET!');
        return;
      }
    }

    if (ball.z <= 0) {
      // Interpolate exact ground-contact coordinates (shadow center at z = 0)
      const zSpan = prevZ - ball.z;
      const alpha = (prevZ > 0 && zSpan > 0) ? Math.max(0, Math.min(1, prevZ / zSpan)) : 1;
      const bounceX = prevX + (ball.x - prevX) * alpha;
      const bounceY = prevY + (ball.y - prevY) * alpha;

      ball.x = bounceX;
      ball.y = bounceY;
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) * 0.72;
      ball.vx *= 0.94;
      ball.vy *= 0.94;
      bounceSquash = 1;
      state.bouncesSinceHit += 1;
      window.SoundFX.bounce();
      spawnParticles(bounceX, bounceY, '#d9f99d', 7);

      if (state.bouncesSinceHit === 1) {
        const targetSide = state.lastHitter === 'player' ? 'serena' : 'player';
        const isIn = isPointInCourt(bounceX, bounceY, targetSide);

        lastBounceMark = {
          x: bounceX,
          y: bounceY,
          isIn,
          life: 1.15,
          maxLife: 1.15
        };

        if (!isIn) {
          if (state.lastHitter === 'player') {
            awardPoint('serena', 'OUT!');
            return;
          } else if (state.lastHitter === 'serena') {
            awardPoint('player', 'SERENA HIT IT OUT!');
            return;
          }
        }
      } else if (state.bouncesSinceHit >= 2) {
        const winner = state.lastHitter === 'player' ? 'player' : 'serena';
        awardPoint(winner, winner === 'player' ? 'WINNER!' : 'DOUBLE BOUNCE!');
        return;
      }
    }

    if (ball.x < -40 || ball.x > 940 || ball.y < -40 || ball.y > 660) {
      if (state.bouncesSinceHit >= 1) {
        // Ball already bounced inbounds on the opponent's side and went unreturned past the baseline
        const winner = state.lastHitter === 'player' ? 'player' : 'serena';
        awardPoint(winner, 'WINNER!');
      } else {
        // Ball left the arena on the fly without bouncing inbounds
        const winner = state.lastHitter === 'player' ? 'serena' : 'player';
        awardPoint(winner, 'OUT OF BOUNDS!');
      }
    }
  }

  function awardPoint(winner, reason) {
    if (state.phase !== 'rally') return;
    state.phase = 'point_over';
    state.phaseTimer = 1.25;

    if (winner === 'player') {
      state.playerScore += 1;
      state.bannerText = 'POINT YOU!';
      state.bannerSub = reason;
      window.SoundFX.pointWin();
      callbacks.onPointWon();
    } else {
      state.serenaScore += 1;
      state.bannerText = 'POINT SERENA!';
      state.bannerSub = reason;
      window.SoundFX.pointLose();
    }

    callbacks.onScoreChange(state.playerScore, state.serenaScore);
  }

  function getPredictedLanding() {
    if (state.phase !== 'rally' || state.bouncesSinceHit > 0) return null;
    if (ball.vy === 0) return null;
    const disc = ball.vz * ball.vz + 2 * GRAVITY * Math.max(0, ball.z);
    const tBall = (ball.vz + Math.sqrt(disc)) / GRAVITY;
    return {
      x: ball.x + ball.vx * tBall,
      y: ball.y + ball.vy * tBall,
      t: tBall / getBallTimeScale()
    };
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const sx = (Math.random() - 0.5) * shakeMag * 2;
    const sy = (Math.random() - 0.5) * shakeMag * 2;

    ctx.save();
    ctx.translate(camX + sx, camY + sy);

    ctx.fillStyle = '#274e13';
    ctx.fillRect(-30, -30, canvas.width + 60, canvas.height + 60);

    if (courtImgReady) {
      ctx.drawImage(courtImg, 0, 0, canvas.width, canvas.height);
    }

    // Visual chalk/out bounce mark at exact ground-contact spot
    if (lastBounceMark) {
      const a = Math.max(0, lastBounceMark.life / lastBounceMark.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = lastBounceMark.isIn ? '#f4efe6' : '#ef4444';
      ctx.fillStyle = lastBounceMark.isIn ? 'rgba(244, 239, 230, 0.25)' : 'rgba(239, 68, 68, 0.30)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(lastBounceMark.x, lastBounceMark.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Directional aim reticle on Serena's side when serving or preparing to return
    const showAimReticle = (state.phase === 'serve' && state.server === 'player') ||
                           (state.phase === 'rally' && state.lastHitter !== 'player');
    if (showAimReticle) {
      const aimIn = isPointInCourt(aimTarget.x, aimTarget.y, 'serena');
      const aimColor = aimIn ? '#fbbf24' : '#ef4444';
      ctx.save();
      ctx.strokeStyle = aimColor;
      ctx.fillStyle = aimIn ? 'rgba(251, 191, 36, 0.16)' : 'rgba(239, 68, 68, 0.18)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(aimTarget.x, aimTarget.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(aimTarget.x - 6, aimTarget.y);
      ctx.lineTo(aimTarget.x + 6, aimTarget.y);
      ctx.moveTo(aimTarget.x, aimTarget.y - 6);
      ctx.lineTo(aimTarget.x, aimTarget.y + 6);
      ctx.stroke();
      ctx.restore();
    }

    const landing = (ball.vy > 0) ? getPredictedLanding() : null;
    if (landing) {
      const pulse = 1 + Math.sin(performance.now() * 0.014) * 0.14;
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(landing.x, landing.y, 15 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(landing.x - 7, landing.y);
      ctx.lineTo(landing.x + 7, landing.y);
      ctx.moveTo(landing.x, landing.y - 7);
      ctx.lineTo(landing.x, landing.y + 7);
      ctx.stroke();
      ctx.restore();
    }

    if (state.phase === 'rally' && state.lastHitter === 'serena') {
      const reach = getPlayerReach();
      const dist = Math.hypot(ball.x - player.x, ball.y - player.y);
      if (dist <= reach + 14) {
        ctx.save();
        ctx.strokeStyle = dist <= reach && ball.z <= 52 ? 'rgba(74, 222, 128, 0.85)' : 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(player.x, player.y, reach, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawAthlete(serena, {
      jersey: '#db2777',
      trim: '#fbcfe8',
      skin: '#8d5524',
      hair: '#1e1b4b',
      label: 'SERENA',
      isTop: true,
      hasVisor: true
    });

    drawAthlete(player, {
      jersey: '#0284c7',
      trim: '#bae6fd',
      skin: '#f1c27d',
      hair: '#1e293b',
      label: 'YOU',
      isTop: false,
      hasVisor: state.upgrades.visor,
      hasBand: state.upgrades.band,
      goldRacket: state.upgrades.racket,
      goldShoes: state.upgrades.shoes
    });

    const visorActive = state.upgrades.visor && state.lastHitter === 'serena';
    for (let i = 0; i < ballTrail.length; i++) {
      const pt = ballTrail[i];
      const alpha = ((i + 1) / ballTrail.length) * 0.4;
      ctx.fillStyle = visorActive
        ? `rgba(56, 189, 248, ${alpha})`
        : `rgba(217, 249, 157, ${alpha})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4 * ((i + 1) / ballTrail.length), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y, Math.max(4, ball.radius - ball.z * 0.03), Math.max(2.5, (ball.radius - ball.z * 0.03) * 0.55), 0, 0, Math.PI * 2);
    ctx.fill();

    const drawY = ball.y - ball.z;
    const drawR = ball.radius + ball.z * 0.045;
    const squashX = 1 + bounceSquash * 0.35;
    const squashY = 1 - bounceSquash * 0.25;
    ctx.fillStyle = '#d9f99d';
    ctx.beginPath();
    ctx.ellipse(ball.x, drawY, drawR * squashX, drawR * squashY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#141413';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    drawBroadcastScorebug();

    if (state.bannerText) {
      ctx.save();
      ctx.fillStyle = '#141413';
      ctx.fillRect(251, 271, 410, 84);
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(245, 265, 410, 84);
      ctx.strokeStyle = '#141413';
      ctx.lineWidth = 3;
      ctx.strokeRect(245, 265, 410, 84);

      ctx.fillStyle = '#141413';
      ctx.font = '900 32px "Barlow Condensed", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.bannerText, 450, 304);

      ctx.fillStyle = '#57534e';
      ctx.font = '700 13px "IBM Plex Mono", monospace';
      ctx.fillText(state.bannerSub, 450, 330);
      ctx.restore();
    }
  }

  function drawBroadcastScorebug() {
    ctx.save();
    ctx.fillStyle = '#141413';
    ctx.fillRect(75, 55, 172, 48);
    ctx.fillStyle = '#f4efe6';
    ctx.fillRect(72, 52, 172, 48);
    ctx.strokeStyle = '#141413';
    ctx.lineWidth = 2;
    ctx.strokeRect(72, 52, 172, 48);

    ctx.beginPath();
    ctx.moveTo(72, 76);
    ctx.lineTo(244, 76);
    ctx.stroke();

    ctx.fillStyle = '#1f4e79';
    ctx.fillRect(72, 52, 6, 24);
    ctx.fillStyle = '#141413';
    ctx.font = '800 14px "Barlow Condensed", Impact, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('YOU', 85, 69);
    if (state.server === 'player') {
      ctx.fillStyle = '#e09f1f';
      ctx.beginPath();
      ctx.arc(204, 64, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#141413';
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(state.playerScore), 234, 69);

    ctx.fillStyle = '#c84b31';
    ctx.fillRect(72, 76, 6, 24);
    ctx.fillStyle = '#141413';
    ctx.font = '800 14px "Barlow Condensed", Impact, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('S. WILLIAMS', 85, 93);
    if (state.server === 'serena') {
      ctx.fillStyle = '#e09f1f';
      ctx.beginPath();
      ctx.arc(204, 88, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#141413';
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(state.serenaScore), 234, 93);
    ctx.restore();
  }

  function drawAthlete(char, opts) {
    const dir = opts.isTop ? 1 : -1;
    const img = opts.isTop ? serenaImg : playerImg;
    const imgReady = opts.isTop ? serenaImgReady : playerImgReady;

    const spriteW = 90;
    const spriteH = 72;

    const swingProgress = char.swingTimer > 0
      ? 1 - (char.swingTimer / (char.swingDuration || 0.28))
      : 0;

    if (char.swingTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      const startA = opts.isTop ? 0.15 * Math.PI : 1.15 * Math.PI;
      const endA = opts.isTop ? 0.85 * Math.PI : 1.85 * Math.PI;
      ctx.arc(char.x, char.y, 40, startA, endA);
      ctx.stroke();
      ctx.restore();
    }

    const racketBaseAngle = opts.isTop ? 0.35 * Math.PI : -0.35 * Math.PI;
    const racketSwingOffset = char.swingTimer > 0
      ? (opts.isTop ? 1 : -1) * (swingProgress - 0.5) * 2.1
      : 0;
    const racketAngle = racketBaseAngle + racketSwingOffset;

    ctx.save();
    ctx.translate(char.x + 16, char.y + dir * 3);

    if (racketImgReady) {
      ctx.rotate(racketAngle + 0.30 * Math.PI);
      const rw = 36;
      const rh = 48;
      ctx.drawImage(racketImg, 335, 225, 215, 290, -2, -rh + 2, rw, rh);
    } else {
      ctx.rotate(racketAngle);

      ctx.strokeStyle = opts.goldRacket ? '#fbbf24' : '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();

      ctx.strokeStyle = opts.goldRacket ? '#f59e0b' : '#f8fafc';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(22, 0, 9, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    if (imgReady) {

      const bob = Math.sin(char.stride) * 1.5;
      ctx.drawImage(img, char.x - spriteW / 2, char.y - spriteH / 2 + bob, spriteW, spriteH);
    } else {

      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(char.x, char.y + 13, 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      const footOffset = Math.sin(char.stride) * 5;
      ctx.fillStyle = opts.goldShoes ? '#fbbf24' : '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(char.x - 7, char.y + 10 + footOffset, 4.5, 3, 0, 0, Math.PI * 2);
      ctx.ellipse(char.x + 7, char.y + 10 - footOffset, 4.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = opts.jersey;
      ctx.beginPath();
      ctx.ellipse(char.x, char.y + 1, 16, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = opts.trim;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = opts.skin;
      ctx.beginPath();
      ctx.arc(char.x, char.y - 2, 9.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = opts.hair;
      ctx.beginPath();
      ctx.arc(char.x, char.y - 4, 9.5, Math.PI, Math.PI * 2);
      ctx.fill();

      if (opts.hasVisor) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(char.x - 8, char.y - 6, 16, 3.5);
      } else if (opts.hasBand) {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(char.x - 8, char.y - 6, 16, 3);
      }
    }

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(char.x - 26, char.y + (opts.isTop ? -30 : 21), 52, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(opts.label, char.x, char.y + (opts.isTop ? -20 : 31));
  }

  return {
    init,
    startMatch,
    stop,
    setPaused,
    isPaused: () => paused,
    isRunning: () => running
  };
})();
