/**
 * TRAPDOOR - SURVIVAL DUEL
 * Premium Canvas-based Grid Survival Game with Synthesized Web Audio
 */

// ==========================================================================
// 1. GAME CONFIGURATION & STATES
// ==========================================================================

const CONFIG = {
  speeds: {
    normal: { crackInterval: 2800, crackDuration: 3500 },
    fast: { crackInterval: 1800, crackDuration: 2500 },
    turbo: { crackInterval: 1000, crackDuration: 1500 }
  },
  difficulties: {
    // [trapSensitivity, baitResistance, pathAccuracy]
    easy: { trapDetect: 0.0, baitFlimsy: 0.9, moveDelay: 1000 },
    medium: { trapDetect: 0.3, baitFlimsy: 0.6, moveDelay: 700 },
    hard: { trapDetect: 0.8, baitFlimsy: 0.3, moveDelay: 450 },
    insane: { trapDetect: 1.0, baitFlimsy: 0.0, moveDelay: 280 }
  },
  themes: {
    ruins: {
      bg: '#0c0e0b',
      tileSolid: '#2d3326',
      tileCrack: '#634b35',
      tileHole: '#080907',
      accent: '#7bb062',
      particleColor: '#8da677',
      textColor: '#a3b899'
    },
    cyber: {
      bg: '#050a12',
      tileSolid: '#0f1b2b',
      tileCrack: '#3d1633',
      tileHole: '#020408',
      accent: '#00f0ff',
      particleColor: '#00f0ff',
      textColor: '#9deeff'
    },
    volcanic: {
      bg: '#140805',
      tileSolid: '#2a1a15',
      tileCrack: '#571c0c',
      tileHole: '#070201',
      accent: '#ff5500',
      particleColor: '#ff8800',
      textColor: '#ffaa66'
    },
    ice: {
      bg: '#08111a',
      tileSolid: '#1f2f3d',
      tileCrack: '#284654',
      tileHole: '#03060a',
      accent: '#92e0ff',
      particleColor: '#e0f7ff',
      textColor: '#bde7ff'
    }
  }
};

let gameState = 'HOME'; // HOME, COUNTDOWN, PLAYING, GAMEOVER
let settings = {
  gameMode: 'bot',
  difficulty: 'easy',
  gridSize: '7',
  speed: 'normal',
  botStyle: 'aggressive',
  skin: 'shadow',
  theme: 'ruins'
};

// Canvas & Engine details
let canvas, ctx;
let replayCanvas, replayCtx;
let gameLoopId = null;
let lastTime = 0;
let matchTimer = 0;
let matchTimerInterval = null;
let soundMuted = false;

// Entities
let grid = [];
let player = null;
let bot = null;
let particles = [];
let screenShake = 0;
const SHAKE_DECAY = 0.9;

// Scheduling collapsing tiles
let collapseTimer = 0;

// Replay recording buffer (stores last 5 seconds of snapshots)
const REPLAY_FPS = 30;
const REPLAY_MAX_FRAMES = 5 * REPLAY_FPS;
let replayBuffer = [];
let isReplaying = false;
let replayFrameIndex = 0;
let replayIntervalId = null;

// Heartbeat audio controller
let heartbeatTimer = 0;
let heartbeatInterval = 1000; // ms

// Audio Engine Context
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

