/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'https://unpkg.com/three@0.128.0/build/three.module.js';
import confetti from 'canvas-confetti';
import { Controls } from './controls.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Treasure, Goal, Enemy } from './entities.js';
import { saveGlobalHighScore, getGlobalHighScores } from './firebase-db.js';

// ゲームの構成要素を格納する変数
let scene, camera, renderer, clock;
let world, player, controls;

// ゲーム進行状態
let currentLevel = 1;
let score = 0;
let isGameOver = false;
let isTitleScreen = true;
let enemies = [];
let treasures = [];
let goal = null;

// ハイスコア関連のキー
const SCORE_STORAGE_KEY = 'maji_high_scores_v1';
let activeHighScoreTab = 'local'; // 'local' or 'global'

/**
 * ハイスコアのリストを取得する (常に5つの配列を返す)
 */
function getHighScores() {
  const data = localStorage.getItem(SCORE_STORAGE_KEY);
  if (data) {
    try {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed.sort((a, b) => b.score - a.score).slice(0, 5);
      }
    } catch (e) {
      console.error(e);
    }
  }
  // 初期シードデータ
  const defaultScores = [
    { name: 'MUGEN', score: 10000, date: '2026/06/25' },
    { name: 'MAJI', score: 8500, date: '2026/06/25' },
    { name: 'SYS', score: 5000, date: '2026/06/25' },
    { name: 'AGENT', score: 3000, date: '2026/06/25' },
    { name: 'YS', score: 1500, date: '2026/06/25' }
  ];
  localStorage.setItem(SCORE_STORAGE_KEY, JSON.stringify(defaultScores));
  return defaultScores;
}

/**
 * 新しいスコアを追加・保存する
 */
function saveHighScore(newScore) {
  const scores = getHighScores();
  const today = new Date().toLocaleDateString('ja-JP');
  
  scores.push({
    name: '本気実話(YOU)',
    score: newScore,
    date: today
  });
  
  // ソートして上位5個を残す
  const top5 = scores.sort((a, b) => b.score - a.score).slice(0, 5);
  localStorage.setItem(SCORE_STORAGE_KEY, JSON.stringify(top5));
  
  // 単体のハイスコア（Player側で参照しているもの）も更新
  const currentMax = top5[0].score;
  localStorage.setItem('3d_maze_highscore', currentMax.toString());
  
  // テーブルを再レンダリング
  renderHighScoreTable();
}

/**
 * タイトル画面のハイスコアテーブルをレンダリングする (非同期対応)
 */
