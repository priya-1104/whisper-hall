(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hud = document.getElementById("hud");
  const levelDisplayEl = document.getElementById("level-display");
  const scoreDisplayEl = document.getElementById("score-display");
  const timeLeftEl = document.getElementById("time-left");
  const shardCountEl = document.getElementById("shard-count");
  const whisperDirEl = document.getElementById("whisper-dir");
  const moveStateEl = document.getElementById("move-state");
  const healthBarEl = document.getElementById("health-bar");
  const noiseBarEl = document.getElementById("noise-bar");
  const staminaBarEl = document.getElementById("stamina-bar");
  const volumeSliderEl = document.getElementById("volume-slider");
  const muteBtn = document.getElementById("mute-btn");
  const pauseBtn = document.getElementById("pause-btn");

  const titleScreen = document.getElementById("title-screen");
  const pauseScreen = document.getElementById("pause-screen");
  const gameoverScreen = document.getElementById("gameover-screen");
  const victoryScreen = document.getElementById("victory-screen");
  const gameoverReasonEl = document.getElementById("gameover-reason");
  const gameoverStatsEl = document.getElementById("gameover-stats");
  const victoryTitleEl = document.getElementById("victory-title");
  const victoryStatsEl = document.getElementById("victory-stats");
  const nextLevelBtn = document.getElementById("next-level-btn");
  const levelSelectEl = document.getElementById("level-select");

  const W = canvas.width;
  const H = canvas.height;
  let totalShards = 5;

  // --- Procedural Web Audio ---
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.ambienceStarted = false;
      this.muted = false;
      this.volume = 0.75;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = this.muted ? 0 : this.volume;
          this.masterGain.connect(this.ctx.destination);
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
      if (this.ctx && !this.ambienceStarted) {
        this.startAmbience();
      }
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(1, val));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      muteBtn.textContent = this.muted ? "🔇" : "🔊";
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime);
      }
    }

    startAmbience() {
      if (!this.ctx || !this.masterGain) return;
      this.ambienceStarted = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 140;
      const ambGain = this.ctx.createGain();
      ambGain.gain.value = 0.045;
      filter.connect(ambGain);
      ambGain.connect(this.masterGain);

      [46, 48.5].forEach((freq) => {
        const osc = this.ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = freq;
        osc.connect(filter);
        osc.start();
      });
    }

    tone(freq, duration, type = "sine", gainVal = 0.08, slideTo = null) {
      if (this.muted || !this.ctx || !this.masterGain) return;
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
      gain.connect(this.masterGain);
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

    doorUnlock() {
      this.tone(220, 0.14, "square", 0.06, 330);
      setTimeout(() => this.tone(440, 0.2, "triangle", 0.07), 90);
    }

    doorOpen() {
      this.tone(130, 0.35, "sawtooth", 0.06, 85);
    }

    wallBump() {
      this.tone(68, 0.06, "sine", 0.045, 40);
    }

    whisper(pan = 0, intensity = 0.4, directionType = "forward") {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const duration = 0.55;

      // Filtered noise burst for breathy whisper
      const bufferSize = Math.floor(this.ctx.sampleRate * duration);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      // Distinct formant frequencies for left, right, and forward whispers
      const baseFreq = directionType === "left" ? 680 : directionType === "right" ? 920 : 1240;
      filter.frequency.setValueAtTime(baseFreq + intensity * 320, now);
      filter.Q.setValueAtTime(directionType === "forward" ? 3.5 : 2.2, now);

      const gain = this.ctx.createGain();
      const vol = 0.015 + intensity * 0.075;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(panner);
        panner.connect(this.masterGain || this.ctx.destination);
      } else {
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain || this.ctx.destination);
      }

      noise.start(now);
      noise.stop(now + duration);
    }
  }

  const sfx = new SoundEngine();

  // --- Level Definitions (960 x 600) ---
  const LEVELS = {
    1: {
      name: "TUTORIAL CORRIDOR",
      playerStart: { x: 85, y: 300 },
      walls: [
        { x: 0, y: 0, w: W, h: 20 },
        { x: 0, y: H - 20, w: W, h: 20 },
        { x: 0, y: 0, w: 20, h: H },
        { x: W - 20, y: 0, w: 20, h: H },
        // Single-screen tutorial corridor walls
        { x: 20, y: 20, w: W - 40, h: 170 },
        { x: 20, y: 410, w: 360, h: 170 },
        { x: 540, y: 410, w: 400, h: 170 }
      ],
      creaks: [{ x: 260, y: 250, w: 90, h: 100 }],
      shadows: [{ x: 140, y: 210, w: 80, h: 70 }],
      exit: { x: 880, y: 265, w: 45, h: 70 },
      shards: [{ x: 460, y: 500 }],
      watchers: [],
      movingBlocks: [],
      shadowEnemies: [],
      timeLimit: null,
      sconces: [
        { x: 120, y: 300, phase: 0.4, color: "rgba(255, 165, 85, 0.28)" },
        { x: 460, y: 300, phase: 1.9, color: "rgba(94, 234, 212, 0.22)" },
        { x: 820, y: 300, phase: 3.3, color: "rgba(94, 234, 212, 0.25)" }
      ]
    },
    2: {
      name: "WHISPER HALL",
      playerStart: { x: 85, y: 285 },
      walls: [
        { x: 0, y: 0, w: W, h: 20 },
        { x: 0, y: H - 20, w: W, h: 20 },
        { x: 0, y: 0, w: 20, h: H },
        { x: W - 20, y: 0, w: 20, h: H },
        { x: 180, y: 20, w: 22, h: 210 },
        { x: 180, y: 330, w: 22, h: 170 },
        { x: 350, y: 120, w: 220, h: 22 },
        { x: 350, y: 120, w: 22, h: 180 },
        { x: 350, y: 400, w: 240, h: 22 },
        { x: 550, y: 220, w: 22, h: 180 },
        { x: 720, y: 20, w: 22, h: 240 },
        { x: 720, y: 350, w: 22, h: 230 },
        { x: 260, y: 240, w: 36, h: 36 },
        { x: 455, y: 260, w: 36, h: 36 },
        { x: 640, y: 120, w: 36, h: 36 },
        { x: 820, y: 270, w: 36, h: 36 },
        // Narrow passage walls
        { x: 245, y: 310, w: 65, h: 20 },
        { x: 615, y: 205, w: 65, h: 20 }
      ],
      creaks: [
        { x: 220, y: 110, w: 95, h: 65 },
        { x: 410, y: 315, w: 110, h: 60 },
        { x: 600, y: 455, w: 95, h: 70 },
        { x: 765, y: 150, w: 100, h: 75 }
      ],
      shadows: [
        { x: 45, y: 45, w: 90, h: 80 },
        { x: 220, y: 480, w: 95, h: 75 },
        { x: 420, y: 40, w: 100, h: 60 },
        { x: 600, y: 250, w: 90, h: 90 },
        { x: 780, y: 480, w: 110, h: 75 }
      ],
      exit: { x: 890, y: 45, w: 45, h: 70 },
      shards: [
        { x: 95, y: 520 },
        { x: 280, y: 75 },
        { x: 470, y: 205 },
        { x: 645, y: 525 },
        { x: 855, y: 390 }
      ],
      watchers: [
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
      ],
      movingBlocks: [
        { x: 225, y: 210, w: 44, h: 22, axis: "x", range: 70, speed: 1.6, phase: 0 },
        { x: 420, y: 165, w: 22, h: 48, axis: "y", range: 65, speed: 1.9, phase: 1.4 },
        { x: 755, y: 295, w: 48, h: 22, axis: "x", range: 85, speed: 2.1, phase: 2.6 }
      ],
      shadowEnemies: [
        { x: 310, y: 360, r: 13, vx: 62, vy: 0, minX: 220, maxX: 335, minY: 360, maxY: 360 },
        { x: 675, y: 260, r: 13, vx: 0, vy: 70, minX: 675, maxX: 675, minY: 235, maxY: 370 }
      ],
      timeLimit: 90,
      decoys: [],
      sconces: [
        { x: 175, y: 270, phase: 0.4, color: "rgba(255, 165, 85, 0.28)" },
        { x: 350, y: 350, phase: 1.7, color: "rgba(255, 145, 70, 0.24)" },
        { x: 550, y: 170, phase: 2.9, color: "rgba(255, 165, 85, 0.25)" },
        { x: 720, y: 300, phase: 4.1, color: "rgba(220, 80, 90, 0.22)" },
        { x: 890, y: 80, phase: 5.2, color: "rgba(94, 234, 212, 0.22)" }
      ]
    },
    3: {
      name: "ECHOING LABYRINTH",
      playerStart: { x: 65, y: 300 },
      walls: [
        { x: 0, y: 0, w: W, h: 20 },
        { x: 0, y: H - 20, w: W, h: 20 },
        { x: 0, y: 0, w: 20, h: H },
        { x: W - 20, y: 0, w: 20, h: H },
        // Multi-path branching corridors
        { x: 150, y: 20, w: 22, h: 210 },
        { x: 150, y: 360, w: 22, h: 220 },
        { x: 310, y: 110, w: 22, h: 170 },
        { x: 310, y: 340, w: 22, h: 160 },
        { x: 310, y: 110, w: 190, h: 22 },
        { x: 310, y: 480, w: 210, h: 22 },
        { x: 480, y: 210, w: 22, h: 190 },
        { x: 630, y: 20, w: 22, h: 220 },
        { x: 630, y: 330, w: 22, h: 250 },
        { x: 780, y: 120, w: 22, h: 190 },
        { x: 780, y: 390, w: 22, h: 190 }
      ],
      creaks: [
        { x: 205, y: 245, w: 80, h: 75 },
        { x: 525, y: 265, w: 80, h: 70 },
        { x: 685, y: 140, w: 75, h: 75 }
      ],
      shadows: [
        { x: 45, y: 50, w: 80, h: 75 },
        { x: 360, y: 260, w: 90, h: 80 },
        { x: 680, y: 450, w: 80, h: 85 }
      ],
      exit: { x: 895, y: 265, w: 45, h: 70 },
      shards: [
        { x: 230, y: 75 },
        { x: 400, y: 430 },
        { x: 560, y: 150 },
        { x: 710, y: 510 },
        { x: 845, y: 75 }
      ],
      watchers: [
        { waypoints: [{ x: 230, y: 140 }, { x: 230, y: 490 }], speed: 88 },
        { waypoints: [{ x: 560, y: 90 }, { x: 560, y: 480 }], speed: 92 },
        { waypoints: [{ x: 845, y: 140 }, { x: 845, y: 490 }], speed: 95 }
      ],
      movingBlocks: [
        { x: 360, y: 195, w: 50, h: 22, axis: "x", range: 70, speed: 2.7, phase: 0 },
        { x: 675, y: 260, w: 22, h: 50, axis: "y", range: 75, speed: 2.9, phase: 1.5 }
      ],
      voidFloors: [
        { x: 205, y: 390, w: 65, h: 55, period: 4.5, phase: 0 },
        { x: 525, y: 190, w: 65, h: 55, period: 4.5, phase: 2.2 },
        { x: 685, y: 360, w: 65, h: 55, period: 4.0, phase: 1.1 }
      ],
      shadowEnemies: [
        { x: 400, y: 310, r: 13, vx: 68, vy: 0, minX: 345, maxX: 460, minY: 310, maxY: 310 },
        { x: 715, y: 300, r: 13, vx: 0, vy: 75, minX: 715, maxX: 715, minY: 220, maxY: 410 }
      ],
      decoys: [
        { x: 230, y: 520 },
        { x: 420, y: 65 },
        { x: 710, y: 65 }
      ],
      timeLimit: 105,
      sconces: [
        { x: 150, y: 295, phase: 0.3, color: "rgba(255, 165, 85, 0.25)" },
        { x: 480, y: 305, phase: 1.6, color: "rgba(220, 80, 90, 0.22)" },
        { x: 780, y: 350, phase: 3.1, color: "rgba(94, 234, 212, 0.22)" }
      ]
    },
    4: {
      name: "FINAL SANCTUM",
      playerStart: { x: 65, y: 300 },
      walls: [
        { x: 0, y: 0, w: W, h: 20 },
        { x: 0, y: H - 20, w: W, h: 20 },
        { x: 0, y: 0, w: 20, h: H },
        { x: W - 20, y: 0, w: 20, h: H },
        { x: 150, y: 20, w: 22, h: 190 },
        { x: 150, y: 380, w: 22, h: 200 },
        { x: 300, y: 120, w: 22, h: 150 },
        { x: 300, y: 340, w: 22, h: 150 },
        { x: 450, y: 20, w: 22, h: 210 },
        { x: 450, y: 370, w: 22, h: 210 },
        { x: 610, y: 120, w: 22, h: 160 },
        { x: 610, y: 340, w: 22, h: 160 },
        { x: 770, y: 20, w: 22, h: 220 },
        { x: 770, y: 360, w: 22, h: 220 }
      ],
      creaks: [
        { x: 205, y: 250, w: 75, h: 75 },
        { x: 505, y: 250, w: 80, h: 75 },
        { x: 665, y: 150, w: 80, h: 70 }
      ],
      shadows: [
        { x: 45, y: 45, w: 80, h: 75 },
        { x: 350, y: 255, w: 80, h: 80 },
        { x: 665, y: 460, w: 80, h: 85 }
      ],
      exit: { x: 895, y: 265, w: 45, h: 70 },
      shards: [
        { x: 225, y: 80 },
        { x: 375, y: 510 },
        { x: 530, y: 90 },
        { x: 690, y: 515 },
        { x: 840, y: 110 }
      ],
      watchers: [
        { waypoints: [{ x: 225, y: 140 }, { x: 225, y: 490 }], speed: 94 },
        { waypoints: [{ x: 375, y: 90 }, { x: 375, y: 450 }], speed: 96 },
        { waypoints: [{ x: 530, y: 140 }, { x: 530, y: 490 }], speed: 98 },
        { waypoints: [{ x: 840, y: 160 }, { x: 840, y: 490 }], speed: 102 }
      ],
      movingBlocks: [
        { x: 345, y: 190, w: 50, h: 22, axis: "x", range: 65, speed: 3.0, phase: 0 },
        { x: 660, y: 270, w: 22, h: 52, axis: "y", range: 75, speed: 3.1, phase: 1.4 }
      ],
      shadowEnemies: [
        { x: 225, y: 300, r: 13, vx: 72, vy: 0, minX: 185, maxX: 280, minY: 300, maxY: 300 },
        { x: 530, y: 300, r: 13, vx: 0, vy: 76, minX: 530, maxX: 530, minY: 190, maxY: 410 },
        { x: 690, y: 300, r: 13, vx: 74, vy: 0, minX: 645, maxX: 750, minY: 300, maxY: 300 }
      ],
      voidFloors: [
        { x: 205, y: 410, w: 65, h: 55, period: 4.0, phase: 0 },
        { x: 500, y: 140, w: 65, h: 55, period: 4.0, phase: 2.0 },
        { x: 660, y: 370, w: 65, h: 55, period: 3.8, phase: 1.0 }
      ],
      decoys: [
        { x: 225, y: 520 },
        { x: 375, y: 65 },
        { x: 530, y: 520 },
        { x: 690, y: 65 }
      ],
      timeLimit: 110,
      sconces: [
        { x: 150, y: 295, phase: 0.3, color: "rgba(255, 165, 85, 0.25)" },
        { x: 450, y: 295, phase: 1.6, color: "rgba(220, 80, 90, 0.22)" },
        { x: 770, y: 295, phase: 3.1, color: "rgba(94, 234, 212, 0.25)" }
      ]
    },
    5: {
      name: "ABYSSAL CORE",
      playerStart: { x: 60, y: 300 },
      walls: [
        { x: 0, y: 0, w: W, h: 20 },
        { x: 0, y: H - 20, w: W, h: 20 },
        { x: 0, y: 0, w: 20, h: H },
        { x: W - 20, y: 0, w: 20, h: H },
        { x: 140, y: 20, w: 22, h: 185 },
        { x: 140, y: 395, w: 22, h: 185 },
        { x: 290, y: 110, w: 22, h: 160 },
        { x: 290, y: 330, w: 22, h: 160 },
        { x: 440, y: 20, w: 22, h: 200 },
        { x: 440, y: 380, w: 22, h: 200 },
        { x: 600, y: 110, w: 22, h: 165 },
        { x: 600, y: 325, w: 22, h: 165 },
        { x: 760, y: 20, w: 22, h: 210 },
        { x: 760, y: 370, w: 22, h: 210 }
      ],
      creaks: [
        { x: 195, y: 245, w: 75, h: 80 },
        { x: 495, y: 245, w: 80, h: 80 },
        { x: 655, y: 140, w: 80, h: 75 }
      ],
      shadows: [
        { x: 45, y: 45, w: 75, h: 75 },
        { x: 345, y: 255, w: 75, h: 80 },
        { x: 655, y: 455, w: 80, h: 85 }
      ],
      exit: { x: 895, y: 265, w: 45, h: 70 },
      shards: [
        { x: 215, y: 75 },
        { x: 365, y: 515 },
        { x: 520, y: 80 },
        { x: 680, y: 515 },
        { x: 835, y: 95 }
      ],
      watchers: [
        { waypoints: [{ x: 215, y: 130 }, { x: 215, y: 495 }], speed: 102 },
        { waypoints: [{ x: 365, y: 85 }, { x: 365, y: 455 }], speed: 105 },
        { waypoints: [{ x: 520, y: 130 }, { x: 520, y: 495 }], speed: 108 },
        { waypoints: [{ x: 680, y: 110 }, { x: 680, y: 470 }], speed: 110 },
        { waypoints: [{ x: 835, y: 150 }, { x: 835, y: 495 }], speed: 112 }
      ],
      movingBlocks: [
        { x: 335, y: 185, w: 50, h: 22, axis: "x", range: 70, speed: 3.3, phase: 0 },
        { x: 650, y: 265, w: 22, h: 52, axis: "y", range: 80, speed: 3.4, phase: 1.4 }
      ],
      shadowEnemies: [
        { x: 215, y: 300, r: 13, vx: 78, vy: 0, minX: 175, maxX: 270, minY: 300, maxY: 300 },
        { x: 520, y: 300, r: 13, vx: 0, vy: 82, minX: 520, maxX: 520, minY: 185, maxY: 415 },
        { x: 680, y: 300, r: 13, vx: 80, vy: 0, minX: 635, maxX: 740, minY: 300, maxY: 300 }
      ],
      voidFloors: [
        { x: 195, y: 410, w: 65, h: 55, period: 3.6, phase: 0 },
        { x: 495, y: 140, w: 65, h: 55, period: 3.6, phase: 1.8 },
        { x: 655, y: 370, w: 65, h: 55, period: 3.5, phase: 0.9 }
      ],
      decoys: [
        { x: 215, y: 520 },
        { x: 365, y: 65 },
        { x: 520, y: 520 },
        { x: 680, y: 65 }
      ],
      timeLimit: 115,
      sconces: [
        { x: 140, y: 295, phase: 0.3, color: "rgba(255, 165, 85, 0.25)" },
        { x: 440, y: 295, phase: 1.6, color: "rgba(220, 80, 90, 0.22)" },
        { x: 760, y: 295, phase: 3.1, color: "rgba(94, 234, 212, 0.25)" }
      ]
    }
  };

  let levelIndex = 1;
  let WALLS = LEVELS[1].walls;
  let CREAKS = LEVELS[1].creaks;
  let SHADOWS = LEVELS[1].shadows;
  let EXIT_GATE = LEVELS[1].exit;

  // --- Game State ---
  let state = "title"; // title | playing | paused | gameover | victory
  let keys = {};
  let player, shards, watchers, movingBlocks, shadowEnemies, voidFloors, ripples, particles, dustMotes, sconces;
  let noiseLevel = 0;
  let score = 0;
  let elapsedTime = 0;
  let timeRemaining = null;
  let lastTime = 0;
  let stepTimer = 0;
  let creakCooldown = 0;
  let whisperTimer = 0;
  let dangerPulse = 0;
  let shakeTimer = 0;
  let shakeIntensity = 0;
  let whisperFeedback = { angle: 0, intensity: 0, alpha: 0, direction: "forward" };

  // --- Offscreen Procedural Textures & Lighting ---
  const lightCanvas = document.createElement("canvas");
  lightCanvas.width = W;
  lightCanvas.height = H;
  const lightCtx = lightCanvas.getContext("2d");

  let floorPattern = null;
  let wallPattern = null;

  function buildTextures() {
    // Aged stone/plank floor texture (64x64)
    const fc = document.createElement("canvas");
    fc.width = 64;
    fc.height = 64;
    const fctx = fc.getContext("2d");
    fctx.fillStyle = "#0b0e14";
    fctx.fillRect(0, 0, 64, 64);
    fctx.strokeStyle = "#141923";
    fctx.lineWidth = 1;
    for (let y = 0; y < 64; y += 16) {
      fctx.beginPath();
      fctx.moveTo(0, y);
      fctx.lineTo(64, y);
      fctx.stroke();
      const offset = (y / 16) % 2 === 0 ? 0 : 32;
      fctx.beginPath();
      fctx.moveTo(offset, y);
      fctx.lineTo(offset, y + 16);
      fctx.stroke();
    }
    // Subtle grime & grain
    for (let i = 0; i < 45; i++) {
      fctx.fillStyle = Math.random() > 0.5 ? "rgba(0,0,0,0.28)" : "rgba(35,45,62,0.12)";
      fctx.fillRect(Math.random() * 64, Math.random() * 64, 2, 2);
    }
    floorPattern = ctx.createPattern(fc, "repeat");

    // Weathered stone wall texture (48x48)
    const wc = document.createElement("canvas");
    wc.width = 48;
    wc.height = 48;
    const wctx = wc.getContext("2d");
    wctx.fillStyle = "#181d27";
    wctx.fillRect(0, 0, 48, 48);
    wctx.strokeStyle = "#0b0e14";
    wctx.lineWidth = 2;
    wctx.strokeRect(1, 1, 46, 22);
    wctx.strokeRect(-22, 25, 46, 22);
    wctx.strokeRect(26, 25, 46, 22);
    // Cracks / weathering
    wctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
    wctx.lineWidth = 1;
    wctx.beginPath();
    wctx.moveTo(10, 6);
    wctx.lineTo(16, 14);
    wctx.lineTo(13, 20);
    wctx.stroke();
    wallPattern = ctx.createPattern(wc, "repeat");
  }

  buildTextures();

  function resetGame(lvl = 1) {
    levelIndex = lvl;
    const cfg = LEVELS[levelIndex];
    WALLS = cfg.walls;
    CREAKS = cfg.creaks;
    SHADOWS = cfg.shadows;
    EXIT_GATE = cfg.exit;
    totalShards = cfg.shards.length;

    player = {
      x: cfg.playerStart.x,
      y: cfg.playerStart.y,
      safeX: cfg.playerStart.x,
      safeY: cfg.playerStart.y,
      r: 12,
      vx: 0,
      vy: 0,
      angle: 0,
      walkCycle: 0,
      moveState: "idle", // idle | sneaking | walking | dashing
      health: 100,
      maxHealth: 100,
      invulnTimer: 0,
      speed: 155,
      sneakSpeed: 82,
      dashSpeed: 340,
      stamina: 100,
      dashTimer: 0,
      dashCooldown: 0,
      inShadow: false,
      shadowAlpha: 1
    };

    shards = cfg.shards.map((p) => ({ x: p.x, y: p.y, r: 9, collected: false, pulse: Math.random() * 6 }));
    watchers = cfg.watchers.map((w) => ({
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
    dustMotes = Array.from({ length: 45 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 10,
      vy: -4 - Math.random() * 10,
      r: 0.8 + Math.random() * 1.4,
      alpha: 0.15 + Math.random() * 0.35
    }));
    sconces = cfg.sconces;
    movingBlocks = (cfg.movingBlocks || []).map((b) => ({
      ...b,
      baseX: b.x,
      baseY: b.y
    }));
    shadowEnemies = (cfg.shadowEnemies || []).map((e) => ({ ...e }));
    voidFloors = (cfg.voidFloors || []).map((v) => ({ ...v, open: false, warning: false }));
    timeRemaining = cfg.timeLimit;
    noiseLevel = 0;
    elapsedTime = 0;
    stepTimer = 0;
    creakCooldown = 0;
    whisperTimer = 1.2;
    dangerPulse = 0;
    whisperFeedback = { angle: 0, intensity: 0, alpha: 0, direction: "forward" };
    updateHUD();
  }

  function triggerDefeat(reason) {
    state = "gameover";
    sfx.caught();
    gameoverReasonEl.textContent = reason;
    gameoverStatsEl.textContent = `Level ${levelIndex} • Final Score: ${score} • Time: ${elapsedTime.toFixed(1)}s`;
    showOverlay(gameoverScreen);
  }

  function triggerVictory() {
    state = "victory";
    sfx.win();
    if (levelIndex < 5) {
      saveProgress(levelIndex + 1);
      selectedLevel = levelIndex + 1;
      renderLevelSelect();
      victoryTitleEl.textContent = `LEVEL ${levelIndex} CLEARED`;
      nextLevelBtn.style.display = "inline-block";
    } else {
      victoryTitleEl.textContent = "ESCAPED G0226";
      nextLevelBtn.style.display = "none";
    }
    victoryStatsEl.textContent = `Final Score: ${score} • Completion Time: ${elapsedTime.toFixed(1)}s`;
    showOverlay(victoryScreen);
  }

  function showOverlay(target) {
    [titleScreen, pauseScreen, gameoverScreen, victoryScreen].forEach((el) => {
      el.classList.toggle("active", el === target);
    });
  }

  const STORAGE_KEY = "g0226_unlocked_level";
  let unlockedLevel = Math.max(1, Math.min(5, Number(localStorage.getItem(STORAGE_KEY)) || 1));
  let selectedLevel = unlockedLevel;

  function saveProgress(lvl) {
    if (lvl > unlockedLevel && lvl <= 5) {
      unlockedLevel = lvl;
      localStorage.setItem(STORAGE_KEY, String(unlockedLevel));
    }
  }

  function renderLevelSelect() {
    if (!levelSelectEl) return;
    levelSelectEl.innerHTML = "";
    for (let i = 1; i <= 5; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lvl-btn${i === selectedLevel ? " selected" : ""}`;
      btn.disabled = i > unlockedLevel;
      btn.textContent = i > unlockedLevel ? `🔒 L${i}` : `L${i}`;
      btn.title = LEVELS[i].name;
      btn.addEventListener("click", () => {
        selectedLevel = i;
        renderLevelSelect();
      });
      levelSelectEl.appendChild(btn);
    }
  }

  function startGame() {
    sfx.init();
    score = 0;
    resetGame(selectedLevel);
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

  // Circle vs AABB collision resolution (walls + moving obstacles)
  function resolveWalls(entity) {
    const obstacles = WALLS.concat(movingBlocks || []);
    for (const wall of obstacles) {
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

    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
    const targetShadowAlpha = player.inShadow ? 0.45 : 1.0;
    player.shadowAlpha += (targetShadowAlpha - player.shadowAlpha) * Math.min(1, dt * 10);

    // Countdown timer (when active on level)
    if (timeRemaining !== null) {
      timeRemaining = Math.max(0, timeRemaining - dt);
      if (timeRemaining <= 0) {
        state = "gameover";
        sfx.caught();
        gameoverReasonEl.textContent = "Time ran out in Whisper Hall.";
        showOverlay(gameoverScreen);
        return;
      }
    }

    // Update moving obstacles
    for (const b of movingBlocks) {
      const offset = Math.sin(elapsedTime * b.speed + b.phase) * b.range;
      if (b.axis === "x") b.x = b.baseX + offset;
      else b.y = b.baseY + offset;
    }

    // Update disappearing floor sections
    let onVoid = false;
    for (const v of voidFloors) {
      const cycle = ((elapsedTime + v.phase) % v.period) / v.period;
      v.warning = cycle >= 0.45 && cycle < 0.65;
      v.open = cycle >= 0.65;
      if (v.open && pointInRect(player.x, player.y, v)) {
        onVoid = true;
        if (player.invulnTimer <= 0) {
          player.health = Math.max(0, player.health - 25);
          player.invulnTimer = 1.1;
          player.x = player.safeX;
          player.y = player.safeY;
          player.vx = 0;
          player.vy = 0;
          sfx.caught();
          spawnParticles(player.x, player.y, "#f43f5e", 12);
          if (player.health <= 0) {
            state = "gameover";
            gameoverReasonEl.textContent = "You fell into a vanished floor section.";
            showOverlay(gameoverScreen);
            return;
          }
        }
      }
    }
    if (!onVoid) {
      player.safeX = player.x;
      player.safeY = player.y;
    }

    // Update shadow enemies
    for (const e of shadowEnemies) {
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.x < e.minX || e.x > e.maxX) e.vx *= -1;
      if (e.y < e.minY || e.y > e.maxY) e.vy *= -1;
      if (player.invulnTimer <= 0 && Math.hypot(player.x - e.x, player.y - e.y) < player.r + e.r - 2) {
        player.health = Math.max(0, player.health - 25);
        player.invulnTimer = 1.1;
        sfx.caught();
        spawnParticles(player.x, player.y, "#f43f5e", 12);
        if (player.health <= 0) {
          state = "gameover";
          gameoverReasonEl.textContent = "A Shadow Stalker consumed you in the narrow passage.";
          showOverlay(gameoverScreen);
          return;
        }
      }
    }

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
      player.angle = Math.atan2(iy, ix);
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

    // Move player with smooth acceleration & movement state tracking
    let targetSpd = player.speed;
    if (player.dashTimer > 0) {
      targetSpd = player.dashSpeed;
      player.moveState = "dashing";
    } else if (moving && sneaking) {
      targetSpd = player.sneakSpeed;
      player.moveState = "sneaking";
    } else if (moving) {
      player.moveState = "walking";
    } else {
      targetSpd = 0;
      player.moveState = "idle";
    }

    const accel = Math.min(1, dt * 14);
    player.vx += (ix * targetSpd - player.vx) * accel;
    player.vy += (iy * targetSpd - player.vy) * accel;

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Boundary restrictions & wall collision
    player.x = Math.max(20 + player.r, Math.min(W - 20 - player.r, player.x));
    player.y = Math.max(20 + player.r, Math.min(H - 20 - player.r, player.y));
    resolveWalls(player);

    if (player.invulnTimer > 0) player.invulnTimer -= dt;
    const actualSpeed = Math.hypot(player.vx, player.vy);
    if (actualSpeed > 8) {
      player.walkCycle += dt * (actualSpeed * 0.085);
    }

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
    const prevCollected = shards.filter((s) => s.collected).length;
    for (const s of shards) {
      s.pulse += dt * 3.5;
      if (!s.collected && Math.hypot(player.x - s.x, player.y - s.y) < player.r + s.r + 4) {
        s.collected = true;
        score += 100;
        sfx.shard();
        spawnParticles(s.x, s.y, "#5eead4", 16);
      }
    }

    const collectedCount = shards.filter((s) => s.collected).length;
    if (prevCollected < totalShards && collectedCount === totalShards) {
      sfx.doorUnlock();
    }

    // Check exit
    if (collectedCount === totalShards && pointInRect(player.x, player.y, EXIT_GATE)) {
      sfx.doorOpen();
      score += 250 * levelIndex + (timeRemaining ? Math.round(timeRemaining * 5) : 0);
      triggerVictory();
      return;
    }

    // Update watchers
    for (const w of watchers) {
      const distToPlayer = Math.hypot(player.x - w.x, player.y - w.y);
      const angleToPlayer = Math.atan2(player.y - w.y, player.x - w.x);
      let angleDiff = Math.abs(angleToPlayer - w.angle);
      if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;

      const sightRange = player.inShadow ? 60 + levelIndex * 5 : 135 + levelIndex * 14;
      const coneHalf = 0.5 + levelIndex * 0.03;
      const seesPlayer = distToPlayer < sightRange && angleDiff < coneHalf;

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

      // Watcher contact damage with invulnerability frames & knockback
      if (player.invulnTimer <= 0 && Math.hypot(player.x - w.x, player.y - w.y) < player.r + w.r - 2) {
        const dmg = 25 + levelIndex * 5;
        player.health = Math.max(0, player.health - dmg);
        player.invulnTimer = 1.25;
        sfx.caught();
        shakeTimer = 0.28;
        shakeIntensity = 7;
        spawnParticles(player.x, player.y, "#f43f5e", 14);

        // Knockback away from watcher
        const kx = player.x - w.x;
        const ky = player.y - w.y;
        const klen = Math.hypot(kx, ky) || 1;
        player.vx = (kx / klen) * 240;
        player.vy = (ky / klen) * 240;

        if (player.health <= 0) {
          state = "gameover";
          gameoverReasonEl.textContent =
            w.mode === "chase"
              ? "A Hall Watcher caught you in the corridor."
              : "A Hall Watcher tracked your echo.";
          showOverlay(gameoverScreen);
          return;
        }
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

    // Update dust motes
    for (const m of dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < 0) m.y = H;
      if (m.x < 0) m.x = W;
      if (m.x > W) m.x = 0;
    }

    // Danger pulse when any watcher is chasing
    const chasing = watchers.some((w) => w.mode === "chase");
    dangerPulse = chasing ? Math.min(1, dangerPulse + dt * 3) : Math.max(0, dangerPulse - dt * 2);

    // Directional Whisper Audio Clues & Visual Feedback (coupled to movement)
    if (whisperFeedback.alpha > 0) {
      whisperFeedback.alpha = Math.max(0, whisperFeedback.alpha - dt * 1.1);
    }
    const moveFactor = player.moveState === "sneaking" ? 1.25 : player.moveState === "walking" ? 1.0 : 0.7;
    whisperTimer -= dt * moveFactor;
    if (whisperTimer <= 0) {
      let target = null;
      let minDist = Infinity;
      for (const s of shards) {
        if (!s.collected) {
          const d = Math.hypot(s.x - player.x, s.y - player.y);
          if (d < minDist) {
            minDist = d;
            target = s;
          }
        }
      }
      if (!target) {
        target = { x: EXIT_GATE.x + EXIT_GATE.w / 2, y: EXIT_GATE.y + EXIT_GATE.h / 2 };
        minDist = Math.hypot(target.x - player.x, target.y - player.y);
      }

      const angleToTarget = Math.atan2(target.y - player.y, target.x - player.x);
      let relAngle = angleToTarget - player.angle;
      while (relAngle > Math.PI) relAngle -= Math.PI * 2;
      while (relAngle < -Math.PI) relAngle += Math.PI * 2;

      const pan = Math.sin(relAngle);
      const directionType = Math.abs(relAngle) < 0.45 ? "forward" : relAngle < 0 ? "left" : "right";
      const baseIntensity = Math.max(0.15, Math.min(1, 1 - minDist / 650));
      const intensity = Math.min(1, baseIntensity * (player.moveState === "sneaking" ? 1.15 : 1));

      const decoys = LEVELS[levelIndex].decoys || [];
      const decoyChance = levelIndex >= 3 ? 0.42 : 0.32;
      const useDecoy = decoys.length > 0 && Math.random() < decoyChance;
      if (useDecoy) {
        const decoy = decoys[Math.floor(Math.random() * decoys.length)];
        const dAngle = Math.atan2(decoy.y - player.y, decoy.x - player.x);
        let dRel = dAngle - player.angle;
        while (dRel > Math.PI) dRel -= Math.PI * 2;
        while (dRel < -Math.PI) dRel += Math.PI * 2;
        const dDir = Math.abs(dRel) < 0.45 ? "forward" : dRel < 0 ? "left" : "right";
        sfx.whisper(Math.sin(dRel), 0.25, dDir);
        whisperFeedback = { angle: dAngle, intensity: 0.25, alpha: 0.45, direction: dDir, isDecoy: true };
      } else {
        sfx.whisper(pan, intensity, directionType);
        whisperFeedback = {
          angle: angleToTarget,
          intensity,
          alpha: 0.45 + intensity * 0.55,
          direction: directionType,
          isDecoy: false
        };
      }
      whisperTimer = 2.2 - intensity * 1.05;
    }

    updateHUD(collectedCount);
  }

  function updateHUD(collectedCount = 0) {
    levelDisplayEl.textContent = `${levelIndex} / 5`;
    scoreDisplayEl.textContent = `${score}`;
    timeLeftEl.textContent = timeRemaining === null ? "--" : `${Math.ceil(timeRemaining)}s`;
    shardCountEl.textContent = `${collectedCount} / ${totalShards}`;
    const dirLabel =
      whisperFeedback.direction === "left"
        ? "◀ LEFT"
        : whisperFeedback.direction === "right"
        ? "▶ RIGHT"
        : "▲ FWD";
    whisperDirEl.textContent = whisperFeedback.isDecoy ? `${dirLabel}*` : dirLabel;
    whisperDirEl.style.color = whisperFeedback.isDecoy ? "#f59e0b" : "#5eead4";
    moveStateEl.textContent = player.moveState.toUpperCase();
    healthBarEl.style.width = `${Math.round((player.health / player.maxHealth) * 100)}%`;
    noiseBarEl.style.width = `${Math.round(noiseLevel)}%`;
    staminaBarEl.style.width = `${Math.round(player.stamina)}%`;
  }

  function render() {
    ctx.save();
    if (shakeTimer > 0) {
      const sx = (Math.random() - 0.5) * 2 * shakeIntensity * (shakeTimer / 0.28);
      const sy = (Math.random() - 0.5) * 2 * shakeIntensity * (shakeTimer / 0.28);
      ctx.translate(sx, sy);
    }

    // 1. Textured floor
    ctx.fillStyle = floorPattern || "#080c14";
    ctx.fillRect(0, 0, W, H);

    // 2. Shadow alcoves
    for (const s of SHADOWS) {
      const grad = ctx.createRadialGradient(
        s.x + s.w / 2,
        s.y + s.h / 2,
        8,
        s.x + s.w / 2,
        s.y + s.h / 2,
        Math.max(s.w, s.h) * 0.75
      );
      grad.addColorStop(0, "rgba(2, 3, 6, 0.92)");
      grad.addColorStop(1, "rgba(2, 3, 6, 0.45)");
      ctx.fillStyle = grad;
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = "rgba(94, 234, 212, 0.08)";
      ctx.strokeRect(s.x, s.y, s.w, s.h);
    }

    // 3. Creaking wooden floorboards
    for (const c of CREAKS) {
      ctx.fillStyle = "#211611";
      ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = "#120b08";
      ctx.lineWidth = 1;
      for (let py = c.y + 10; py < c.y + c.h; py += 12) {
        ctx.beginPath();
        ctx.moveTo(c.x, py);
        ctx.lineTo(c.x + c.w, py);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(245, 158, 11, 0.35)";
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.setLineDash([]);
    }

    // 3b. Disappearing floor sections
    for (const v of voidFloors) {
      if (v.open) {
        ctx.fillStyle = "#020306";
        ctx.fillRect(v.x, v.y, v.w, v.h);
        ctx.strokeStyle = "rgba(244, 63, 94, 0.55)";
        ctx.strokeRect(v.x, v.y, v.w, v.h);
      } else if (v.warning) {
        ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
        ctx.fillRect(v.x, v.y, v.w, v.h);
        ctx.strokeStyle = "#f59e0b";
        ctx.strokeRect(v.x, v.y, v.w, v.h);
      } else {
        ctx.fillStyle = "rgba(30, 41, 59, 0.35)";
        ctx.fillRect(v.x, v.y, v.w, v.h);
      }
    }

    // 4. Heavy Iron/Wood Exit Door
    const allCollected = shards.every((s) => s.collected);
    ctx.save();
    ctx.fillStyle = allCollected ? "#102a27" : "#1c1917";
    ctx.fillRect(EXIT_GATE.x, EXIT_GATE.y, EXIT_GATE.w, EXIT_GATE.h);
    // Door planks & iron bars
    ctx.strokeStyle = allCollected ? "#5eead4" : "#44403c";
    ctx.lineWidth = 2;
    ctx.strokeRect(EXIT_GATE.x, EXIT_GATE.y, EXIT_GATE.w, EXIT_GATE.h);
    for (let by = EXIT_GATE.y + 14; by < EXIT_GATE.y + EXIT_GATE.h; by += 18) {
      ctx.beginPath();
      ctx.moveTo(EXIT_GATE.x + 4, by);
      ctx.lineTo(EXIT_GATE.x + EXIT_GATE.w - 4, by);
      ctx.stroke();
    }
    ctx.fillStyle = allCollected ? "#5eead4" : "#a8a29e";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(allCollected ? "OPEN" : "LOCKED", EXIT_GATE.x + EXIT_GATE.w / 2, EXIT_GATE.y + EXIT_GATE.h / 2 + 4);
    ctx.restore();

    // 5. Sound Ripples
    for (const rp of ripples) {
      const alpha = 1 - rp.r / rp.maxR;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = rp.color.replace(/[\d.]+\)$/, `${(alpha * 0.7).toFixed(2)})`);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 6. Resonance Shards
    for (const s of shards) {
      if (s.collected) continue;
      const glow = 4 + Math.sin(s.pulse) * 2;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#5eead4";
      ctx.shadowColor = "#5eead4";
      ctx.shadowBlur = 12 + glow;
      ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();
    }

    // 7. Watchers + Sight Cones
    for (const w of watchers) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.arc(w.x, w.y, 155, w.angle - 0.55, w.angle + 0.55);
      ctx.closePath();
      ctx.fillStyle =
        w.mode === "chase"
          ? "rgba(244, 63, 94, 0.26)"
          : w.mode === "investigate"
          ? "rgba(245, 158, 11, 0.2)"
          : "rgba(148, 163, 184, 0.1)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fillStyle = w.mode === "chase" ? "#e11d48" : w.mode === "investigate" ? "#d97706" : "#64748b";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#090d16";
      ctx.stroke();

      // Glowing eyes
      const ex = Math.cos(w.angle) * 5;
      const ey = Math.sin(w.angle) * 5;
      ctx.fillStyle = w.mode === "chase" ? "#fff1f2" : "#fde68a";
      ctx.beginPath();
      ctx.arc(w.x + ex - ey * 0.4, w.y + ey + ex * 0.4, 2, 0, Math.PI * 2);
      ctx.arc(w.x + ex + ey * 0.4, w.y + ey - ex * 0.4, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Animated Playable Character
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);
    const stride = player.moveState === "idle" ? 0 : Math.sin(player.walkCycle) * 3.5;
    const bob = player.moveState === "idle" ? 0 : Math.abs(Math.cos(player.walkCycle)) * 1.2;
    const flashDamage = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 12) % 2 === 0;

    // Shoulders / animated arms
    ctx.fillStyle = flashDamage ? "#f43f5e" : player.inShadow ? "rgba(94, 234, 212, 0.35)" : "#475569";
    ctx.beginPath();
    ctx.arc(stride, -9, 4.2, 0, Math.PI * 2);
    ctx.arc(-stride, 9, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Body / head with smooth shadow transition
    ctx.beginPath();
    ctx.arc(0, 0, player.r - 1 + bob * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = flashDamage ? "#fda4af" : `rgba(226, 232, 240, ${player.shadowAlpha.toFixed(2)})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = flashDamage ? "#f43f5e" : "#5eead4";
    ctx.stroke();

    // Flashlight emitter
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(player.r - 3, -2, 5, 4);
    ctx.restore();

    // 9. Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // 10. Textured Stone Walls & Moving Blockers with drop shadow
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = wallPattern || "#161e2e";
    ctx.strokeStyle = "#2b3954";
    ctx.lineWidth = 1.5;
    for (const wall of WALLS) {
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
    }
    ctx.fillStyle = "#292524";
    ctx.strokeStyle = "#f59e0b";
    for (const b of movingBlocks) {
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    ctx.restore();

    // 10b. Shadow Enemies
    for (const e of shadowEnemies) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 3, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(2, 4, 9, 0.85)";
      ctx.fill();
      ctx.strokeStyle = "rgba(244, 63, 94, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#f43f5e";
      ctx.beginPath();
      ctx.arc(e.x - 4, e.y - 2, 2, 0, Math.PI * 2);
      ctx.arc(e.x + 4, e.y - 2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 11. Atmospheric Darkness & Dynamic Lighting Layer
    lightCtx.globalCompositeOperation = "source-over";
    lightCtx.fillStyle = levelIndex >= 3 ? "rgba(2, 3, 7, 0.91)" : "rgba(3, 5, 10, 0.84)";
    lightCtx.fillRect(0, 0, W, H);

    lightCtx.globalCompositeOperation = "destination-out";

    // Player ambient halo
    const pHalo = lightCtx.createRadialGradient(player.x, player.y, 12, player.x, player.y, 115);
    pHalo.addColorStop(0, "rgba(0, 0, 0, 0.95)");
    pHalo.addColorStop(1, "rgba(0, 0, 0, 0)");
    lightCtx.fillStyle = pHalo;
    lightCtx.beginPath();
    lightCtx.arc(player.x, player.y, 115, 0, Math.PI * 2);
    lightCtx.fill();

    // Player flashlight cone
    const coneLen = levelIndex >= 3 ? 195 : 250;
    const coneGrad = lightCtx.createRadialGradient(player.x, player.y, 10, player.x, player.y, coneLen);
    coneGrad.addColorStop(0, "rgba(0, 0, 0, 0.95)");
    coneGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    lightCtx.fillStyle = coneGrad;
    lightCtx.beginPath();
    lightCtx.moveTo(player.x, player.y);
    lightCtx.arc(player.x, player.y, coneLen, player.angle - 0.42, player.angle + 0.42);
    lightCtx.closePath();
    lightCtx.fill();

    // Flickering wall sconces
    for (const sc of sconces) {
      const flicker = 0.82 + Math.sin(elapsedTime * 7 + sc.phase) * 0.12 + Math.sin(elapsedTime * 19 + sc.phase) * 0.06;
      const r = 95 * flicker;
      const sGrad = lightCtx.createRadialGradient(sc.x, sc.y, 4, sc.x, sc.y, r);
      sGrad.addColorStop(0, "rgba(0, 0, 0, 0.85)");
      sGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      lightCtx.fillStyle = sGrad;
      lightCtx.beginPath();
      lightCtx.arc(sc.x, sc.y, r, 0, Math.PI * 2);
      lightCtx.fill();
    }

    ctx.drawImage(lightCanvas, 0, 0);

    // Warm sconce tint
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const sc of sconces) {
      const flicker = 0.85 + Math.sin(elapsedTime * 7 + sc.phase) * 0.15;
      const tGrad = ctx.createRadialGradient(sc.x, sc.y, 2, sc.x, sc.y, 85 * flicker);
      tGrad.addColorStop(0, sc.color);
      tGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.arc(sc.x, sc.y, 85 * flicker, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 12. Floating Dust Motes & Drifting Fog
    ctx.fillStyle = "#cbd5e1";
    for (const m of dustMotes) {
      ctx.globalAlpha = m.alpha;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const fogX = (elapsedTime * 18) % W;
    const fogGrad = ctx.createLinearGradient(fogX - W, 0, fogX, H);
    fogGrad.addColorStop(0, "rgba(15, 23, 42, 0.04)");
    fogGrad.addColorStop(0.5, "rgba(30, 41, 59, 0.12)");
    fogGrad.addColorStop(1, "rgba(15, 23, 42, 0.04)");
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, 0, W, H);

    // 12b. Directional Whisper Visual Feedback Arc around player
    if (whisperFeedback.alpha > 0.02) {
      ctx.save();
      ctx.translate(player.x, player.y);
      const radius = 24 + (1 - whisperFeedback.alpha) * 14;
      const spread = 0.35 + whisperFeedback.intensity * 0.35;
      ctx.beginPath();
      ctx.arc(0, 0, radius, whisperFeedback.angle - spread, whisperFeedback.angle + spread);
      const arcColor = whisperFeedback.isDecoy
        ? `rgba(245, 158, 11, ${(whisperFeedback.alpha * 0.65).toFixed(2)})`
        : `rgba(94, 234, 212, ${(whisperFeedback.alpha * 0.85).toFixed(2)})`;
      ctx.strokeStyle = arcColor;
      ctx.lineWidth = 2 + whisperFeedback.intensity * 2.5;
      ctx.shadowColor = whisperFeedback.isDecoy ? "#f59e0b" : "#5eead4";
      ctx.shadowBlur = 10 * whisperFeedback.intensity;
      ctx.stroke();
      ctx.restore();
    }

    // 13. Horror Vignette & Danger Pulse
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.65);
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, `rgba(${Math.round(110 * dangerPulse)}, 0, 0, ${(0.55 + dangerPulse * 0.25).toFixed(2)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // 14. Level 1 Tutorial Prompt
    if (levelIndex === 1 && state === "playing") {
      ctx.save();
      ctx.fillStyle = "rgba(228, 235, 245, 0.82)";
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        "LEVEL 1: TUTORIAL CORRIDOR — Follow the whisper clues to the Resonance Shard, then reach the safe Exit.",
        W / 2,
        46
      );
      ctx.restore();
    }
    ctx.restore();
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

  const menuMain = document.getElementById("menu-main");
  const menuLevels = document.getElementById("menu-levels");
  const menuInstructions = document.getElementById("menu-instructions");
  const menuSound = document.getElementById("menu-sound");
  const menuVolumeSlider = document.getElementById("menu-volume-slider");
  const menuMuteBtn = document.getElementById("menu-mute-btn");

  function showMenuSection(section) {
    [menuMain, menuLevels, menuInstructions, menuSound].forEach((el) => {
      if (el) el.classList.toggle("hidden-sub", el !== section);
    });
  }

  document.getElementById("menu-levels-btn").addEventListener("click", () => showMenuSection(menuLevels));
  document.getElementById("menu-instructions-btn").addEventListener("click", () => showMenuSection(menuInstructions));
  document.getElementById("menu-sound-btn").addEventListener("click", () => showMenuSection(menuSound));
  document.getElementById("menu-exit-btn").addEventListener("click", () => {
    window.close();
    showMenuSection(menuMain);
  });
  document.querySelectorAll(".back-menu-btn").forEach((btn) => {
    btn.addEventListener("click", () => showMenuSection(menuMain));
  });

  menuVolumeSlider.addEventListener("input", (e) => {
    const val = Number(e.target.value);
    volumeSliderEl.value = val;
    sfx.setVolume(val / 100);
  });

  menuMuteBtn.addEventListener("click", () => {
    sfx.toggleMute();
    menuMuteBtn.textContent = sfx.muted ? "MUTED" : "UNMUTED";
  });

  document.getElementById("start-btn").addEventListener("click", startGame);
  document.getElementById("resume-btn").addEventListener("click", togglePause);
  document.getElementById("restart-pause-btn").addEventListener("click", startGame);
  document.getElementById("retry-btn").addEventListener("click", () => {
    sfx.init();
    resetGame(levelIndex);
    state = "playing";
    showOverlay(null);
  });
  nextLevelBtn.addEventListener("click", () => {
    sfx.init();
    resetGame(Math.min(5, levelIndex + 1));
    state = "playing";
    showOverlay(null);
  });
  document.getElementById("play-again-btn").addEventListener("click", () => {
    sfx.init();
    resetGame(levelIndex);
    state = "playing";
    showOverlay(null);
  });
  pauseBtn.addEventListener("click", togglePause);
  muteBtn.addEventListener("click", () => sfx.toggleMute());
  volumeSliderEl.addEventListener("input", (e) => {
    sfx.setVolume(Number(e.target.value) / 100);
  });

  // Initialize background preview & start loop
  renderLevelSelect();
  resetGame(selectedLevel);
  lastTime = performance.now();
  requestAnimationFrame(loop);
})();
