import { GAME_CONFIG } from './config/gameConfig';
import { CircuitGame } from './game/CircuitGame';
import { ads } from './services/ads';
import { sound } from './services/audio';
import { BoosterType, IapSkuId, monetization } from './services/monetization';
import { notifications } from './services/notifications';

const app = document.getElementById('app')!;

app.innerHTML = `
  <div class="phone-shell">
    <div class="top-bar">
      <div class="circle-actions">
        <button class="icon-circle-btn" id="nav-restart" title="Restart">↻</button>
        <button class="icon-circle-btn" id="nav-mute" title="Sound">🔊</button>
        <button class="icon-circle-btn" id="nav-zoom" title="Zoom">🔍</button>
      </div>

      <div class="hearts-center" id="hud-shields">❤️❤️❤️</div>

      <div class="currencies">
        <div class="pill" id="hud-streak" style="display:none; color:var(--amber)">🔥 0</div>
        <div class="pill">🪙 <span id="hud-coins">0</span></div>
        <div class="pill">💎 <span id="hud-gems">0</span></div>
      </div>
    </div>

    <div class="progress-track">
      <div class="progress-fill" id="progress-fill"></div>
    </div>

    <div class="status-row">
      <span id="hud-level" style="color:var(--text);">Level 1</span>
      <div class="overclock-badge" id="hud-overclock">⚡ 2x COMBO</div>
      <div class="moves-pill" id="hud-moves">14 moves</div>
    </div>

    <div class="canvas-wrap">
      <div id="tutorial-tip" style="display:none; position:absolute; top:8px; left:50%; transform:translateX(-50%); background:#eef2ff; border:1px solid #c7d2fe; color:#1e293b; padding:5px 12px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap; z-index:5;">
        💡 Tap an arrow whose path is clear!
      </div>
      <canvas id="game-canvas"></canvas>
    </div>

    <div class="booster-bar">
      <button class="booster-btn" id="btn-emp">
        <span>💥 Remove</span>
        <span class="booster-count" id="count-emp">2</span>
      </button>
      <button class="booster-btn" id="btn-rotate">
        <span>🔄 Rotate</span>
        <span class="booster-count" id="count-rotate">2</span>
      </button>
      <button class="booster-btn" id="btn-shield">
        <span>❤️ +Heart</span>
        <span class="booster-count" id="count-shield">1</span>
      </button>
    </div>

    <div class="bottom-nav">
      <button class="nav-btn primary" id="nav-home">🏠 Home</button>
      <button class="nav-btn" id="nav-shop">🛒 Shop & Themes</button>
      <button class="nav-btn" id="nav-lives">❤️ <span id="hud-lives">5</span></button>
    </div>

    <div id="modal-root"></div>
    <div id="debug-root"></div>
    <div class="splash-screen" id="splash-screen">
      <img class="splash-logo" src="./app-icon.jpg" alt="Arrow Puzzle" />
      <div class="splash-title">Arrow Puzzle</div>
      <div class="splash-sub" id="splash-level-text">Level 1</div>
    </div>
  </div>
`;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const modalRoot = document.getElementById('modal-root')!;
const debugRoot = document.getElementById('debug-root')!;

let freeBoosterUsedThisLevel = false;
let samePhaseUsedThisLevel = false;