async function renderHighScoreTable() {
  const body = document.getElementById('title-highscores-body');
  if (!body) return;
  
  // タブボタンのアクティブ表示を更新
  const tabLocal = document.getElementById('tab-local-scores');
  const tabGlobal = document.getElementById('tab-global-scores');
  
  if (tabLocal && tabGlobal) {
    if (activeHighScoreTab === 'local') {
      tabLocal.className = 'px-3 py-1 text-xs font-bold uppercase tracking-wider rounded border border-indigo-500 bg-indigo-950/60 text-indigo-200 cursor-pointer transition-all duration-200';
      tabGlobal.className = 'px-3 py-1 text-xs font-bold uppercase tracking-wider rounded border border-white/10 bg-transparent text-gray-400 cursor-pointer transition-all duration-200';
    } else {
      tabLocal.className = 'px-3 py-1 text-xs font-bold uppercase tracking-wider rounded border border-white/10 bg-transparent text-gray-400 cursor-pointer transition-all duration-200';
      tabGlobal.className = 'px-3 py-1 text-xs font-bold uppercase tracking-wider rounded border border-indigo-500 bg-indigo-950/60 text-indigo-200 cursor-pointer transition-all duration-200';
    }
  }

  let scores = [];
  
  if (activeHighScoreTab === 'local') {
    scores = getHighScores();
  } else {
    // ローディング表示
    body.innerHTML = `
      <tr>
        <td colspan="3" class="px-4 py-8 text-center text-indigo-300 font-mono text-sm animate-pulse">
          📡 データを取得中...
        </td>
      </tr>
    `;
    scores = await getGlobalHighScores();
    if (scores.length === 0) {
      body.innerHTML = `
        <tr>
          <td colspan="3" class="px-4 py-8 text-center text-gray-500 font-mono text-sm">
            📭 データがありません。最初の登録者になりましょう！
          </td>
        </tr>
      `;
      return;
    }
  }
  
  body.innerHTML = scores.map((item, index) => {
    let medal = `${index + 1}`;
    let colorClass = 'text-gray-400';
    if (index === 0) { medal = '🥇 1st'; colorClass = 'text-yellow-400 font-bold'; }
    else if (index === 1) { medal = '🥈 2nd'; colorClass = 'text-gray-300 font-bold'; }
    else if (index === 2) { medal = '🥉 3rd'; colorClass = 'text-amber-600 font-bold'; }
    
    const isPlayer = item.name.includes('YOU');
    const rowClass = isPlayer ? 'bg-indigo-950/40 text-indigo-300 border-indigo-500/30' : 'border-white/5';
    
    return `
      <tr class="${rowClass} border-b text-sm font-mono">
        <td class="px-4 py-2 ${colorClass}">${medal}</td>
        <td class="px-4 py-2 font-semibold text-left">${item.name}</td>
        <td class="px-4 py-2 text-right text-yellow-500 font-bold">${item.score.toLocaleString()}</td>
      </tr>
    `;
  }).join('');
}

// ミニマップ用キャンバス
let minimapCanvas, minimapCtx;

/**
 * Three.js の初期化とゲームの構築
 */