const AudioEngine = {
  playSynth(freq, type, duration, volume, slideToFreq = 0) {
    if (soundMuted) return;
    try {
      const ctx = getAudioContext();
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideToFreq > 0) {
        osc.frequency.exponentialRampToValueAtTime(slideToFreq, ctx.currentTime + duration);
      }
      
      gainNode.gain.setValueAtTime(volume, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (e) {
      console.warn("Audio failure:", e);
    }
  },

  playNoise(duration, volume, isCrumble = false) {
    if (soundMuted) return;
    try {
      const ctx = getAudioContext();
      const bufferSize = ctx.sampleRate * duration;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      
      const noiseNode = ctx.createBufferSource();
      noiseNode.buffer = buffer;
      
      const filter = ctx.createBiquadFilter();
      filter.type = isCrumble ? 'lowpass' : 'bandpass';
      filter.frequency.value = isCrumble ? 200 : 1000;
      
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(volume, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      
      noiseNode.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      noiseNode.start();
    } catch (e) {
      console.warn("Audio noise failure:", e);
    }
  },

  playClick() {
    this.playSynth(800, 'triangle', 0.08, 0.2, 200);
  },

  playCountdownTick() {
    this.playSynth(600, 'sine', 0.1, 0.25);
  },

  playCountdownGo() {
    const ctx = this;
    ctx.playSynth(330, 'sawtooth', 0.15, 0.2); // E4
    setTimeout(() => ctx.playSynth(392, 'sawtooth', 0.15, 0.2), 100); // G4
    setTimeout(() => ctx.playSynth(523, 'sawtooth', 0.4, 0.25, 800), 200); // C5 slide
  },

  playCrumble() {
    this.playNoise(0.5, 0.3, true);
    this.playSynth(90, 'sine', 0.4, 0.5, 30);
  },

  playCollapse() {
    this.playNoise(0.7, 0.5);
    this.playSynth(180, 'triangle', 0.6, 0.6, 30);
  },

  playWin() {
    const notes = [261.6, 329.6, 392.0, 523.3, 659.3, 784.0, 1046.5];
    notes.forEach((freq, i) => {
      setTimeout(() => {
        this.playSynth(freq, 'triangle', 0.3, 0.25);
      }, i * 70);
    });
  },

  playLoss() {
    this.playSynth(220, 'sawtooth', 0.8, 0.4, 60);
    setTimeout(() => {
      this.playNoise(0.5, 0.3);
      this.playSynth(80, 'sine', 0.5, 0.6, 20);
    }, 200);
  },

  playHeartbeat() {
    this.playSynth(70, 'sine', 0.12, 0.4);
    setTimeout(() => {
      this.playSynth(65, 'sine', 0.12, 0.3);
    }, 150);
  }
};

// ==========================================================================
// 2. PATHFINDING AI (A* SEARCH)
// ==========================================================================

function aStarSearch(gridData, start, target, botStyle, difficultyName) {
  const rows = gridData.length;
  const cols = gridData[0].length;
  const diff = CONFIG.difficulties[difficultyName];

  const startNode = { col: start.col, row: start.row, g: 0, h: 0, f: 0, parent: null };
  const targetNode = { col: target.col, row: target.row };

  const openList = [startNode];
  const closedList = [];

  const getHeuristic = (c1, r1, c2, r2) => Math.abs(c1 - c2) + Math.abs(r1 - r2);

  while (openList.length > 0) {
    // Sort to find lowest F score
    openList.sort((a, b) => a.f - b.f);
    const current = openList.shift();
    closedList.push(current);

    if (current.col === targetNode.col && current.row === targetNode.row) {
      // Reconstruct path
      const path = [];
      let temp = current;
      while (temp.parent) {
        path.push({ col: temp.col, row: temp.row });
        temp = temp.parent;
      }
      return path.reverse();
    }

    const neighbors = [
      { col: current.col, row: current.row - 1 }, // Up
      { col: current.col, row: current.row + 1 }, // Down
      { col: current.col - 1, row: current.row }, // Left
      { col: current.col + 1, row: current.row }  // Right
    ];

    for (let neighbor of neighbors) {
      // Bounds check
      if (neighbor.col < 0 || neighbor.col >= cols || neighbor.row < 0 || neighbor.row >= rows) continue;

      const tile = gridData[neighbor.row][neighbor.col];
      
      // Impassable check
      if (tile.state === 'collapsed') continue;

      // Evaluation Weights based on difficulty and style
      let weight = 1;

      // 1. Cracking tiles weight adjustment
      if (tile.state === 'cracking') {
        if (botStyle === 'cautious') {
          weight = 50; // Extremely hesitant
        } else if (botStyle === 'aggressive') {
          weight = 5;  // Reckless, willing to chase
        } else {
          weight = 15; // Random / Unpredictable standard
        }
        
        // Scale weight even higher on high difficulties if tile is close to collapse
        if (difficultyName === 'insane' || difficultyName === 'hard') {
          const timeLeft = tile.crackTimer;
          if (timeLeft < 1500) {
            weight += 120; // Actively avoid instant death tiles
          }
        }
      }

      // 2. Secret traps (fake safe tiles) weight
      if (tile.isFakeSafe) {
        const detectTrap = Math.random() < diff.trapDetect;
        if (detectTrap) {
          weight = 800; // Sensed a trap, avoid at all costs
        }
      }

      // Already evaluated
      if (closedList.some(n => n.col === neighbor.col && n.row === neighbor.row)) continue;

      const gScore = current.g + weight;
      const hScore = getHeuristic(neighbor.col, neighbor.row, targetNode.col, targetNode.row);
      const fScore = gScore + hScore;

      const existingOpen = openList.find(n => n.col === neighbor.col && n.row === neighbor.row);
      if (existingOpen) {
        if (gScore < existingOpen.g) {
          existingOpen.g = gScore;
          existingOpen.f = fScore;
          existingOpen.parent = current;
        }
      } else {
        openList.push({
          col: neighbor.col,
          row: neighbor.row,
          g: gScore,
          h: hScore,
          f: fScore,
          parent: current
        });
      }
    }
  }

  return null; // No path found
}

// Helper to find safest adjacent tile if trapped
function getSafestNeighbor(gridData, currentPos, difficultyName) {
  const rows = gridData.length;
  const cols = gridData[0].length;
  const neighbors = [
    { col: currentPos.col, row: currentPos.row - 1 },
    { col: currentPos.col, row: currentPos.row + 1 },
    { col: currentPos.col - 1, row: currentPos.row },
    { col: currentPos.col + 1, row: currentPos.row }
  ];

  let bestMove = null;
  let bestScore = -Infinity; // Higher is better

  for (let n of neighbors) {
    if (n.col < 0 || n.col >= cols || n.row < 0 || n.row >= rows) continue;
    const tile = gridData[n.row][n.col];
    if (tile.state === 'collapsed') continue;

    let score = 1000;
    if (tile.state === 'cracking') {
      score = tile.crackTimer; // Prefer tiles that have longer time before collapse
    }
    
    // Trap evaluation
    if (tile.isFakeSafe) {
      const detectTrap = Math.random() < CONFIG.difficulties[difficultyName].trapDetect;
      if (detectTrap) {
        score -= 2000; // Give massive penalty if sensed
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = n;
    }
  }

  return bestMove;
}

// ==========================================================================
// 3. ENGINE INITIALIZATION & DATA GENERATION
// ==========================================================================

window.addEventListener('load', () => {
  canvas = document.getElementById('game-canvas');
  ctx = canvas.getContext('2d');
  
  replayCanvas = document.getElementById('replay-canvas');
  replayCtx = replayCanvas.getContext('2d');

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  setupDeviceCapabilities();
  initUIListeners();
  
  // Custom request to play on start interaction (pre-loads context)
  document.body.addEventListener('click', () => {
    try { getAudioContext(); } catch(e){}
  }, { once: true });
});

function setupDeviceCapabilities() {
  const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  if (isTouch) {
    document.body.classList.add('touch-device');
  }
}

function resizeCanvas() {
  if (!canvas) return;
  const container = document.getElementById('canvas-container');
  const size = Math.min(container.clientWidth, container.clientHeight, 600);
  
  // Support sharp high-dpi screens
  const dpr = window.devicePixelRatio || 1;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  ctx.scale(dpr, dpr);

  // Set logical dimensions
  canvas.logicalWidth = size;
  canvas.logicalHeight = size;
}

function initUIListeners() {
  // Game Setup Toggle Selectors
  document.querySelectorAll('.toggle-buttons button').forEach(btn => {
    btn.addEventListener('click', (e) => {
      AudioEngine.playClick();
      const parent = e.target.parentElement;
      const setting = parent.dataset.setting;
      const value = e.target.dataset.value;
      
      parent.querySelectorAll('button').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      settings[setting] = value;

      if (setting === 'gameMode') {
        const difficultyGroup = document.querySelector('[data-setting="difficulty"]').parentElement;
        const botStyleGroup = document.querySelector('[data-setting="botStyle"]').parentElement;
        const soloInst = document.getElementById('instructions-solo');
        const multiInst = document.getElementById('instructions-multi');

        if (value === 'multiplayer') {
          difficultyGroup.classList.add('hidden-setting');
          botStyleGroup.classList.add('hidden-setting');
          if (soloInst) soloInst.style.display = 'none';
          if (multiInst) multiInst.style.display = 'inline';
        } else {
          difficultyGroup.classList.remove('hidden-setting');
          botStyleGroup.classList.remove('hidden-setting');
          if (soloInst) soloInst.style.display = 'inline';
          if (multiInst) multiInst.style.display = 'none';
        }
      }
    });
  });

  // Skin Selectors
  document.querySelectorAll('.skin-option').forEach(opt => {
    opt.addEventListener('click', (e) => {
      AudioEngine.playClick();
      const skinOpt = e.currentTarget;
      document.querySelectorAll('.skin-option').forEach(o => o.classList.remove('active'));
      skinOpt.classList.add('active');
      settings.skin = skinOpt.dataset.skin;
    });
  });

  // Theme Selectors
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      AudioEngine.playClick();
      document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      settings.theme = e.target.dataset.theme;
      
      // Update ambient colors class on the body
      const ambient = document.getElementById('ambient-particles');
      ambient.className = `theme-ambient theme-${settings.theme}`;
    });
  });

  // Action Buttons
  document.getElementById('play-button').addEventListener('click', startCountdownState);
  document.getElementById('btn-replay').addEventListener('click', () => {
    AudioEngine.playClick();
    startCountdownState();
  });
  
  document.getElementById('btn-settings').addEventListener('click', () => {
    AudioEngine.playClick();
    changeScreen('home-screen');
    gameState = 'HOME';
    stopReplay();
  });

  document.getElementById('mute-button').addEventListener('click', (e) => {
    soundMuted = !soundMuted;
    e.target.textContent = soundMuted ? '🔇' : '🔊';
    AudioEngine.playClick();
  });

  // Input Controllers (Keyboard)
  window.addEventListener('keydown', handleKeyDown);

  // Swipe gesture setup for Mobile Canvas
  setupSwipeControls();

  // Mouse/Touch Direct Grid Click Setup
  document.getElementById('game-canvas').addEventListener('mousedown', handleGridClick);
  document.getElementById('game-canvas').addEventListener('touchstart', (e) => {
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < e.touches.length; i++) {
      const touch = e.touches[i];
      handleGridInteraction(touch.clientX - rect.left, touch.clientY - rect.top);
    }
  }, { passive: true });

  // Mobile Controller Actions
  document.getElementById('ctrl-up').addEventListener('click', () => movePlayer(0, -1));
  document.getElementById('ctrl-down').addEventListener('click', () => movePlayer(0, 1));
  document.getElementById('ctrl-left').addEventListener('click', () => movePlayer(-1, 0));
  document.getElementById('ctrl-right').addEventListener('click', () => movePlayer(1, 0));
  document.getElementById('fake-step-button').addEventListener('click', triggerFakeStep);
  document.getElementById('p1-fake-button').addEventListener('click', triggerFakeStep);
  document.getElementById('p2-fake-button').addEventListener('click', triggerFakeStepBot);
}

function changeScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');

  if (screenId !== 'game-screen') {
    document.body.classList.remove('multiplayer-active');
  }
}

// ==========================================================================
// 4. TRANSITIONS & STATE FLOW
// ==========================================================================

function startCountdownState() {
  gameState = 'COUNTDOWN';
  changeScreen('countdown-screen');
  AudioEngine.playClick();

  let count = 3;
  const numElem = document.getElementById('countdown-number');
  const labelElem = document.getElementById('countdown-label');
  numElem.textContent = count;
  labelElem.textContent = 'READY';
  AudioEngine.playCountdownTick();

  // Screen Wipe transition simulation via DOM overlay flash
  const flash = document.getElementById('flash-overlay');
  flash.classList.add('active');
  setTimeout(() => flash.classList.remove('active'), 500);

  const timer = setInterval(() => {
    count--;
    if (count > 0) {
      numElem.textContent = count;
      AudioEngine.playCountdownTick();
    } else if (count === 0) {
      numElem.textContent = 'SURVIVE!';
      numElem.style.textShadow = `0 0 50px ${CONFIG.themes[settings.theme].accent}`;
      labelElem.textContent = 'GO!';
      AudioEngine.playCountdownGo();
    } else {
      clearInterval(timer);
      startMatch();
    }
  }, 1000);
}

function startMatch() {
  gameState = 'PLAYING';
  changeScreen('game-screen');

  if (settings.gameMode === 'multiplayer') {
    document.body.classList.add('multiplayer-active');
  } else {
    document.body.classList.remove('multiplayer-active');
  }
  
  // Core parameters
  matchTimer = 0;
  updateTimerUI();
  clearInterval(matchTimerInterval);
  matchTimerInterval = setInterval(() => {
    matchTimer++;
    updateTimerUI();
  }, 1000);

  // Build grid
  initGameGrid();
  
  // Entities positioning
  const rows = grid.length;
  const cols = grid[0].length;
  
  player = {
    col: 0,
    row: rows - 1,
    x: 0, y: 0,
    targetX: 0, targetY: 0,
    moveTimer: 0,
    facing: 'up',
    isFakeStepping: false,
    fakeStepTimer: 0,
    fakeStepDir: { x: 0, y: 0 },
    isFalling: false,
    fallScale: 1.0,
    fallRotation: 0,
    trail: []
  };

  bot = {
    col: cols - 1,
    row: 0,
    x: 0, y: 0,
    targetX: 0, targetY: 0,
    moveTimer: 0,
    facing: 'down',
    isFakeStepping: false,
    fakeStepTimer: 0,
    fakeStepDir: { x: 0, y: 0 },
    isFalling: false,
    fallScale: 1.0,
    fallRotation: 0,
    lastMoveTime: 0,
    flinchTimer: 0, // Used when bot falls for a bait flinch
    trail: []
  };

  // Set logical positions
  const pTile = grid[player.row][player.col];
  player.x = player.targetX = pTile.x + pTile.width / 2;
  player.y = player.targetY = pTile.y + pTile.height / 2;

  const bTile = grid[bot.row][bot.col];
  bot.x = bot.targetX = bTile.x + bTile.width / 2;
  bot.y = bot.targetY = bTile.y + bTile.height / 2;

  particles = [];
  replayBuffer = [];
  screenShake = 0;
  collapseTimer = 0;

  // Heartbeat controller
  heartbeatInterval = 1200;
  heartbeatTimer = 0;

  lastTime = performance.now();
  if (gameLoopId) cancelAnimationFrame(gameLoopId);
  gameLoopId = requestAnimationFrame(update);
}

function initGameGrid() {
  grid = [];
  let size = parseInt(settings.gridSize);
  let isChaos = settings.gridSize === 'chaos';
  
  let rows = isChaos ? 12 : size;
  let cols = isChaos ? 12 : size;

  const padding = 6;
  const borderPadding = 12;
  const boardSize = canvas.logicalWidth - borderPadding * 2;
  const tileW = (boardSize - (cols - 1) * padding) / cols;
  const tileH = (boardSize - (rows - 1) * padding) / rows;

  for (let r = 0; r < rows; r++) {
    const rowList = [];
    for (let c = 0; c < cols; c++) {
      let isHole = false;
      
      // Chaos mode: Drop corners and some asymmetrical tiles at start
      if (isChaos) {
        const isCorner = (r === 0 && c === 0) || 
                         (r === rows - 1 && c === cols - 1);
        // Scatter some initial holes around the larger 12x12 grid
        const isRandHole = (r === 2 && c === 3) || (r === 3 && c === 8) || 
                           (r === 8 && c === 3) || (r === 9 && c === 8) || 
                           (r === 5 && c === 5) || (r === 6 && c === 6) || 
                           (r === 5 && c === 4) || (r === 3 && c === 2);
        if (isCorner || isRandHole) {
          isHole = true;
        }
      }

      // Trap Generator (Fake Safe tiles)
      // Generates 15% probability of being a trap tile, except spawn and neighbor regions
      const isPlayerSpawn = (r === rows - 1 && c === 0);
      const isPlayerNeighbor = (r === rows - 2 && c === 0) || (r === rows - 1 && c === 1);
      const isBotSpawn = (r === 0 && c === cols - 1);
      const isBotNeighbor = (r === 0 && c === cols - 2) || (r === 1 && c === cols - 1);
      const spawnProtection = isPlayerSpawn || isPlayerNeighbor || isBotSpawn || isBotNeighbor;
      
      const isFakeSafe = !isHole && !spawnProtection && Math.random() < 0.14;

      rowList.push({
        row: r,
        col: c,
        x: borderPadding + c * (tileW + padding),
        y: borderPadding + r * (tileH + padding),
        width: tileW,
        height: tileH,
        state: isHole ? 'collapsed' : 'solid',
        crackTimer: 0,
        crackDuration: 0,
        shakeTimer: 0,
        isFakeSafe: isFakeSafe,
        shimmerOffset: Math.random() * Math.PI * 2
      });
    }
    grid.push(rowList);
  }
  updateRemainingTilesCount();
}

function updateTimerUI() {
  const m = Math.floor(matchTimer / 60).toString().padStart(2, '0');
  const s = (matchTimer % 60).toString().padStart(2, '0');
  document.getElementById('hud-timer').textContent = `${m}:${s}`;
}

function updateRemainingTilesCount() {
  let count = 0;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c].state === 'solid' || grid[r][c].state === 'cracking') {
        count++;
      }
    }
  }
  document.getElementById('hud-tiles').textContent = count;
  
  // Heartbeat sound speeds up as grid shrinks
  const totalCount = grid.length * grid[0].length;
  const ratio = count / totalCount;
  heartbeatInterval = Math.max(350, 400 + ratio * 800);
}

// ==========================================================================
// 5. MOVEMENT & COLLISION ACTIONS
// ==========================================================================