const game = new CircuitGame(canvas, {
  onHudUpdate(info) {
    document.getElementById('hud-level')!.textContent = `Level ${info.level}${info.isBoss ? ' • Boss' : ''}`;
    document.getElementById('hud-shields')!.textContent =
      '❤️'.repeat(info.shields) + '🤍'.repeat(Math.max(0, GAME_CONFIG.maxShields - info.shields));
    const pct = info.total > 0 ? Math.round(((info.total - info.remaining) / info.total) * 100) : 0;
    const fill = document.getElementById('progress-fill');
    if (fill) fill.style.width = `${pct}%`;

    const movesEl = document.getElementById('hud-moves')!;
    movesEl.textContent = `${info.movesLeft} moves`;
    movesEl.classList.toggle('low', info.movesLeft <= 3);
    document.getElementById('hud-overclock')!.classList.toggle('active', info.overclock);

    (['emp', 'rotate', 'shield'] as BoosterType[]).forEach((b) => {
      document.getElementById(`btn-${b}`)!.classList.toggle('active', info.activeBooster === b);
    });
  },

  onLevelComplete(coinsEarned, gemsEarned, overclockBonus, stars) {
    monetization.addCurrency(coinsEarned, gemsEarned);
    const completedLevel = monetization.getState().currentLevel;
    monetization.recordWin(completedLevel, stars);
    const nextLevel = completedLevel < GAME_CONFIG.totalLevels ? completedLevel + 1 : 1;
    const showInterstitial = monetization.recordLevelCompletedForInterstitial();

    showVictoryModal(completedLevel, nextLevel, coinsEarned, gemsEarned, overclockBonus, stars, showInterstitial);
  },

  onOutOfShields() {
    showOutOfShieldsModal();
  },

  onNearMiss(clearedPct) {
    showNearMissModal(clearedPct);
  },

  onOutOfMoves() {
    monetization.recordFail();
    showOutOfShieldsModal();
  },
});

function syncCurrencyHud() {
  const s = monetization.getState();
  document.getElementById('hud-coins')!.textContent = String(s.coins);
  document.getElementById('hud-gems')!.textContent = String(s.gems);
  document.getElementById('hud-lives')!.textContent = String(s.lives);
  const splashLvl = document.getElementById('splash-level-text');
  if (splashLvl) splashLvl.textContent = `Level ${s.currentLevel}`;
  const streakEl = document.getElementById('hud-streak')!;
  streakEl.style.display = s.winStreak > 0 ? 'flex' : 'none';
  streakEl.textContent = `🔥 ${s.winStreak}`;
  document.getElementById('count-emp')!.textContent = s.boosters.emp > 0 ? String(s.boosters.emp) : 'Free Ad';
  document.getElementById('count-rotate')!.textContent = s.boosters.rotate > 0 ? String(s.boosters.rotate) : 'Free Ad';
  document.getElementById('count-shield')!.textContent = s.boosters.shield > 0 ? String(s.boosters.shield) : 'Free Ad';
}

setInterval(() => monetization.tickLives(), 1000);

monetization.subscribe(syncCurrencyHud);
syncCurrencyHud();

function startCurrentLevel() {
  freeBoosterUsedThisLevel = false;
  samePhaseUsedThisLevel = false;
  modalRoot.innerHTML = '';
  const lvl = monetization.getState().currentLevel;
  const tip = document.getElementById('tutorial-tip');
  if (tip) tip.style.display = lvl === 1 ? 'block' : 'none';
  game.startLevel(lvl);
}

// Booster buttons
(['emp', 'rotate', 'shield'] as BoosterType[]).forEach((type) => {
  document.getElementById(`btn-${type}`)!.addEventListener('click', () => {
    const count = monetization.getState().boosters[type];
    if (count > 0) {
      game.setActiveBooster(type);
    } else if (!freeBoosterUsedThisLevel) {
      monetization.simulateRewardedAd(() => {
        freeBoosterUsedThisLevel = true;
        monetization.grantFreeBooster(type);
        game.setActiveBooster(type);
      });
    } else {
      openShopModal();
    }
  });
});

document.getElementById('nav-restart')!.addEventListener('click', () => startCurrentLevel());
document.getElementById('nav-home')!.addEventListener('click', () => startCurrentLevel());
document.getElementById('nav-shop')!.addEventListener('click', () => openShopModal());
document.getElementById('nav-lives')!.addEventListener('click', () => openShopModal());
document.getElementById('nav-mute')!.addEventListener('click', (e) => {
  sound.muted = !sound.muted;
  (e.currentTarget as HTMLButtonElement).textContent = sound.muted ? '🔇' : '🔊';
});
document.getElementById('nav-zoom')!.addEventListener('click', (e) => {
  const z = game.toggleZoom();
  (e.currentTarget as HTMLButtonElement).style.background = z > 1 ? '#3b5bdb' : '#eef2ff';
  (e.currentTarget as HTMLButtonElement).style.color = z > 1 ? '#ffffff' : '#1e293b';
});