function init() {
  // 1. シーンの作成
  scene = new THREE.Scene();
  // フォグ（霧）を追加して奥に行くほど暗闇に消えるようにし、不気味さと奥行きを演出
  scene.background = new THREE.Color(0x0a0b10); // 深いネオンダーク
  scene.fog = new THREE.FogExp2(0x0a0b10, 0.045);

  // 2. カメラの作成（視野角 75度、アスペクト比、クリッピング面 0.1〜1000）
  camera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );

  // 3. レンダラーの作成
  renderer = new WebGLRendererWithCanvas();
  
  // 4. クロックの作成（フレーム間の経過時間測定用）
  clock = new THREE.Clock();

  // 5. ミニマップキャンバスの参照
  minimapCanvas = document.getElementById('minimap');
  if (minimapCanvas) {
    minimapCtx = minimapCanvas.getContext('2d');
  }

  // 6. コントロールの生成（インプット、ポインタロック管理）
  controls = new Controls(camera, renderer.domElement);

  // 射撃（クリック）アクションの登録
  controls.registerOnShoot(() => {
    if (player && !isGameOver) {
      player.shoot(world, enemies);
    }
  });

  // ハイスコアテーブルを初期表示
  renderHighScoreTable();

  // ハイスコアのタブ切り替えイベント登録
  const tabLocal = document.getElementById('tab-local-scores');
  const tabGlobal = document.getElementById('tab-global-scores');
  if (tabLocal) {
    tabLocal.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeHighScoreTab !== 'local') {
        activeHighScoreTab = 'local';
        renderHighScoreTable();
      }
    });
  }
  if (tabGlobal) {
    tabGlobal.addEventListener('click', (e) => {
      e.stopPropagation();
      if (activeHighScoreTab !== 'global') {
        activeHighScoreTab = 'global';
        renderHighScoreTable();
      }
    });
  }

  // Firebase 世界ランキング登録ボタンのイベント登録
  const btnSubmitGlobal = document.getElementById('btn-submit-global');
  if (btnSubmitGlobal) {
    btnSubmitGlobal.addEventListener('click', async (e) => {
      e.stopPropagation();
      const input = document.getElementById('leaderboard-name-input');
      const statusText = document.getElementById('leaderboard-status');
      const name = input ? input.value.trim() : '本気実話(YOU)';
      
      if (!name) {
        if (statusText) statusText.textContent = '⚠️ エージェント名を入力してください。';
        return;
      }
      
      btnSubmitGlobal.disabled = true;
      btnSubmitGlobal.textContent = '送信中...';
      if (statusText) statusText.textContent = '📡 世界ランキングにスコアを送信中...';
      
      const success = await saveGlobalHighScore(name, player.score, currentLevel);
      if (success) {
        if (statusText) statusText.textContent = '🏆 登録が完了しました！タイトル画面で確認できます。';
        btnSubmitGlobal.textContent = '登録完了';
        // すぐに反映されるよう、タイトル画面に戻った時のためにグローバルを更新しておく
        activeHighScoreTab = 'global';
        renderHighScoreTable();
      } else {
        if (statusText) statusText.textContent = '❌ 送信に失敗しました。再試行してください。';
        btnSubmitGlobal.disabled = false;
        btnSubmitGlobal.textContent = '登録する';
      }
    });
  }

  // ポインタロックが変更された際、最初のロックであればタイトル画面を非表示にしてポーズ画面に切り替え
  document.addEventListener('pointerlockchange', () => {
    const isLocked = (document.pointerLockElement === renderer.domElement) || (controls && controls.isTouchDevice && controls.isLocked);
    if (isLocked && isTitleScreen) {
      isTitleScreen = false;
      const titleScreen = document.getElementById('title-screen');
      const pauseScreen = document.getElementById('pause-screen');
      if (titleScreen) titleScreen.style.display = 'none';
      if (pauseScreen) pauseScreen.style.display = 'block';
    }
  });

  // リトライボタンのイベント登録
  const retryBtn = document.getElementById('btn-retry');
  if (retryBtn) {
    retryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      
      // プレイヤーの完全初期化
      if (player) {
        player.hp = 100;
        player.score = 0;
        player.hasGun = false;
        player.ammo = 0;
        player.hasKey = false;
        player.updateHUD();
      }
      
      const gameoverScreen = document.getElementById('gameover-screen');
      const pauseScreen = document.getElementById('pause-screen');
      if (gameoverScreen) gameoverScreen.style.display = 'none';
      if (pauseScreen) pauseScreen.style.display = 'block';
      
      startStage(1);
      controls.requestLock();
    });
  }

  // 7. ステージ1 の開始
  startStage(1);

  // 8. リサイズイベントの登録
  window.addEventListener('resize', onWindowResize);

  // ゲームループの開始
  animate();
}

/**
 * WebGLRendererを確実に設定するためのヘルパー
 */
function WebGLRendererWithCanvas() {
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setSize(window.innerWidth, window.innerHeight);
  r.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // パフォーマンス配慮
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;

  const container = document.getElementById('game-container');
  if (container) {
    container.innerHTML = ''; // 既存のキャンバスがあればクリア
    container.appendChild(r.domElement);
  }
  return r;
}

/**
 * ステージ(レベル)の初期化と生成
 */