function handleKeyDown(e) {
  if (gameState !== 'PLAYING') return;

  if (settings.gameMode === 'multiplayer') {
    // Player 1 (Arrow Keys + '/' or 'Enter')
    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault();
        movePlayer(0, -1);
        break;
      case 'ArrowDown':
        e.preventDefault();
        movePlayer(0, 1);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        movePlayer(-1, 0);
        break;
      case 'ArrowRight':
        e.preventDefault();
        movePlayer(1, 0);
        break;
      case '/':
      case 'Enter':
        e.preventDefault();
        triggerFakeStep();
        break;

      // Player 2 (WASD + Spacebar or Shift)
      case 'w':
      case 'W':
        e.preventDefault();
        moveBot(0, -1);
        break;
      case 's':
      case 'S':
        e.preventDefault();
        moveBot(0, 1);
        break;
      case 'a':
      case 'A':
        e.preventDefault();
        moveBot(-1, 0);
        break;
      case 'd':
      case 'D':
        e.preventDefault();
        moveBot(1, 0);
        break;
      case ' ':
      case 'Shift':
        e.preventDefault();
        triggerFakeStepBot();
        break;
    }
  } else {
    // Solo / VS Bot Mode
    switch (e.key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        e.preventDefault();
        movePlayer(0, -1);
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        e.preventDefault();
        movePlayer(0, 1);
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        e.preventDefault();
        movePlayer(-1, 0);
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        e.preventDefault();
        movePlayer(1, 0);
        break;
      case ' ':
        e.preventDefault();
        triggerFakeStep();
        break;
    }
  }
}

// Swipe support for Mobile
function setupSwipeControls() {
  let startX = 0, startY = 0;
  const threshold = 40;

  canvas.addEventListener('touchstart', (e) => {
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  canvas.addEventListener('touchend', (e) => {
    if (gameState !== 'PLAYING') return;
    const diffX = e.changedTouches[0].clientX - startX;
    const diffY = e.changedTouches[0].clientY - startY;

    if (Math.abs(diffX) > Math.abs(diffY)) {
      if (Math.abs(diffX) > threshold) {
        if (diffX > 0) movePlayer(1, 0);
        else movePlayer(-1, 0);
      }
    } else {
      if (Math.abs(diffY) > threshold) {
        if (diffY > 0) movePlayer(0, 1);
        else movePlayer(0, -1);
      }
    }
  }, { passive: true });
}

// Desktop click to move to adjacent tile
function handleGridClick(e) {
  if (gameState !== 'PLAYING') return;
  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;
  handleGridInteraction(mouseX, mouseY);
}

function handleGridInteraction(canvasX, canvasY) {
  // Convert pixels to tile positions
  const boardSize = canvas.logicalWidth;
  const scaleX = canvasX / boardSize;
  const scaleY = canvasY / boardSize;
  
  const rows = grid.length;
  const cols = grid[0].length;
  
  const c = Math.floor(scaleX * cols);
  const r = Math.floor(scaleY * rows);

  if (c >= 0 && c < cols && r >= 0 && r < rows) {
    if (settings.gameMode === 'multiplayer') {
      // Check proximity to both Player 1 (player) and Player 2 (bot)
      const dCol1 = c - player.col;
      const dRow1 = r - player.row;
      const isAdj1 = (Math.abs(dCol1) === 1 && dRow1 === 0) || (Math.abs(dRow1) === 1 && dCol1 === 0);

      const dCol2 = c - bot.col;
      const dRow2 = r - bot.row;
      const isAdj2 = (Math.abs(dCol2) === 1 && dRow2 === 0) || (Math.abs(dRow2) === 1 && dCol2 === 0);

      if (isAdj1 && !isAdj2) {
        movePlayer(dCol1, dRow1);
      } else if (!isAdj1 && isAdj2) {
        moveBot(dCol2, dRow2);
      } else if (isAdj1 && isAdj2) {
        // If adjacent to both, choose the one closer to the click/touch pixel
        const dist1 = Math.hypot(canvasX - player.x, canvasY - player.y);
        const dist2 = Math.hypot(canvasX - bot.x, canvasY - bot.y);
        if (dist1 < dist2) {
          movePlayer(dCol1, dRow1);
        } else {
          moveBot(dCol2, dRow2);
        }
      }
    } else {
      // Solo Mode: only Player 1
      const dCol = c - player.col;
      const dRow = r - player.row;

      if ((Math.abs(dCol) === 1 && dRow === 0) || (Math.abs(dRow) === 1 && dCol === 0)) {
        movePlayer(dCol, dRow);
      }
    }
  }
}

function movePlayer(dCol, dRow) {
  if (gameState !== 'PLAYING' || player.isFalling || player.isFakeStepping) return;

  const nextCol = player.col + dCol;
  const nextRow = player.row + dRow;

  // Face the direction of move
  if (dCol > 0) player.facing = 'right';
  else if (dCol < 0) player.facing = 'left';
  else if (dRow > 0) player.facing = 'down';
  else if (dRow < 0) player.facing = 'up';

  const rows = grid.length;
  const cols = grid[0].length;

  if (nextCol >= 0 && nextCol < cols && nextRow >= 0 && nextRow < rows) {
    const targetTile = grid[nextRow][nextCol];

    player.col = nextCol;
    player.row = nextRow;
    player.targetX = targetTile.x + targetTile.width / 2;
    player.targetY = targetTile.y + targetTile.height / 2;
    player.moveTimer = 1.0; // Start slide interpolation

    // Add trail particle
    spawnTrail(player.x, player.y, CONFIG.themes[settings.theme].accent);
    
    // Play light sweep sound
    AudioEngine.playSynth(250, 'sine', 0.1, 0.1, 400);

    // Trap validation
    if (targetTile.isFakeSafe) {
      triggerTrapTile(targetTile);
    }
  }
}

function triggerFakeStep() {
  if (gameState !== 'PLAYING' || player.isFalling || player.isFakeStepping) return;

  player.isFakeStepping = true;
  player.fakeStepTimer = 1.0;

  let dx = 0, dy = 0;
  if (player.facing === 'up') dy = -1;
  else if (player.facing === 'down') dy = 1;
  else if (player.facing === 'left') dx = -1;
  else if (player.facing === 'right') dx = 1;

  player.fakeStepDir = { x: dx, y: dy };
  
  // Play quick woosh sound
  AudioEngine.playSynth(300, 'triangle', 0.15, 0.2, 100);

  // Notify Bot: It senses a "Fake Step" move
  const fakeCol = player.col + dx;
  const fakeRow = player.row + dy;
  evaluateBotReactionToBait(fakeCol, fakeRow);
}

function moveBot(dCol, dRow) {
  if (gameState !== 'PLAYING' || bot.isFalling || bot.isFakeStepping) return;

  const nextCol = bot.col + dCol;
  const nextRow = bot.row + dRow;

  // Face the direction of move
  if (dCol > 0) bot.facing = 'right';
  else if (dCol < 0) bot.facing = 'left';
  else if (dRow > 0) bot.facing = 'down';
  else if (dRow < 0) bot.facing = 'up';

  const rows = grid.length;
  const cols = grid[0].length;

  if (nextCol >= 0 && nextCol < cols && nextRow >= 0 && nextRow < rows) {
    const targetTile = grid[nextRow][nextCol];

    bot.col = nextCol;
    bot.row = nextRow;
    bot.targetX = targetTile.x + targetTile.width / 2;
    bot.targetY = targetTile.y + targetTile.height / 2;
    bot.moveTimer = 1.0; // Start slide interpolation

    // Add trail particle
    spawnTrail(bot.x, bot.y, '#f87171');
    
    // Play light sweep sound
    AudioEngine.playSynth(220, 'sine', 0.1, 0.1, 400);

    // Trap validation
    if (targetTile.isFakeSafe) {
      triggerTrapTile(targetTile);
    }
  }
}

function triggerFakeStepBot() {
  if (gameState !== 'PLAYING' || bot.isFalling || bot.isFakeStepping) return;

  bot.isFakeStepping = true;
  bot.fakeStepTimer = 1.0;

  let dx = 0, dy = 0;
  if (bot.facing === 'up') dy = -1;
  else if (bot.facing === 'down') dy = 1;
  else if (bot.facing === 'left') dx = -1;
  else if (bot.facing === 'right') dx = 1;

  bot.fakeStepDir = { x: dx, y: dy };
  
  // Play quick woosh sound
  AudioEngine.playSynth(280, 'triangle', 0.15, 0.2, 100);
}

function evaluateBotReactionToBait(baitCol, baitRow) {
  const diff = CONFIG.difficulties[settings.difficulty];
  const isBaitFlimsy = Math.random() < diff.baitFlimsy;

  if (isBaitFlimsy) {
    // Bot falls for it! Set target to player's fake bait location
    bot.fakeTarget = { col: baitCol, row: baitRow };
    bot.flinchTimer = 45; // Frames of confusion/hesitation
    
    // Visual bait tell on bot
    spawnTrail(bot.x, bot.y, '#f87171', 8);
  }
}

function triggerTrapTile(tile) {
  tile.state = 'collapsed';
  AudioEngine.playCollapse();
  triggerCollapseEffects(tile);
  updateRemainingTilesCount();
}

function triggerCollapseEffects(tile) {
  screenShake = 12;
  // Explode stone particles
  const accentColor = CONFIG.themes[settings.theme].particleColor;
  for (let i = 0; i < 20; i++) {
    particles.push({
      x: tile.x + tile.width / 2 + (Math.random() - 0.5) * tile.width,
      y: tile.y + tile.height / 2 + (Math.random() - 0.5) * tile.height,
      vx: (Math.random() - 0.5) * 6,
      vy: (Math.random() - 0.5) * 6 - 2,
      size: Math.random() * 4 + 2,
      color: Math.random() < 0.3 ? '#888888' : accentColor,
      life: 1.0,
      decay: Math.random() * 0.04 + 0.02
    });
  }
}

// ==========================================================================
// 6. DYNAMIC COLLAPSING SCHEDULER & REPLAY SYSTEM
// ==========================================================================

function updateGridCollapses(dt) {
  const speedConf = CONFIG.speeds[settings.speed];
  collapseTimer += dt;

  if (collapseTimer >= speedConf.crackInterval) {
    collapseTimer = 0;
    triggerNewCrack();
  }

  // Progress crack state
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const tile = grid[r][c];
      
      if (tile.state === 'cracking') {
        tile.crackTimer -= dt;
        if (tile.crackTimer <= 0) {
          tile.state = 'collapsed';
          AudioEngine.playCollapse();
          triggerCollapseEffects(tile);
          updateRemainingTilesCount();
          
          // Check if entities fall instantly
          checkLethalTiles();
        }
      }
    }
  }
}