window.addEventListener('resize', () => game.resize());

function showVictoryModal(
  completedLevel: number,
  nextLevel: number,
  coinsEarned: number,
  gemsEarned: number,
  overclockBonus: boolean,
  stars: number,
  showInterstitial: boolean
) {
  let claimed2x = false;
  const starStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <div style="font-size:26px; letter-spacing:4px;">${starStr}</div>
        <h2>Level ${completedLevel} Cleared!</h2>
        <p>${overclockBonus ? '⚡ Overclock 2x Coin Bonus Applied!' : 'Circuit grid stabilized.'}</p>
        <div class="pill" style="justify-content:center; padding:10px;">
          +${coinsEarned} 🪙 &nbsp;&nbsp; +${gemsEarned} 💎
        </div>
        <button class="btn amber" id="btn-claim-2x">📺 Watch Ad for 2x Coins (+${coinsEarned})</button>
        <button class="btn" id="btn-next-level">Next Level →</button>
      </div>
    </div>
  `;

  document.getElementById('btn-claim-2x')!.addEventListener('click', (e) => {
    if (claimed2x) return;
    monetization.simulateRewardedAd(() => {
      claimed2x = true;
      monetization.addCurrency(coinsEarned, 0);
      (e.currentTarget as HTMLButtonElement).textContent = '✓ 2x Coins Claimed!';
      (e.currentTarget as HTMLButtonElement).disabled = true;
    });
  });

  document.getElementById('btn-next-level')!.addEventListener('click', async () => {
    monetization.setLevelProgress(nextLevel);
    if (showInterstitial) {
      modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card">
            <div style="font-size:28px;">📺</div>
            <h2>We'll be right back</h2>
            <p>Short ad break starting in a moment...</p>
          </div>
        </div>
      `;
      await new Promise((r) => setTimeout(r, 900));
      await ads.showInterstitial();
      modalRoot.innerHTML = '';
    }
    if (monetization.shouldShowStarterPack(completedLevel)) {
      monetization.markStarterPackShown();
      showStarterPackModal();
    } else {
      startCurrentLevel();
    }
  });
}

function showDailyRewardModal() {
  const { day, coins, gems } = monetization.claimDailyReward();
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <div style="font-size:32px;">🎁</div>
        <h2>Daily Streak: Day ${day}/7</h2>
        <p>Come back every day for bigger rewards!</p>
        <div class="pill" style="justify-content:center; padding:10px;">
          +${coins} 🪙 &nbsp;&nbsp; +${gems} 💎 ${day === 7 ? '&nbsp; +1 EMP & Rotate' : ''}
        </div>
        <button class="btn" id="btn-daily-ok">Claim & Play →</button>
      </div>
    </div>
  `;
  document.getElementById('btn-daily-ok')!.addEventListener('click', () => {
    modalRoot.innerHTML = '';
  });
}

function showNearMissModal(clearedPct: number) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h2>SO CLOSE! (${clearedPct}%)</h2>
        <p>You're almost there! Grab +5 Extra Moves to finish this board.</p>
        <button class="btn amber pulse-btn" id="btn-extra-moves-ad">📺 +5 Extra Moves (Free Ad)</button>
        <button class="btn secondary" id="btn-near-miss-retry">↻ Retry Level</button>
      </div>
    </div>
  `;
  document.getElementById('btn-extra-moves-ad')!.addEventListener('click', () => {
    monetization.simulateRewardedAd(() => {
      modalRoot.innerHTML = '';
      game.addExtraMoves(5);
    });
  });
  document.getElementById('btn-near-miss-retry')!.addEventListener('click', () => {
    monetization.recordFail();
    startCurrentLevel();
  });
}