function startStage(level) {
  currentLevel = level;
  isGameOver = false;

  // 1. 既存のワールド・オブジェクトのクリーンアップ
  if (world) {
    world.destroy();
  }
  enemies.forEach(e => e.destroy());
  treasures.forEach(t => t.destroy());
  if (goal) {
    goal.destroy();
  }

  enemies = [];
  treasures = [];
  goal = null;

  // 2. 新しいワールド（動的迷路）の生成
  world = new World(scene, level);

  // 3. プレイヤーの設定（引き継ぎ、または新規）
  const spawnPos = world.getSpawnPosition();
  if (!player) {
    // 初回作成
    player = new Player(camera, spawnPos, scene);
  } else {
    // 前面からの引き継ぎ：HP・銃・弾・スコアは保持、座標のみ再設定
    player.position.set(
      spawnPos.x,
      spawnPos.y - player.eyeHeight,
      spawnPos.z
    );
    player.hasKey = false; // 鍵はステージごとに再回収
    player.updateCameraPosition();
    player.updateHUD();
  }

  // 4. ゴールの生成
  goal = new Goal(scene, world.spawnInfo.goal);

  // 5. 宝箱の生成
  world.spawnInfo.treasures.forEach(tInfo => {
    const treasure = new Treasure(scene, tInfo.pos, tInfo.type);
    treasures.push(treasure);
  });

  // 6. 敵の生成
  world.spawnInfo.enemies.forEach(ePos => {
    const enemy = new Enemy(scene, ePos, world);
    enemies.push(enemy);
  });

  // 7. HUD等の表示変更
  player.showMessage(`⚡️ STAGE ${level} START! ESCAPE THE MAZE.`, 'text-indigo-400');
  updateMenuStats();

  // キー説明画面を「ポーズ/再開」仕様に変更する
  setupMenuUI();
}

/**
 * ゲームオーバー処理
 */
function triggerGameOver() {
  isGameOver = true;
  document.exitPointerLock(); // ロック解除

  // スコアのセーブ・登録（ベスト5ハイスコア）
  saveHighScore(player.score);

  // 世界ランキング登録パネルのボタン・ステータスを初期化
  const btnSubmitGlobal = document.getElementById('btn-submit-global');
  const statusText = document.getElementById('leaderboard-status');
  if (btnSubmitGlobal) {
    btnSubmitGlobal.disabled = false;
    btnSubmitGlobal.textContent = '登録する';
  }
  if (statusText) {
    statusText.textContent = 'ランキング登録で全世界のプレイヤーと競いましょう！';
  }

  // 各画面を切り替え
  const titleScreen = document.getElementById('title-screen');
  const pauseScreen = document.getElementById('pause-screen');
  const gameoverScreen = document.getElementById('gameover-screen');

  if (titleScreen) titleScreen.style.display = 'none';
  if (pauseScreen) pauseScreen.style.display = 'none';
  if (gameoverScreen) {
    gameoverScreen.style.display = 'block';
    
    // スコア＆レベルテキスト更新
    const lvText = document.getElementById('gameover-level');
    const scText = document.getElementById('gameover-score');
    if (lvText) lvText.textContent = currentLevel;
    if (scText) scText.textContent = player.score;
  }
}

/**
 * ステージクリア、次の面への遷移
 */
function handleStageClear() {
  player.showMessage(`🏆 STAGE ${currentLevel} CLEAR! NEXT SECTOR UNLOCKED.`, 'text-green-400');
  player.addScore(500); // ステージクリアボーナス
  
  // 豪華な紙吹雪でお祝い！
  confetti({
    particleCount: 150,
    spread: 80,
    origin: { y: 0.6 }
  });

  // 少し時間差で左右から追い紙吹雪
  setTimeout(() => {
    confetti({
      particleCount: 50,
      angle: 60,
      spread: 55,
      origin: { x: 0 }
    });
    confetti({
      particleCount: 50,
      angle: 120,
      spread: 55,
      origin: { x: 1 }
    });
  }, 400);
  
  // 2.5秒後に自動的に次のステージへ（紙吹雪の余韻を楽しめるように延長）
  setTimeout(() => {
    startStage(currentLevel + 1);
  }, 2500);
}

/**
 * 説明・ポーズ画面の切り替えUI調整
 */
function setupMenuUI() {
  // 静的マークアップ化されたため、動的な書き換えは不要
}

/**
 * メニュー画面内の統計パラメータのリアルタイム更新
 */
function updateMenuStats() {
  // ポーズ画面内のテキスト項目を埋める
  const levelText = document.getElementById('status-level');
  const countText = document.getElementById('status-enemy-count');

  if (levelText) levelText.textContent = currentLevel;
  if (countText) {
    const activeEnemies = enemies.filter(e => !e.isDead).length;
    countText.textContent = `${activeEnemies} / ${enemies.length}`;
  }
}