function triggerNewCrack() {
  const solidTiles = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const tile = grid[r][c];
      // Don't crack tiles directly underneath the players unless essential
      const holdsPlayer = (player.col === c && player.row === r);
      const holdsBot = (bot.col === c && bot.row === r);
      if (tile.state === 'solid' && !holdsPlayer && !holdsBot) {
        solidTiles.push(tile);
      }
    }
  }

  if (solidTiles.length > 0) {
    const randomTile = solidTiles[Math.floor(Math.random() * solidTiles.length)];
    const speedConf = CONFIG.speeds[settings.speed];
    
    randomTile.state = 'cracking';
    randomTile.crackTimer = speedConf.crackDuration;
    randomTile.crackDuration = speedConf.crackDuration;
    AudioEngine.playCrumble();
  }
}

function checkLethalTiles() {
  if (gameState !== 'PLAYING') return;

  const playerTile = grid[player.row][player.col];
  const botTile = grid[bot.row][bot.col];

  if (playerTile.state === 'collapsed') {
    player.isFalling = true;
  }
  if (botTile.state === 'collapsed') {
    bot.isFalling = true;
  }

  if (player.isFalling || bot.isFalling) {
    endGameSequence();
  }
}

// Buffer recording loop
function recordFrame() {
  const snap = {
    grid: grid.map(row => row.map(tile => ({ state: tile.state, isFakeSafe: tile.isFakeSafe }))),
    player: {
      x: player.x, y: player.y,
      facing: player.facing,
      isFalling: player.isFalling,
      fallScale: player.fallScale,
      fallRotation: player.fallRotation,
      isFakeStepping: player.isFakeStepping,
      fakeStepTimer: player.fakeStepTimer,
      fakeStepDir: { ...player.fakeStepDir }
    },
    bot: {
      x: bot.x, y: bot.y,
      facing: bot.facing,
      isFalling: bot.isFalling,
      fallScale: bot.fallScale,
      fallRotation: bot.fallRotation,
      isFakeStepping: bot.isFakeStepping,
      fakeStepTimer: bot.fakeStepTimer,
      fakeStepDir: { ...bot.fakeStepDir }
    },
    screenShake: screenShake
  };

  replayBuffer.push(snap);
  if (replayBuffer.length > REPLAY_MAX_FRAMES) {
    replayBuffer.shift();
  }
}

// ==========================================================================
// 7. BOT AI AND PATH LOGIC
// ==========================================================================

function updateBotAI(currentTime) {
  if (bot.isFalling || gameState !== 'PLAYING') return;

  // Bot flinch count
  if (bot.flinchTimer > 0) {
    bot.flinchTimer--;
    return;
  }

  const diffConf = CONFIG.difficulties[settings.difficulty];
  if (currentTime - bot.lastMoveTime < diffConf.moveDelay) return;

  bot.lastMoveTime = currentTime;

  // Target assignment: Player or Player's Fake Bait
  let targetPos = { col: player.col, row: player.row };
  if (bot.fakeTarget) {
    targetPos = bot.fakeTarget;
    bot.fakeTarget = null; // Clear bait targeting after moving once towards it
  }

  // Pathfind using A*
  let path = aStarSearch(grid, bot, targetPos, settings.botStyle, settings.difficulty);

  let nextStep = null;
  if (path && path.length > 0) {
    nextStep = path[0];
  } else {
    // If no path to player, pick safest adjacent cell
    nextStep = getSafestNeighbor(grid, bot, settings.difficulty);
  }

  if (nextStep) {
    const dCol = nextStep.col - bot.col;
    const dRow = nextStep.row - bot.row;

    if (dCol > 0) bot.facing = 'right';
    else if (dCol < 0) bot.facing = 'left';
    else if (dRow > 0) bot.facing = 'down';
    else if (dRow < 0) bot.facing = 'up';

    bot.col = nextStep.col;
    bot.row = nextStep.row;
    
    const tile = grid[bot.row][bot.col];
    bot.targetX = tile.x + tile.width / 2;
    bot.targetY = tile.y + tile.height / 2;
    bot.moveTimer = 1.0;

    spawnTrail(bot.x, bot.y, '#f87171');
    AudioEngine.playSynth(220, 'sine', 0.08, 0.08, 300);

    // Trap trigger logic
    if (tile.isFakeSafe) {
      triggerTrapTile(tile);
    }
  }
}

// ==========================================================================
// 8. CORE RENDERING ENGINE
// ==========================================================================

