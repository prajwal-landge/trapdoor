# 🚪 TRAPDOOR — SURVIVE. DECEIVE. WATCH THEM FALL.

**Trapdoor** is a tense, premium, last-one-standing browser survival duel. Players step onto a collapsing grid of tiles that crack and dissolve into the abyss over time. Your goal is simple: **outlast your opponent by navigating safe paths, dodging traps, and baiting them into falling.**

Whether playing solo against a highly adaptive AI bot or dueling a friend on the same screen, **Trapdoor** tests your spatial memory, grid positioning, and bluffs in real time.

---

## 🎮 Core Concept & Rules

1. **The Grid is Crumbling**: Every few seconds, random tiles begin to crack. After a brief warning period, they collapse permanently into holes. Stepping into a hole is lethal.
2. **Real-time Movement**: You move one tile at a time in cardinal directions (Up, Down, Left, Right). 
3. **Hidden Traps**: Some tiles look perfectly solid but are actually **secret trapdoors** (`isFakeSafe`). Stepping on a trapdoor instantly collapses it, dropping whoever is on it into the void. Spawn points and their immediate adjacent cells are always protected from trapdoors.
4. **The Bluff (Fake Step)**: A premium gameplay mechanic where you dash forward to fake a movement, then bounce back to your original tile. 
   * **In Solo Mode**: Faking a step baits the AI bot into thinking you occupied that tile. Depending on difficulty, the bot might flinch, panic, or rush onto a crumbling tile.
   * **In Multiplayer Mode**: Used to fake out your friend, baiting them to react, block, or step onto hidden traps.
5. **Survive to Win**: The last player standing on a solid tile wins the match. If both players fall simultaneously, the game ends in a Draw.

---

## 🛠 Setup & Customization

Before launching a match, you can fully configure your game:
* **Game Mode**: Choose between **VS Bot** (Solo) or **Local 1v1** (pass-and-play).
* **Grid Sizes**: 
  * `Small (5x5)` — Fast, claustrophobic matches.
  * `Medium (7x7)` — Balanced gameplay.
  * `Large (9x9)` — Strategic pacing.
  * `Chaos (12x12)` — An extra-large grid featuring 8 pre-collapsed random starting holes and accelerated collapse rates.
* **Match Speed**: 
  * `Normal` (standard pacing)
  * `Fast` (+30% speed)
  * `Turbo` (+60% speed, rapid tile collapses)
* **Bot Difficulty** (VS Bot only):
  * `Easy` — 0% trap detection, slow movement.
  * `Medium` — 40% trap detection, moderate movement.
  * `Hard` — 75% trap detection, fast movement.
  * `Insane` — 100% trap detection, predictive pathfinding.
* **Bot Behavior** (VS Bot only):
  * `Cautious` — Prioritizes the safest adjacent tiles, avoiding cracks.
  * `Aggressive` — Focuses on closing the distance to corner and block you.
  * `Random` — Moves unpredictably.
* **Player Skins**:
  * `Shadow Runner` — Sleek purple particle trail.
  * `Neon Knight` — Futuristic cyan visors and cyan trail.
  * `Golem` — Heavy stone architecture and amber core glow.
  * `Ghost` — Semi-transparent floaty bounce movement.
* **Arena Themes**:
  * `Ancient Ruins` — Forest moss, dark stones, emerald accents.
  * `Cyber Vault` — Sleek obsidian grids, neon cyan glows.
  * `Volcanic Cavern` — Charred black stones, magma cracks.
  * `Ice Temple` — Frozen glacier tiles, soft arctic winds.

---

## ⌨ Controls Guide

### 1. Solo Mode (VS Bot)
* **Movement**: Use **Arrow Keys** or **W / A / S / D**.
* **Fake Step (Bluff)**: Press **Spacebar**.
* **Mobile / Touch**: Use the on-screen D-pad buttons and the central **FAKE STEP** button.

### 2. Local 1v1 Multiplayer (Desktop)
* **Player 1 (Cyan)**:
  * **Move**: **Arrow Keys**
  * **Fake Step**: **`/`** or **`Enter`**
* **Player 2 (Red)**:
  * **Move**: **W / A / S / D**
  * **Fake Step**: **`Spacebar`** or **`Shift`**

### 3. Local 1v1 Multiplayer (Mobile / Tablet)
* **Place the device flat** on a table between you and your friend.
* **Movement**: Tap directly on adjacent grid tiles (relative to your avatar).
* **Relative Proximity**: If a tile is adjacent to both players, the game calculates the touch pixel distance and moves the player who tapped closer to their character.
* **Multi-Touch Support**: The game processes simultaneous screen touches, allowing both players to move at the exact same time.
* **On-screen Fake Buttons**: 
  * **P1 FAKE** button sits at the bottom-right corner.
  * **P2 FAKE** button sits at the top-left corner and is **rotated 180 degrees** so it faces Player 2.

---

## 💎 Premium Design & Audio Cues

* **Glassmorphism Panels**: Modern translucent dashboard styling with glowing borders.
* **Highlight Replay**: When the game ends, the gameover screen plays a mini highlight replay on a canvas element, showing the last 15 seconds of movement, collapses, and bluffs.
* **Screen Shake**: Collapses and trap triggers prompt a satisfying layout shake.
* **Heartbeat Audio Cues**: Heartbeat sound effects play during matches, speeding up dynamically as the remaining tiles count drops.