/**
 * ミニマップをキャンバスに2D描画
 */
function drawMinimap() {
  if (!minimapCtx || !minimapCanvas || !player || !world) return;

  const ctx = minimapCtx;
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;

  // キャンバスのクリア
  ctx.fillStyle = '#090a0f';
  ctx.fillRect(0, 0, w, h);

  // マップサイズ
  const rows = world.rows;
  const cols = world.cols;

  // セルの描画サイズ（余白をもってフィットさせる）
  const pad = 6;
  const mapWidth = w - pad * 2;
  const mapHeight = h - pad * 2;
  const cellW = mapWidth / cols;
  const cellH = mapHeight / rows;

  // 1. 壁の描画
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (world.mapData[r][c] === 1) {
        // 壁
        ctx.fillStyle = 'rgba(99, 102, 241, 0.4)'; // ネオンインディゴ半透明
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.8)';
        ctx.lineWidth = 1;
        ctx.fillRect(pad + c * cellW, pad + r * cellH, cellW, cellH);
        ctx.strokeRect(pad + c * cellW, pad + r * cellH, cellW, cellH);
      } else {
        // 通路
        ctx.fillStyle = '#11131e';
        ctx.fillRect(pad + c * cellW, pad + r * cellH, cellW, cellH);
      }
    }
  }

  // 2. ゴールの描画
  if (goal) {
    const goalGrid = world.worldToGrid(goal.position.x, goal.position.z);
    const gx = pad + goalGrid.c * cellW + cellW / 2;
    const gy = pad + goalGrid.r * cellH + cellH / 2;
    const rBase = Math.min(cellW, cellH) * 0.55;

    // パルス値 (0.0 〜 1.0 のサイン波)
    const pulse = (Math.sin(Date.now() * 0.006) + 1.0) / 2.0;

    // ゴールのネオンオーラ（波紋エフェクト）
    ctx.strokeStyle = player.hasKey ? 'rgba(16, 185, 129, 0.7)' : 'rgba(245, 158, 11, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(gx, gy, rBase * (1.1 + pulse * 1.3), 0, Math.PI * 2);
    ctx.stroke();

    // 内側の発光背景
    ctx.fillStyle = player.hasKey 
      ? `rgba(16, 185, 129, ${0.25 + pulse * 0.35})` 
      : `rgba(245, 158, 11, ${0.25 + pulse * 0.35})`;
    ctx.beginPath();
    ctx.arc(gx, gy, rBase, 0, Math.PI * 2);
    ctx.fill();

    // コアの描画
    ctx.fillStyle = player.hasKey ? '#10b981' : '#f59e0b'; // 鍵があれば緑、なければオレンジ
    ctx.beginPath();
    ctx.arc(gx, gy, rBase * 0.7, 0, Math.PI * 2);
    ctx.fill();

    // ゴール中央に「G」マーク
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('G', gx, gy);

    // ミニマップ上で際立つテキストラベル表示
    ctx.fillStyle = player.hasKey ? '#10b981' : '#f59e0b';
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText('★GOAL', gx, gy - rBase - 5);
  }

  // 3. 宝箱の描画
  treasures.forEach(chest => {
    if (chest.isPickedUp) return; // 回収済みの宝箱は描かない
    const grid = world.worldToGrid(chest.position.x, chest.position.z);
    
    // 中身が鍵なら金色、金塊なら眩しいイエロー、それ以外は薄いインディゴ
    if (chest.itemType === 'key') {
      ctx.fillStyle = '#eab308';
    } else if (chest.itemType === 'gold') {
      ctx.fillStyle = '#ffd700'; // 純金ゴールド
    } else {
      ctx.fillStyle = '#6366f1';
    }
    
    if (chest.isOpen) {
      ctx.fillStyle = 'rgba(99, 102, 241, 0.2)'; // 開いたものは暗く
    }
    
    ctx.fillRect(
      pad + grid.c * cellW + cellW * 0.2,
      pad + grid.r * cellH + cellH * 0.2,
      cellW * 0.6,
      cellH * 0.6
    );
  });

  // 4. 敵の描画
  enemies.forEach(enemy => {
    if (enemy.isDead) return;
    const grid = world.worldToGrid(enemy.position.x, enemy.position.z);
    ctx.fillStyle = enemy.state === 'chase' ? '#ef4444' : '#3b82f6'; // 追跡中は赤、通常は青
    ctx.beginPath();
    ctx.arc(
      pad + grid.c * cellW + cellW / 2,
      pad + grid.r * cellH + cellH / 2,
      Math.min(cellW, cellH) * 0.35,
      0,
      Math.PI * 2
    );
    ctx.fill();
  });

  // 5. プレイヤー自身の描画 (緑の丸、およびカメラ方向)
  const pGrid = world.worldToGrid(player.position.x, player.position.z);
  const px = pad + pGrid.c * cellW + cellW / 2;
  const py = pad + pGrid.r * cellH + cellH / 2;

  // プレイヤー本体の円
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(px, py, Math.min(cellW, cellH) * 0.45, 0, Math.PI * 2);
  ctx.fill();

  // 視線・カメラの向き (扇型の視野ビーム)
  // カメラの rotation.y はラジアン。Three.js の 0度は前方(Zマイナス)、時計回り
  // 2D Canvas は右が0度、時計回り。変換します
  const angle = -camera.rotation.y - Math.PI / 2;
  const viewDist = Math.max(cellW, cellH) * 1.5;
  const fovAngle = 0.6; // 視野の広さ

  ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.arc(
    px, py,
    viewDist,
    angle - fovAngle,
    angle + fovAngle
  );
  ctx.closePath();
  ctx.fill();
}

