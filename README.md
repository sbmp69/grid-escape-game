# Circuit Escape: Grid Puzzle

A mobile-first hybrid-casual directional grid escape and color-matching puzzle game built with **TypeScript, Vite, HTML5 Canvas, Web Audio API, and Capacitor (Android)** by **ConNeural Tech LLP**.

- **Package ID:** `com.sbmp.circuitescape`
- **Privacy Policy:** https://sbmp69.github.io/grid-escape-game/docs/privacy-policy.html

---

## Core Gameplay & Features

- **1,000+ Solvable Levels:** Deterministic reverse-generated puzzles scaling from `5×5` up to `10×10` circuit grids.
- **Tactile Directional Launch:** Tap glowing **Energy Nodes** to launch them toward matching-color **Exit Ports**—clear the grid without colliding into blocking nodes.
- **Escalating Mechanics:**
  - **Boss Levels** every 5 stages with tighter layouts and higher rewards.
  - **Ice / Locked Nodes (Level 6+):** Crack open by clearing adjacent blocks.
  - **Rotator Tiles (Level 12+):** Shift arrow directions 90° clockwise after nearby clears.
- **Overclock Combo Mode:** Chain 3+ rapid clears for a `2×` Coin multiplier, glowing board border, and ascending pentatonic Web Audio synth chimes.
- **Retention & Progression Loops:**
  - **3 Shields + Move Limits** with a **Near-Miss (`+5 Extra Moves`)** rescue offer at ≥85% cleared.
  - **Continue From Same Phase** (spend Gems to continue + simplify, watch rewarded ads, or retry from move 1).
  - **1–3 Star Ratings**, **7-Day Daily Streak Rewards**, **Circuit Vault Milestone Chests** every 10 levels, and **5-Life Energy System**.
- **Boosters & Neon Skins:** EMP Pulse, Phase Rotate, and Emergency Shield boosters, plus unlockable board skins (`Cyber Slate`, `Volt Matrix`, `Plasma Core`).
- **Zero External Game Assets:** All nodes, trails, particles, and synth audio are rendered procedurally.

---

## Tech Stack

- **Web Engine:** Vite + TypeScript + HTML5 Canvas (`390×844` 9:16 portrait layout)
- **Audio & Haptics:** Procedural Web Audio API + `@capacitor/haptics`
- **Mobile Packaging:** Capacitor 9 (`android/`) with automated GitHub Actions `.apk` & signed `.aab` builds

---

## Local Development

```bash
# Install dependencies
npm install

# Run local dev server (add ?debug=1 for the monetization/level simulator)
npm run dev

# Type-check & build production web bundle
npm run build

# Sync web build to Capacitor Android
npx cap sync android
```

---

## Project Structure

```text
├── src/
│   ├── config/gameConfig.ts       # Physics, economy, boosters, skins, IAP SKUs
│   ├── game/
│   │   ├── levelGenerator.ts      # Deterministic reverse-generation for 1,000 levels
│   │   └── CircuitGame.ts         # Canvas renderer, physics, Overclock, hints, popups
│   ├── services/
│   │   ├── audio.ts               # Web Audio API pentatonic & SFX synthesizer
│   │   ├── haptics.ts             # Capacitor native haptic feedback
│   │   └── monetization.ts        # Persistence, boosters, skins, streak, ads/IAP hooks
│   ├── main.ts                    # HUD, splash screen, modals, shop, ?debug=1 overlay
│   └── style.css                  # Neon glassmorphism mobile UI + safe-area insets
├── android/                       # Capacitor Android native project
├── assets/                        # App icons (including 512×512 Play Store icon)
├── docs/privacy-policy.html       # GitHub Pages privacy policy
└── .github/workflows/build-apk.yml # CI workflow for debug APK & signed release AAB
```