function update(time) {
  if (gameState !== 'PLAYING') return;

  const dt = time - lastTime;
  lastTime = time;

  // Screen shake decay
  screenShake *= SHAKE_DECAY;
  if (screenShake < 0.1) screenShake = 0;

  // Heartbeat triggering sound
  heartbeatTimer += dt;
  if (heartbeatTimer >= heartbeatInterval) {
    heartbeatTimer = 0;
    AudioEngine.playHeartbeat();
  }

  // Collapsing Scheduler
  updateGridCollapses(dt);

  // Update Entities
  updateInterpolatedPositions(dt);
  updateParticles(dt);
  
  // Bot AI loop
  if (settings.gameMode !== 'multiplayer') {
    updateBotAI(time);
  }

  // Check state death conditions
  checkLethalTiles();

  // Rendering
  drawGameScene();

  // Record buffer
  recordFrame();

  gameLoopId = requestAnimationFrame(update);
}

function updateInterpolatedPositions(dt) {
  // Player Position Slide
  if (player.moveTimer > 0) {
    player.moveTimer -= dt * 0.008; // speed
    if (player.moveTimer <= 0) {
      player.moveTimer = 0;
      player.x = player.targetX;
      player.y = player.targetY;
    } else {
      player.x = player.targetX - (player.targetX - player.x) * player.moveTimer;
      player.y = player.targetY - (player.targetY - player.y) * player.moveTimer;
    }
  }

  // Player Fake Step Bounce
  if (player.isFakeStepping) {
    player.fakeStepTimer -= dt * 0.005;
    if (player.fakeStepTimer <= 0) {
      player.isFakeStepping = false;
      player.fakeStepTimer = 0;
    }
  }

  // Bot Position Slide
  if (bot.moveTimer > 0) {
    bot.moveTimer -= dt * 0.008;
    if (bot.moveTimer <= 0) {
      bot.moveTimer = 0;
      bot.x = bot.targetX;
      bot.y = bot.targetY;
    } else {
      bot.x = bot.targetX - (bot.targetX - bot.x) * bot.moveTimer;
      bot.y = bot.targetY - (bot.targetY - bot.y) * bot.moveTimer;
    }
  }

  // Bot Fake Step Bounce
  if (bot.isFakeStepping) {
    bot.fakeStepTimer -= dt * 0.005;
    if (bot.fakeStepTimer <= 0) {
      bot.isFakeStepping = false;
      bot.fakeStepTimer = 0;
    }
  }

  // Falls animations scaling
  if (player.isFalling) {
    player.fallScale -= dt * 0.002;
    player.fallRotation += dt * 0.01;
    if (player.fallScale <= 0) player.fallScale = 0;
  }

  if (bot.isFalling) {
    bot.fallScale -= dt * 0.002;
    bot.fallRotation += dt * 0.01;
    if (bot.fallScale <= 0) bot.fallScale = 0;
  }
}

// Particle management
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) {
      particles.splice(i, 1);
    }
  }
}

function spawnTrail(x, y, color, size = 5) {
  for (let i = 0; i < 4; i++) {
    particles.push({
      x: x + (Math.random() - 0.5) * 8,
      y: y + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 1,
      vy: (Math.random() - 0.5) * 1,
      size: Math.random() * size + 2,
      color: color,
      life: 0.8,
      decay: 0.04
    });
  }
}

// Draw main Canvas Elements
function drawGameScene() {
  ctx.save();
  
  // Screen shake application
  if (screenShake > 0.1) {
    const dx = (Math.random() - 0.5) * screenShake;
    const dy = (Math.random() - 0.5) * screenShake;
    ctx.translate(dx, dy);
  }

  // Background
  const theme = CONFIG.themes[settings.theme];
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, canvas.logicalWidth, canvas.logicalHeight);

  // Draw Grid Tiles
  drawGridTiles(ctx);

  // Draw Characters
  drawCharacter(ctx, player, settings.skin, theme.accent);
  drawCharacter(ctx, bot, 'bot', '#f87171');

  if (settings.gameMode === 'multiplayer') {
    drawPlayerLabel(ctx, player, "P1", theme.accent);
    drawPlayerLabel(ctx, bot, "P2", '#f87171');
  }

  // Draw Particles
  drawParticles(ctx);

  ctx.restore();
}

function drawPlayerLabel(targetCtx, entity, label, color) {
  if (entity.fallScale <= 0) return;
  targetCtx.save();
  targetCtx.font = 'bold 9px "Outfit", sans-serif';
  targetCtx.fillStyle = color;
  targetCtx.textAlign = 'center';
  targetCtx.shadowColor = color;
  targetCtx.shadowBlur = 4;
  targetCtx.fillText(label, entity.x, entity.y - 20);
  targetCtx.restore();
}

function drawGridTiles(targetCtx) {
  const theme = CONFIG.themes[settings.theme];
  const pulseVal = Math.sin(performance.now() * 0.005) * 0.5 + 0.5;

  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const tile = grid[r][c];
      
      if (tile.state === 'collapsed') {
        // Draw open dark hole
        targetCtx.fillStyle = theme.tileHole;
        fillRoundedRect(targetCtx, tile.x, tile.y, tile.width, tile.height, 8);
        
        targetCtx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        targetCtx.lineWidth = 2;
        targetCtx.stroke();
        continue;
      }

      // Safe tiles base
      targetCtx.fillStyle = theme.tileSolid;
      fillRoundedRect(targetCtx, tile.x, tile.y, tile.width, tile.height, 8);

      // Cyber or Volcanic grid borders
      if (settings.theme === 'cyber') {
        targetCtx.strokeStyle = 'rgba(0, 240, 255, 0.15)';
        targetCtx.lineWidth = 1;
        targetCtx.stroke();
      }

      // Shimmer tell details for fake-safe traps
      if (tile.isFakeSafe) {
        targetCtx.save();
        targetCtx.strokeStyle = `rgba(255, 255, 255, ${0.05 + pulseVal * 0.08})`;
        targetCtx.lineWidth = 2;
        targetCtx.shadowColor = theme.accent;
        targetCtx.shadowBlur = 4 + pulseVal * 4;
        strokeRoundedRect(targetCtx, tile.x + 2, tile.y + 2, tile.width - 4, tile.height - 4, 6);
        targetCtx.restore();
      }

      // Crack overlay animation
      if (tile.state === 'cracking') {
        const crackRatio = 1 - (tile.crackTimer / tile.crackDuration);
        
        // Shake warning rumble nearby collapse
        let offsetX = 0, offsetY = 0;
        if (tile.crackTimer < 1000) {
          offsetX = (Math.random() - 0.5) * 2;
          offsetY = (Math.random() - 0.5) * 2;
        }

        targetCtx.save();
        targetCtx.fillStyle = theme.tileCrack;
        fillRoundedRect(targetCtx, tile.x + offsetX, tile.y + offsetY, tile.width, tile.height, 8);

        // Procedural crack lines
        targetCtx.strokeStyle = `rgba(0, 0, 0, ${0.4 + crackRatio * 0.5})`;
        targetCtx.lineWidth = 1.5 + crackRatio * 2;
        
        drawProceduralCracks(targetCtx, tile, crackRatio, offsetX, offsetY);
        targetCtx.restore();
      }
    }
  }
}