/**
 * 画面サイズが変更されたときのアスペクト比とレンダラーサイズ変更処理
 */
function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
}

/**
 * メインのゲーム/レンダリングループ
 */
function animate() {
  requestAnimationFrame(animate);

  // 前のフレームからの経過時間（秒）を取得
  const deltaTime = clock.getDelta();

  // ポインタロックが有効な場合のみゲームをアップデート
  if (controls.isLocked && !isGameOver) {
    // 1. プレイヤーの更新
    player.update(deltaTime, controls, world);

    // 2. 宝箱の更新
    treasures.forEach(chest => {
      chest.update(deltaTime, player);
    });

    // 3. 脱出ゴールの更新
    if (goal) {
      goal.update(deltaTime, player, handleStageClear);
    }

    // 4. 敵の更新と撃破報酬
    enemies.forEach(enemy => {
      enemy.update(deltaTime, player);

      // 敵が死亡状態かつ3Dからまだ完全に消えていない場合
      if (enemy.isDead && enemy.group.parent) {
        // フェードアウト(縮小)がほぼ終わったら完全に除去
        if (enemy.group.scale.x <= 0.06) {
          enemy.destroy();
          player.addScore(100); // 撃破スコア +100
          
          // 敵を倒したときの戦利品（弾薬を少し自動補給）
          player.addAmmo(4);
          player.showMessage('💥 ENEMY ELIMINATED! +4 AMMO', 'text-green-400');
        }
      }
    });

    // プレイヤーの死亡判定
    if (player.hp <= 0) {
      triggerGameOver();
    }
  }

  // 常にミニマップを毎フレーム描画し、視覚的なフィードバックを維持
  drawMinimap();

  // メニュー内の敵数やレベルをリアルタイムに同期
  updateMenuStats();

  // レンダリング実行
  renderer.render(scene, camera);
}

// ページの読み込み完了時にゲームを開始
window.addEventListener('DOMContentLoaded', init);