function showOutOfShieldsModal() {
  let adsWatched = 0;
  const adsRequired = GAME_CONFIG.continueAdsRequired;
  const gemCost = GAME_CONFIG.continueGemCost;

  const renderModal = () => {
    const hasGems = monetization.getState().gems >= gemCost;
    const canSamePhase = !samePhaseUsedThisLevel;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card">
          <h2>Out of Hearts!</h2>
          <p>${canSamePhase ? 'You have 1 chance to continue from this exact board, or skip/retry.' : 'Same-phase continue already used on this level.'}</p>
          ${canSamePhase ? `
            <button class="btn" id="btn-pay-continue" ${hasGems ? '' : 'style="opacity:0.6"'}>
              💎 Pay ${gemCost} — Continue + Easier
            </button>
            <button class="btn amber" id="btn-ad-continue">
              📺 Watch Ad (${adsWatched}/${adsRequired}) — Same Phase
            </button>
          ` : ''}
          <button class="btn amber" id="btn-skip-level-ad">⏭️ Skip Level (Watch Ad)</button>
          <button class="btn secondary" id="btn-retry-level">↻ Retry From First Move</button>
        </div>
      </div>
    `;

    if (canSamePhase) {
      document.getElementById('btn-pay-continue')!.addEventListener('click', () => {
        if (monetization.spendGems(gemCost)) {
          samePhaseUsedThisLevel = true;
          modalRoot.innerHTML = '';
          game.continueFromSamePhase(true);
        } else {
          openShopModal();
        }
      });

      document.getElementById('btn-ad-continue')!.addEventListener('click', () => {
        monetization.simulateRewardedAd(() => {
          adsWatched += 1;
          if (adsWatched >= adsRequired) {
            samePhaseUsedThisLevel = true;
            modalRoot.innerHTML = '';
            game.continueFromSamePhase(false);
          } else {
            renderModal();
          }
        });
      });
    }

    document.getElementById('btn-skip-level-ad')!.addEventListener('click', () => {
      monetization.simulateRewardedAd(() => {
        const cur = monetization.getState().currentLevel;
        const next = cur < GAME_CONFIG.totalLevels ? cur + 1 : 1;
        monetization.setLevelProgress(next);
        startCurrentLevel();
      });
    });

    document.getElementById('btn-retry-level')!.addEventListener('click', () => startCurrentLevel());
  };

  renderModal();
}

function showStarterPackModal() {
  const pack = GAME_CONFIG.economy.iapSkus.starter_pack;
  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h2>🔥 Starter Pack Offer!</h2>
        <p>${pack.desc}</p>
        <button class="btn amber" id="btn-buy-starter">Buy ${pack.price}</button>
        <button class="btn secondary" id="btn-skip-starter">No Thanks</button>
      </div>
    </div>
  `;
  document.getElementById('btn-buy-starter')!.addEventListener('click', () => {
    monetization.purchaseIap('starter_pack');
    startCurrentLevel();
  });
  document.getElementById('btn-skip-starter')!.addEventListener('click', () => startCurrentLevel());
}

function openShopModal() {
  const s = monetization.getState();
  const skus = Object.values(GAME_CONFIG.economy.iapSkus);
  const skins = GAME_CONFIG.skins;
  const arrowColors = GAME_CONFIG.arrowColors;

  modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h2>🛒 Shop & Themes</h2>
        <div style="text-align:left; font-size:12px; font-weight:800; color:var(--amber)">FREE REWARDS (WATCH AD)</div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <button class="btn amber" style="padding:8px; font-size:12px;" id="btn-ad-coins">📺 +30 🪙</button>
          <button class="btn amber" style="padding:8px; font-size:12px;" id="btn-ad-gems">📺 +5 💎</button>
        </div>

        <div style="text-align:left; font-size:12px; font-weight:800; color:var(--royal); margin-top:4px;">IAP STORE</div>
        ${skus
          .map(
            (sku) => `
          <div class="shop-item">
            <div class="shop-item-info">
              <span class="shop-item-title">${sku.name}</span>
              <span class="shop-item-desc">${sku.desc}</span>
            </div>
            <button class="btn" style="padding:6px 10px; font-size:12px;" data-iap="${sku.id}">${sku.price}</button>
          </div>`
          )
          .join('')}

        <div style="text-align:left; font-size:12px; font-weight:800; color:var(--royal); margin-top:6px;">ARROW COLORS</div>
        ${arrowColors
          .map((ac) => {
            const owned = s.unlockedArrowColors.includes(ac.id);
            const active = s.activeArrowColor === ac.id;
            const label = active ? 'Equipped' : owned ? 'Equip' : `${ac.cost} 🪙`;
            return `
            <div class="shop-item">
              <div class="shop-item-info">
                <span class="shop-item-title" style="display:flex; align-items:center; gap:6px;">
                  <span style="width:12px; height:12px; border-radius:50%; background:${ac.hex}; display:inline-block;"></span>
                  ${ac.name}
                </span>
                <span class="shop-item-desc">${owned ? 'Unlocked' : 'Locked'}</span>
              </div>
              <button class="btn secondary" style="padding:6px 10px; font-size:12px;" data-arrow="${ac.id}">${label}</button>
            </div>`;
          })
          .join('')}

        <div style="text-align:left; font-size:12px; font-weight:800; color:var(--magenta); margin-top:6px;">BOARD THEMES</div>
        ${skins
          .map((skin) => {
            const owned = s.unlockedSkins.includes(skin.id);
            const active = s.activeSkin === skin.id;
            const label = active ? 'Equipped' : owned ? 'Equip' : `${skin.cost} ${skin.costType === 'coins' ? '🪙' : '💎'}`;
            return `
            <div class="shop-item">
              <div class="shop-item-info">
                <span class="shop-item-title">${skin.name}</span>
                <span class="shop-item-desc">${owned ? 'Unlocked' : 'Locked'}</span>
              </div>
              <button class="btn secondary" style="padding:6px 10px; font-size:12px;" data-skin="${skin.id}">${label}</button>
            </div>`;
          })
          .join('')}

        <button class="btn secondary" id="btn-close-shop">Close</button>
      </div>
    </div>
  `;

  document.getElementById('btn-ad-coins')!.addEventListener('click', () => {
    monetization.simulateRewardedAd(() => {
      monetization.addCurrency(30, 0);
      openShopModal();
    });
  });

  document.getElementById('btn-ad-gems')!.addEventListener('click', () => {
    monetization.simulateRewardedAd(() => {
      monetization.addCurrency(0, 5);
      openShopModal();
    });
  });

  modalRoot.querySelectorAll<HTMLButtonElement>('[data-iap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      monetization.purchaseIap(btn.dataset.iap as IapSkuId);
      openShopModal();
    });
  });

  modalRoot.querySelectorAll<HTMLButtonElement>('[data-arrow]').forEach((btn) => {
    btn.addEventListener('click', () => {
      monetization.unlockOrSelectArrowColor(btn.dataset.arrow!);
      openShopModal();
    });
  });

  modalRoot.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      monetization.unlockOrSelectSkin(btn.dataset.skin!);
      openShopModal();
    });
  });

  document.getElementById('btn-close-shop')!.addEventListener('click', () => {
    modalRoot.innerHTML = '';
  });
}

// ?debug=1 Monetization & Level Simulator
if (monetization.isDebugMode) {
  debugRoot.innerHTML = `
    <div class="debug-panel">
      <strong style="color:var(--amber)">DEBUG (?debug=1)</strong>
      <button id="dbg-gems">+500 Gems / +500 Coins</button>
      <button id="dbg-next">Skip to Next Level</button>
      <button id="dbg-reset">Reset Save</button>
    </div>
  `;
  document.getElementById('dbg-gems')!.addEventListener('click', () => monetization.addCurrency(500, 500));
  document.getElementById('dbg-next')!.addEventListener('click', () => {
    const next = Math.min(GAME_CONFIG.totalLevels, monetization.getState().currentLevel + 1);
    monetization.setLevelProgress(next);
    startCurrentLevel();
  });
  document.getElementById('dbg-reset')!.addEventListener('click', () => {
    monetization.resetSave();
    startCurrentLevel();
  });
}

startCurrentLevel();
notifications.initDailyReminders();
ads.init(monetization.getState().removeAds);

const splash = document.getElementById('splash-screen');
if (splash) {
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => {
      splash.remove();
      if (monetization.canClaimDailyReward()) {
        showDailyRewardModal();
      }
    }, 480);
  }, 1800);
}