function fillRoundedRect(targetCtx, x, y, w, h, r) {
  targetCtx.beginPath();
  targetCtx.moveTo(x + r, y);
  targetCtx.lineTo(x + w - r, y);
  targetCtx.quadraticCurveTo(x + w, y, x + w, y + r);
  targetCtx.lineTo(x + w, y + h - r);
  targetCtx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  targetCtx.lineTo(x + r, y + h);
  targetCtx.quadraticCurveTo(x, y + h, x, y + h - r);
  targetCtx.lineTo(x, y + r);
  targetCtx.quadraticCurveTo(x, y, x + r, y);
  targetCtx.closePath();
  targetCtx.fill();
}

function strokeRoundedRect(targetCtx, x, y, w, h, r) {
  targetCtx.beginPath();
  targetCtx.moveTo(x + r, y);
  targetCtx.lineTo(x + w - r, y);
  targetCtx.quadraticCurveTo(x + w, y, x + w, y + r);
  targetCtx.lineTo(x + w, y + h - r);
  targetCtx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  targetCtx.lineTo(x + r, y + h);
  targetCtx.quadraticCurveTo(x, y + h, x, y + h - r);
  targetCtx.lineTo(x, y + r);
  targetCtx.quadraticCurveTo(x, y, x + r, y);
  targetCtx.closePath();
  targetCtx.stroke();
}

function drawProceduralCracks(targetCtx, tile, ratio, ox, oy) {
  const seed = tile.col * 7 + tile.row * 13;
  const numLines = Math.floor(4 + ratio * 8);
  const cx = tile.x + tile.width / 2 + ox;
  const cy = tile.y + tile.height / 2 + oy;

  targetCtx.beginPath();
  for (let i = 0; i < numLines; i++) {
    const angle = (seed + i * (360 / numLines)) * (Math.PI / 180);
    const length = (tile.width / 2) * (0.3 + (Math.sin(seed + i) * 0.2 + 0.5) * ratio);
    
    const targetX = cx + Math.cos(angle) * length;
    const targetY = cy + Math.sin(angle) * length;

    // Draw jaggy lines
    targetCtx.moveTo(cx, cy);
    const midX = cx + (targetX - cx) * 0.5 + (Math.cos(angle + Math.PI/2) * 5 * (Math.sin(seed + i)));
    const midY = cy + (targetY - cy) * 0.5 + (Math.sin(angle + Math.PI/2) * 5 * (Math.sin(seed + i)));
    
    targetCtx.lineTo(midX, midY);
    targetCtx.lineTo(targetX, targetY);
  }
  targetCtx.stroke();
}

