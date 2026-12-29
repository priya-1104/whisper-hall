(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hud = document.getElementById("hud");
  const shardCountEl = document.getElementById("shard-count");
  const noiseBarEl = document.getElementById("noise-bar");
  const staminaBarEl = document.getElementById("stamina-bar");
  const muteBtn = document.getElementById("mute-btn");
  const pauseBtn = document.getElementById("pause-btn");

  const titleScreen = document.getElementById("title-screen");
  const pauseScreen = document.getElementById("pause-screen");
  const gameoverScreen = document.getElementById("gameover-screen");
  const victoryScreen = document.getElementById("victory-screen");
  const gameoverReasonEl = document.getElementById("gameover-reason");
  const victoryStatsEl = document.getElementById("victory-stats");

  const W = canvas.width;
  const H = canvas.height;
  const TOTAL_SHARDS = 5;

  // --- Procedural Web Audio ---
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      muteBtn.textContent = this.muted ? "🔇" : "🔊";
    }

    tone(freq, duration, type = "sine", gainVal = 0.08, slideTo = null) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    step(loud) {
      this.tone(loud ? 110 : 75, 0.07, "triangle", loud ? 0.06 : 0.025, 45);
    }

    dash() {
      this.tone(240, 0.18, "sawtooth", 0.07, 70);
    }

    creak() {
      this.tone(190, 0.22, "sawtooth", 0.08, 130);
    }

    shard() {
      this.tone(523.25, 0.16, "sine", 0.1, 783.99);
      setTimeout(() => this.tone(783.99, 0.24, "sine", 0.08, 1046.5), 70);
    }

    alert() {
      this.tone(320, 0.25, "square", 0.07, 520);
    }

    caught() {
      this.tone(180, 0.45, "sawtooth", 0.12, 55);
    }

    win() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.25, "sine", 0.09), i * 90);
      });
    }
  }

  const sfx = new SoundEngine();

  // --- Level Geometry (960 x 600) ---
  const WALLS = [
    // Outer boundary
    { x: 0, y: 0, w: W, h: 20 },
    { x: 0, y: H - 20, w: W, h: 20 },
    { x: 0, y: 0, w: 20, h: H },
    { x: W - 20, y: 0, w: 20, h: H },
    // Hallway & room dividers
    { x: 180, y: 20, w: 22, h: 210 },
    { x: 180, y: 330, w: 22, h: 170 },
    { x: 350, y: 120, w: 220, h: 22 },
    { x: 350, y: 120, w: 22, h: 180 },
    { x: 350, y: 400, w: 240, h: 22 },
    { x: 550, y: 220, w: 22, h: 180 },
    { x: 720, y: 20, w: 22, h: 240 },
    { x: 720, y: 350, w: 22, h: 230 },
    // Pillars
    { x: 260, y: 240, w: 36, h: 36 },
    { x: 455, y: 260, w: 36, h: 36 },
    { x: 640, y: 120, w: 36, h: 36 },
    { x: 820, y: 270, w: 36, h: 36 }
  ];

  // Creaking floorboards (loud if not sneaking)
  const CREAKS = [
    { x: 220, y: 110, w: 95, h: 65 },
    { x: 410, y: 315, w: 110, h: 60 },
    { x: 600, y: 455, w: 95, h: 70 },
    { x: 765, y: 150, w: 100, h: 75 }
  ];

  // Shadow alcoves (hide from sight cones + dampen noise)
  const SHADOWS = [
    { x: 45, y: 45, w: 90, h: 80 },
    { x: 220, y: 480, w: 95, h: 75 },
    { x: 420, y: 40, w: 100, h: 60 },
    { x: 600, y: 250, w: 90, h: 90 },
    { x: 780, y: 480, w: 110, h: 75 }
  ];

  const EXIT_GATE = { x: 890, y: 45, w: 45, h: 70 };

  const SHARD_SPAWNS = [
    { x: 95, y: 520 },
    { x: 280, y: 75 },
    { x: 470, y: 205 },
    { x: 645, y: 525 },
    { x: 855, y: 390 }
  ];

  const WATCHER_SPAWNS = [
    {
      waypoints: [
        { x: 265, y: 120 },
        { x: 265, y: 470 },
        { x: 495, y: 470 },
        { x: 495, y: 430 }
      ],
      speed: 78
    },
    {
      waypoints: [
        { x: 625, y: 70 },
        { x: 625, y: 380 },
        { x: 430, y: 380 },
        { x: 625, y: 380 }
      ],
      speed: 84
    },
    {
      waypoints: [
        { x: 790, y: 90 },
        { x: 790, y: 510 },
        { x: 900, y: 510 },
        { x: 900, y: 170 }
      ],
      speed: 88
    }
  ];

  // --- Game State ---
  let state = "title"; // title | playing | paused | gameover | victory
  let keys = {};
  let player, shards, watchers, ripples, particles;
  let noiseLevel = 0;
  let elapsedTime = 0;
  let lastTime = 0;
  let stepTimer = 0;
  let creakCooldown = 0;

  function resetGame() {
    player = {
      x: 85,
      y: 285,
      r: 12,
      speed: 155,
      sneakSpeed: 82,
      dashSpeed: 340,
      stamina: 100,
      dashTimer: 0,
      dashCooldown: 0,
      inShadow: false
    };

    shards = SHARD_SPAWNS.map((p) => ({ x: p.x, y: p.y, r: 9, collected: false, pulse: Math.random() * 6 }));
    watchers = WATCHER_SPAWNS.map((w) => ({
      x: w.waypoints[0].x,
      y: w.waypoints[0].y,
      r: 14,
      waypoints: w.waypoints,
      wpIndex: 1,
      baseSpeed: w.speed,
      angle: 0,
      mode: "patrol", // patrol | investigate | chase
      target: null,
      alertTimer: 0
    }));

    ripples = [];
    particles = [];
    noiseLevel = 0;
    elapsedTime = 0;
    stepTimer = 0;
    creakCooldown = 0;
    updateHUD();
  }

  function showOverlay(target) {
    [titleScreen, pauseScreen, gameoverScreen, victoryScreen].forEach((el) => {
      el.classList.toggle("active", el === target);
    });
  }

  function startGame() {
    sfx.init();
    resetGame();
    state = "playing";
    hud.classList.remove("hidden");
    showOverlay(null);
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      showOverlay(pauseScreen);
    } else if (state === "paused") {
      state = "playing";
      showOverlay(null);
      lastTime = performance.now();
    }
  }

  function emitRipple(x, y, maxRadius, color = "rgba(94, 234, 212, 0.55)") {
    ripples.push({ x, y, r: 6, maxR: maxRadius, color });
    // Alert watchers within hearing range
    watchers.forEach((w) => {
      const dist = Math.hypot(w.x - x, w.y - y);
      if (dist <= maxRadius * 1.15) {
        if (w.mode === "patrol") sfx.alert();
        w.mode = "investigate";
        w.target = { x, y };
        w.alertTimer = 4.2;
      }
    });
  }

  function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 80;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color
      });
    }
  }

  // Circle vs AABB collision resolution
  function resolveWalls(entity) {
    for (const wall of WALLS) {
      const closestX = Math.max(wall.x, Math.min(entity.x, wall.x + wall.w));
      const closestY = Math.max(wall.y, Math.min(entity.y, wall.y + wall.h));
      const dx = entity.x - closestX;
      const dy = entity.y - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < entity.r * entity.r) {
        const dist = Math.sqrt(distSq) || 0.001;
        const overlap = entity.r - dist;
        entity.x += (dx / dist) * overlap;
        entity.y += (dy / dist) * overlap;
      }
    }
  }

  function pointInRect(px, py, r) {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }

  function update(dt) {
    elapsedTime += dt;
    if (creakCooldown > 0) creakCooldown -= dt;

    // Input vector
    let ix = 0;
    let iy = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
    const moving = ix !== 0 || iy !== 0;
    if (moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
    }

    const sneaking = Boolean(keys["ShiftLeft"] || keys["ShiftRight"]);

    // Dash handling
    if (player.dashCooldown > 0) player.dashCooldown -= dt;
    if (player.dashTimer > 0) {
      player.dashTimer -= dt;
    } else if (keys["Space"] && moving && player.stamina >= 32 && player.dashCooldown <= 0) {
      player.stamina -= 32;
      player.dashTimer = 0.16;
      player.dashCooldown = 0.5;
      noiseLevel = Math.min(100, noiseLevel + 35);
      sfx.dash();
      emitRipple(player.x, player.y, 200, "rgba(245, 158, 11, 0.7)");
      spawnParticles(player.x, player.y, "#f59e0b", 8);
    } else {
      player.stamina = Math.min(100, player.stamina + 20 * dt);
    }

    // Move player
    let spd = player.speed;
    if (player.dashTimer > 0) spd = player.dashSpeed;
    else if (sneaking) spd = player.sneakSpeed;

    player.x += ix * spd * dt;
    player.y += iy * spd * dt;
    resolveWalls(player);

    player.inShadow = SHADOWS.some((s) => pointInRect(player.x, player.y, s));

    // Footsteps & noise
    if (moving && player.dashTimer <= 0) {
      stepTimer -= dt;
      if (stepTimer <= 0) {
        stepTimer = sneaking ? 0.42 : 0.26;
        if (!sneaking) {
          const rippleR = player.inShadow ? 65 : 115;
          noiseLevel = Math.min(100, noiseLevel + (player.inShadow ? 5 : 11));
          emitRipple(player.x, player.y, rippleR);
          sfx.step(true);
        } else {
          sfx.step(false);
        }
      }

      // Creaking floorboards
      if (!sneaking && creakCooldown <= 0 && CREAKS.some((c) => pointInRect(player.x, player.y, c))) {
        creakCooldown = 0.75;
        noiseLevel = Math.min(100, noiseLevel + 28);
        sfx.creak();
        emitRipple(player.x, player.y, 195, "rgba(244, 63, 94, 0.75)");
      }
    }

    // Noise decay
    noiseLevel = Math.max(0, noiseLevel - (player.inShadow ? 28 : 18) * dt);

    // Collect shards
    for (const s of shards) {
      s.pulse += dt * 3.5;
      if (!s.collected && Math.hypot(player.x - s.x, player.y - s.y) < player.r + s.r + 4) {
        s.collected = true;
        sfx.shard();
        spawnParticles(s.x, s.y, "#5eead4", 16);
      }
    }

    const collectedCount = shards.filter((s) => s.collected).length;

    // Check exit
    if (collectedCount === TOTAL_SHARDS && pointInRect(player.x, player.y, EXIT_GATE)) {
      state = "victory";
      sfx.win();
      victoryStatsEl.textContent = `Escaped in ${elapsedTime.toFixed(1)}s with all ${TOTAL_SHARDS} Resonance Shards.`;
      showOverlay(victoryScreen);
      return;
    }

    // Update watchers
    for (const w of watchers) {
      const distToPlayer = Math.hypot(player.x - w.x, player.y - w.y);
      const angleToPlayer = Math.atan2(player.y - w.y, player.x - w.x);
      let angleDiff = Math.abs(angleToPlayer - w.angle);
      if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;

      const sightRange = player.inShadow ? 65 : 155;
      const seesPlayer = distToPlayer < sightRange && angleDiff < 0.55;

      if (seesPlayer) {
        if (w.mode !== "chase") sfx.alert();
        w.mode = "chase";
        w.target = { x: player.x, y: player.y };
        w.alertTimer = 2.5;
      }

      let dest = w.waypoints[w.wpIndex];
      let moveSpd = w.baseSpeed;

      if (w.mode === "chase" && w.target) {
        dest = w.target;
        moveSpd = w.baseSpeed * 1.48;
        w.alertTimer -= dt;
        if (w.alertTimer <= 0) w.mode = "patrol";
      } else if (w.mode === "investigate" && w.target) {
        dest = w.target;
        moveSpd = w.baseSpeed * 1.18;
        w.alertTimer -= dt;
        if (w.alertTimer <= 0 || Math.hypot(dest.x - w.x, dest.y - w.y) < 10) {
          w.mode = "patrol";
        }
      }

      const dx = dest.x - w.x;
      const dy = dest.y - w.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3) {
        w.x += (dx / dist) * moveSpd * dt;
        w.y += (dy / dist) * moveSpd * dt;
        w.angle = Math.atan2(dy, dx);
      } else if (w.mode === "patrol") {
        w.wpIndex = (w.wpIndex + 1) % w.waypoints.length;
      }

      resolveWalls(w);

      // Catch player
      if (Math.hypot(player.x - w.x, player.y - w.y) < player.r + w.r - 2) {
        state = "gameover";
        sfx.caught();
        gameoverReasonEl.textContent =
          w.mode === "chase"
            ? "A Hall Watcher spotted you in the corridor."
            : "A Hall Watcher tracked your echo.";
        showOverlay(gameoverScreen);
        return;
      }
    }

    // Update ripples & particles
    ripples = ripples.filter((rp) => {
      rp.r += 170 * dt;
      return rp.r < rp.maxR;
    });

    particles = particles.filter((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      return p.life > 0;
    });

    updateHUD(collectedCount);
  }

  function updateHUD(collectedCount = 0) {
    shardCountEl.textContent = `${collectedCount} / ${TOTAL_SHARDS}`;
    noiseBarEl.style.width = `${Math.round(noiseLevel)}%`;
    staminaBarEl.style.width = `${Math.round(player.stamina)}%`;
  }

  function render() {
    ctx.fillStyle = "#080c14";
    ctx.fillRect(0, 0, W, H);

    // Subtle floor grid
    ctx.strokeStyle = "rgba(37, 48, 71, 0.22)";
    ctx.lineWidth = 1;
    for (let x = 40; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 40; y < H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Shadow alcoves
    for (const s of SHADOWS) {
      ctx.fillStyle = "rgba(3, 5, 10, 0.72)";
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = "rgba(94, 234, 212, 0.14)";
      ctx.strokeRect(s.x, s.y, s.w, s.h);
    }

    // Creaking floorboards
    for (const c of CREAKS) {
      ctx.fillStyle = "rgba(245, 158, 11, 0.1)";
      ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = "rgba(245, 158, 11, 0.35)";
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.setLineDash([]);
    }

    // Exit Gate
    const allCollected = shards.every((s) => s.collected);
    ctx.fillStyle = allCollected ? "rgba(94, 234, 212, 0.25)" : "rgba(100, 116, 139, 0.15)";
    ctx.fillRect(EXIT_GATE.x, EXIT_GATE.y, EXIT_GATE.w, EXIT_GATE.h);
    ctx.strokeStyle = allCollected ? "#5eead4" : "#475569";
    ctx.lineWidth = 2;
    ctx.strokeRect(EXIT_GATE.x, EXIT_GATE.y, EXIT_GATE.w, EXIT_GATE.h);
    ctx.fillStyle = allCollected ? "#5eead4" : "#64748b";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("EXIT", EXIT_GATE.x + EXIT_GATE.w / 2, EXIT_GATE.y + EXIT_GATE.h / 2 + 4);

    // Sound Ripples
    for (const rp of ripples) {
      const alpha = 1 - rp.r / rp.maxR;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = rp.color.replace(/[\d.]+\)$/, `${(alpha * 0.7).toFixed(2)})`);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Shards
    for (const s of shards) {
      if (s.collected) continue;
      const glow = 4 + Math.sin(s.pulse) * 2;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#5eead4";
      ctx.shadowColor = "#5eead4";
      ctx.shadowBlur = 10 + glow;
      ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();
    }

    // Watchers + Sight Cones
    for (const w of watchers) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.arc(w.x, w.y, 155, w.angle - 0.55, w.angle + 0.55);
      ctx.closePath();
      ctx.fillStyle =
        w.mode === "chase"
          ? "rgba(244, 63, 94, 0.22)"
          : w.mode === "investigate"
          ? "rgba(245, 158, 11, 0.18)"
          : "rgba(148, 163, 184, 0.1)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fillStyle = w.mode === "chase" ? "#f43f5e" : w.mode === "investigate" ? "#f59e0b" : "#94a3b8";
      ctx.fill();
      ctx.restore();
    }

    // Player
    ctx.save();
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
    ctx.fillStyle = player.inShadow ? "rgba(94, 234, 212, 0.55)" : "#e2e8f0";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#5eead4";
    ctx.stroke();
    ctx.restore();

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // Walls
    ctx.fillStyle = "#161e2e";
    ctx.strokeStyle = "#2b3954";
    ctx.lineWidth = 1.5;
    for (const wall of WALLS) {
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0);
    lastTime = now;

    if (state === "playing") {
      update(dt);
    }
    if (player) {
      render();
    }
    requestAnimationFrame(loop);
  }

  // --- Events ---
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (e.code === "KeyP" || e.code === "Escape") {
      if (state === "playing" || state === "paused") togglePause();
    } else if (e.code === "KeyM") {
      sfx.toggleMute();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  document.getElementById("start-btn").addEventListener("click", startGame);
  document.getElementById("resume-btn").addEventListener("click", togglePause);
  document.getElementById("restart-pause-btn").addEventListener("click", startGame);
  document.getElementById("retry-btn").addEventListener("click", startGame);
  document.getElementById("play-again-btn").addEventListener("click", startGame);
  pauseBtn.addEventListener("click", togglePause);
  muteBtn.addEventListener("click", () => sfx.toggleMute());

  // Initialize background preview & start loop
  resetGame();
  lastTime = performance.now();
  requestAnimationFrame(loop);
})();