function drawCharacter(targetCtx, entity, skinType, accentColor) {
  if (entity.fallScale <= 0) return;

  targetCtx.save();

  // Apply interpolation offset for Fake Step Bounce animation
  let drawX = entity.x;
  let drawY = entity.y;

  if (entity.isFakeStepping) {
    const bounceAmp = 20; // Max visual offset
    // Sine bounce curve
    const phase = Math.sin((1.0 - entity.fakeStepTimer) * Math.PI);
    drawX += entity.fakeStepDir.x * phase * bounceAmp;
    drawY += entity.fakeStepDir.y * phase * bounceAmp;
  }

  targetCtx.translate(drawX, drawY);

  // Apply falling rotation/scale
  if (entity.isFalling) {
    targetCtx.scale(entity.fallScale, entity.fallScale);
    targetCtx.rotate(entity.fallRotation);
  }

  const radius = 14;

  if (skinType === 'shadow') {
    // Shadow Runner details
    targetCtx.shadowColor = '#9c4cff';
    targetCtx.shadowBlur = 10;
    
    targetCtx.fillStyle = '#1e0c33';
    targetCtx.beginPath();
    targetCtx.arc(0, 0, radius, 0, Math.PI * 2);
    targetCtx.fill();

    // Purple cyber visor/eyes
    targetCtx.fillStyle = '#d63bff';
    targetCtx.beginPath();
    if (entity.facing === 'right') {
      targetCtx.arc(5, -2, 3, 0, Math.PI * 2);
    } else if (entity.facing === 'left') {
      targetCtx.arc(-5, -2, 3, 0, Math.PI * 2);
    } else {
      // Facing front/up/down
      targetCtx.arc(-4, -2, 2.5, 0, Math.PI * 2);
      targetCtx.arc(4, -2, 2.5, 0, Math.PI * 2);
    }
    targetCtx.fill();

  } else if (skinType === 'neon') {
    // Neon Knight details
    targetCtx.shadowColor = '#00f0ff';
    targetCtx.shadowBlur = 12;

    targetCtx.fillStyle = '#06262e';
    targetCtx.lineWidth = 2;
    targetCtx.strokeStyle = '#00f0ff';
    
    targetCtx.beginPath();
    targetCtx.arc(0, 0, radius, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.stroke();

    // Cyan visor glow line
    targetCtx.strokeStyle = '#00f0ff';
    targetCtx.lineWidth = 3;
    targetCtx.beginPath();
    if (entity.facing === 'right') {
      targetCtx.arc(0, 0, radius - 4, -Math.PI / 4, Math.PI / 4);
    } else if (entity.facing === 'left') {
      targetCtx.arc(0, 0, radius - 4, Math.PI * 3/4, Math.PI * 5/4);
    } else {
      targetCtx.arc(0, 0, radius - 4, -Math.PI / 6, Math.PI * 7/6);
    }
    targetCtx.stroke();

  } else if (skinType === 'golem') {
    // Golem details
    targetCtx.fillStyle = '#3c3530';
    targetCtx.strokeStyle = '#d97706';
    targetCtx.lineWidth = 1.5;

    // Draw square golem
    targetCtx.beginPath();
    targetCtx.rect(-radius, -radius, radius * 2, radius * 2);
    targetCtx.fill();
    targetCtx.stroke();

    // Glowing core magma crack
    targetCtx.fillStyle = '#ff8c00';
    targetCtx.beginPath();
    targetCtx.rect(-4, -2, 8, 4);
    targetCtx.fill();

  } else if (skinType === 'ghost') {
    // Ghost floaty bounce
    const bounceOffset = Math.sin(performance.now() * 0.01) * 3;
    targetCtx.translate(0, bounceOffset);

    targetCtx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    targetCtx.shadowColor = '#fff';
    targetCtx.shadowBlur = 8;

    // Floating cap shape
    targetCtx.beginPath();
    targetCtx.arc(0, -2, radius, Math.PI, 0, false);
    targetCtx.lineTo(radius, radius);
    
    // Wavy bottom
    targetCtx.quadraticCurveTo(radius/2, radius - 4, 0, radius);
    targetCtx.quadraticCurveTo(-radius/2, radius - 4, -radius, radius);
    targetCtx.closePath();
    targetCtx.fill();

    // Tiny hollow eyes
    targetCtx.fillStyle = '#000';
    targetCtx.beginPath();
    targetCtx.arc(-4, -2, 2, 0, Math.PI * 2);
    targetCtx.arc(4, -2, 2, 0, Math.PI * 2);
    targetCtx.fill();

  } else if (skinType === 'bot') {
    // Bot design (Glowing red orb)
    targetCtx.shadowColor = '#f87171';
    targetCtx.shadowBlur = 10;
    
    targetCtx.fillStyle = '#220808';
    targetCtx.strokeStyle = '#ef4444';
    targetCtx.lineWidth = 2;

    targetCtx.beginPath();
    targetCtx.arc(0, 0, radius, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.stroke();

    // Central pulsing red sensor
    const pulseRadius = 3 + Math.sin(performance.now() * 0.01) * 1.5;
    targetCtx.fillStyle = '#ef4444';
    targetCtx.beginPath();
    targetCtx.arc(0, 0, pulseRadius, 0, Math.PI * 2);
    targetCtx.fill();
  }

  targetCtx.restore();
}

function drawParticles(targetCtx) {
  for (let p of particles) {
    targetCtx.fillStyle = p.color;
    targetCtx.globalAlpha = p.life;
    targetCtx.beginPath();
    targetCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    targetCtx.fill();
  }
  targetCtx.globalAlpha = 1.0; // Reset
}

// ==========================================================================
// 9. GAME OVER & HIGHLIGHT REPLAY RENDERER
// ==========================================================================

function endGameSequence() {
  gameState = 'GAMEOVER';
  clearInterval(matchTimerInterval);

  // Evaluate victory condition
  let title = 'DRAW';
  let titleClass = 'draw-text';
  let shareText = "Double fall! Neither survived the collapsing arena.";

  if (settings.gameMode === 'multiplayer') {
    if (player.isFalling && !bot.isFalling) {
      title = 'PLAYER 2 WINS';
      titleClass = 'victory-text';
      shareText = `Player 2 outlasted Player 1 in a tense 1v1 survival duel! (${matchTimer}s)`;
      AudioEngine.playWin();
      triggerDefeatOverlay();
    } else if (!player.isFalling && bot.isFalling) {
      title = 'PLAYER 1 WINS';
      titleClass = 'victory-text';
      shareText = `Player 1 outlasted Player 2 in a tense 1v1 survival duel! (${matchTimer}s)`;
      AudioEngine.playWin();
    } else {
      title = "IT'S A DRAW";
      titleClass = 'draw-text';
      shareText = "A double elimination! Both players collapsed into the abyss at the same time.";
      AudioEngine.playLoss();
    }
  } else {
    // VS Bot Mode
    if (player.isFalling && !bot.isFalling) {
      title = 'DEFEAT';
      titleClass = 'defeat-text';
      shareText = `So close! You survived for ${matchTimer}s before falling. Try again!`;
      AudioEngine.playLoss();
      triggerDefeatOverlay();
    } else if (!player.isFalling && bot.isFalling) {
      title = 'VICTORY';
      titleClass = 'victory-text';
      
      // Fun dynamic callouts
      if (settings.difficulty === 'insane') {
        shareText = `Incredible! You outsmarted the Insane AI bot in ${matchTimer}s!`;
      } else {
        shareText = `Victory! You successfully lured the bot into collapsing tiles!`;
      }
      
      AudioEngine.playWin();
    } else {
      // Both fell
      AudioEngine.playLoss();
    }
  }

  // Update UI Elements
  const titleElem = document.getElementById('gameover-title');
  titleElem.textContent = title;
  titleElem.className = titleClass;
  document.getElementById('share-callout').textContent = shareText;

  changeScreen('gameover-screen');
  startReplayPlayback();
}

function triggerDefeatOverlay() {
  const crackOverlay = document.getElementById('screen-crack-overlay');
  crackOverlay.classList.add('active');
  setTimeout(() => crackOverlay.classList.remove('active'), 2500);
}

function startReplayPlayback() {
  stopReplay();
  isReplaying = true;
  replayFrameIndex = 0;

  // Make sure replay canvas fits container
  const container = replayCanvas.parentElement;
  replayCanvas.width = container.clientWidth;
  replayCanvas.height = container.clientHeight;

  replayIntervalId = setInterval(() => {
    if (!isReplaying || replayBuffer.length === 0) return;

    const frame = replayBuffer[replayFrameIndex];
    drawReplayFrame(frame);

    replayFrameIndex = (replayFrameIndex + 1) % replayBuffer.length;
  }, 1000 / REPLAY_FPS);
}

function stopReplay() {
  isReplaying = false;
  clearInterval(replayIntervalId);
}

function drawReplayFrame(frame) {
  if (!frame) return;

  const w = replayCanvas.width;
  const h = replayCanvas.height;

  replayCtx.save();

  // Draw background
  const theme = CONFIG.themes[settings.theme];
  replayCtx.fillStyle = theme.bg;
  replayCtx.fillRect(0, 0, w, h);

  // Scaling ratios from logical game canvas to mini replay canvas
  const scale = Math.min(w, h) / canvas.logicalWidth;
  replayCtx.scale(scale, scale);

  // Center the grid inside the replay viewport
  const offsetTranslateX = (w / scale - canvas.logicalWidth) / 2;
  const offsetTranslateY = (h / scale - canvas.logicalWidth) / 2;
  replayCtx.translate(offsetTranslateX, offsetTranslateY);

  // Render Grid
  const cols = frame.grid[0].length;
  const rows = frame.grid.length;
  const padding = 6;
  const borderPadding = 12;
  const boardSize = canvas.logicalWidth - borderPadding * 2;
  const tileW = (boardSize - (cols - 1) * padding) / cols;
  const tileH = (boardSize - (rows - 1) * padding) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = frame.grid[r][c];
      const tx = borderPadding + c * (tileW + padding);
      const ty = borderPadding + r * (tileH + padding);

      if (cell.state === 'collapsed') {
        replayCtx.fillStyle = theme.tileHole;
        fillRoundedRect(replayCtx, tx, ty, tileW, tileH, 8);
      } else {
        replayCtx.fillStyle = cell.state === 'cracking' ? theme.tileCrack : theme.tileSolid;
        fillRoundedRect(replayCtx, tx, ty, tileW, tileH, 8);
        
        if (cell.isFakeSafe) {
          replayCtx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
          replayCtx.lineWidth = 1;
          strokeRoundedRect(replayCtx, tx + 2, ty + 2, tileW - 4, tileH - 4, 6);
        }
      }
    }
  }

  // Draw Player Avatar in Replay
  if (frame.player.fallScale > 0) {
    replayCtx.save();
    let px = frame.player.x;
    let py = frame.player.y;

    if (frame.player.isFakeStepping) {
      const phase = Math.sin((1.0 - frame.player.fakeStepTimer) * Math.PI);
      px += frame.player.fakeStepDir.x * phase * 20;
      py += frame.player.fakeStepDir.y * phase * 20;
    }

    replayCtx.translate(px, py);
    if (frame.player.isFalling) {
      replayCtx.scale(frame.player.fallScale, frame.player.fallScale);
      replayCtx.rotate(frame.player.fallRotation);
    }

    // Mini preview dots
    replayCtx.fillStyle = theme.accent;
    replayCtx.beginPath();
    replayCtx.arc(0, 0, 10, 0, Math.PI * 2);
    replayCtx.fill();
    replayCtx.restore();
  }

  // Draw Bot Avatar in Replay
  if (frame.bot.fallScale > 0) {
    replayCtx.save();
    let bx = frame.bot.x;
    let by = frame.bot.y;

    if (frame.bot.isFakeStepping) {
      const phase = Math.sin((1.0 - frame.bot.fakeStepTimer) * Math.PI);
      bx += frame.bot.fakeStepDir.x * phase * 20;
      by += frame.bot.fakeStepDir.y * phase * 20;
    }

    replayCtx.translate(bx, by);
    if (frame.bot.isFalling) {
      replayCtx.scale(frame.bot.fallScale, frame.bot.fallScale);
      replayCtx.rotate(frame.bot.fallRotation);
    }
    replayCtx.fillStyle = '#f87171';
    replayCtx.beginPath();
    replayCtx.arc(0, 0, 10, 0, Math.PI * 2);
    replayCtx.fill();
    replayCtx.restore();
  }

  replayCtx.restore();
}
