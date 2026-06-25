/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'https://unpkg.com/three@0.128.0/build/three.module.js';

/**
 * キーボードとマウス、およびスマホタッチの入力を管理し、Pointer Lock APIを制御するクラス
 */
export class Controls {
  /**
   * @param {THREE.Camera} camera 操作対象のカメラ
   * @param {HTMLElement} domElement イベントをアタッチするDOM要素
   */
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    // カメラの回転順序を 'YXZ' に設定（FPSカメラとして正しく動作させるため）
    this.camera.rotation.order = 'YXZ';

    // 入力状態のフラグ
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      dash: false,
      lookUp: false,
      lookDown: false,
      lookLeft: false,
      lookRight: false
    };

    // ポインタロックの状態
    this.isLocked = false;

    // マウス感度
    this.sensitivity = 0.002;

    // 射撃用コールバック
    this.onShootCallback = null;

    // タッチデバイスの判定とタッチ座標の初期化
    this.isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (navigator.msMaxTouchPoints > 0);
    this.touchStartPos = { x: 0, y: 0 };
    this.touchActiveId = null;

    // UI要素の参照
    this.blocker = document.getElementById('blocker');
    this.btnStartGame = document.getElementById('btn-start-game');
    this.pauseScreen = document.getElementById('pause-screen');
    this.sensitivitySlider = document.getElementById('sensitivity-slider');
    this.sensitivityValText = document.getElementById('sensitivity-val');

    // イベントリスナーのバインド
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onPointerLockChange = this.onPointerLockChange.bind(this);
    this.onPointerLockError = this.onPointerLockError.bind(this);
    this.onSensitivityChange = this.onSensitivityChange.bind(this);
    this.requestLock = this.requestLock.bind(this);

    // リスナー登録
    this.init();
  }

  /**
   * 初期化とイベントリスナーの登録
   */
  init() {
    // タイトル画面のスタートボタンクリック
    if (this.btnStartGame) {
      this.btnStartGame.addEventListener('click', (e) => {
        e.stopPropagation();
        this.requestLock();
      });
    }

    // 一時停止（ポーズ）画面の背景クリックで再開
    if (this.pauseScreen) {
      this.pauseScreen.addEventListener('click', (e) => {
        // スライダー等のコントロール上でのクリックは無視
        if (e.target.closest('input') || e.target.closest('.custom-slider')) {
          return;
        }
        this.requestLock();
      });
    }

    // HUDの一時停止ボタンクリック（スマホ対応）
    const btnPauseHud = document.getElementById('btn-pause-hud');
    if (btnPauseHud) {
      btnPauseHud.addEventListener('click', (e) => {
        e.stopPropagation();
        this.unlock();
      });
    }

    // ポインタロック状態の変化を監視
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);

    // キーボード入力を監視
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    // クリックによる射撃（ダウンのみ）
    window.addEventListener('mousedown', this.onMouseDown);

    // 感度スライダー変更監視
    if (this.sensitivitySlider) {
      this.sensitivitySlider.addEventListener('input', this.onSensitivityChange);
      // 初期値の反映
      this.onSensitivityChange();
    }

    // タッチ操作用UIが有効なら表示し、リスナーを登録
    if (this.isTouchDevice) {
      const touchControls = document.getElementById('touch-controls');
      if (touchControls) {
        touchControls.style.display = 'flex';
      }
      this.initTouchControls();
    }
  }

  /**
   * タッチ操作用イベントリスナーの登録
   */
  initTouchControls() {
    const setupTouchKey = (btnId, keyName) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;

      const onPress = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.keys[keyName] = true;
      };

      const onRelease = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.keys[keyName] = false;
      };

      btn.addEventListener('touchstart', onPress, { passive: false });
      btn.addEventListener('touchend', onRelease, { passive: false });
      btn.addEventListener('touchcancel', onRelease, { passive: false });
    };

    setupTouchKey('touch-up', 'forward');
    setupTouchKey('touch-down', 'backward');
    setupTouchKey('touch-left', 'lookLeft');
    setupTouchKey('touch-right', 'lookRight');
    setupTouchKey('touch-dash', 'dash');

    // 攻撃（射撃）ボタン
    const shootBtn = document.getElementById('touch-shoot');
    if (shootBtn) {
      shootBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.onShootCallback) {
          this.onShootCallback();
        }
      }, { passive: false });
    }

    // 画面の右側エリアでのスワイプによる視点移動
    window.addEventListener('touchstart', (e) => {
      if (!this.isLocked || this.touchActiveId !== null) return;

      // タッチイベントがボタン上にある場合は視点移動を無効化
      if (e.target.closest('#touch-dpad') || e.target.closest('#touch-actions') || e.target.closest('#blocker') || e.target.closest('#btn-pause-hud')) {
        return;
      }

      const touch = e.changedTouches[0];
      this.touchActiveId = touch.identifier;
      this.touchStartPos.x = touch.clientX;
      this.touchStartPos.y = touch.clientY;
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (!this.isLocked || this.touchActiveId === null) return;

      let touch = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === this.touchActiveId) {
          touch = e.touches[i];
          break;
        }
      }

      if (!touch) return;

      const currentX = touch.clientX;
      const currentY = touch.clientY;

      const movementX = currentX - this.touchStartPos.x;
      const movementY = currentY - this.touchStartPos.y;

      // スワイプによる視点移動の感度
      const touchSensitivity = 0.005;
      this.camera.rotation.y -= movementX * touchSensitivity;
      this.camera.rotation.x -= movementY * touchSensitivity;

      // 上下制限
      const minPolarAngle = -Math.PI / 2 + 0.05;
      const maxPolarAngle = Math.PI / 2 - 0.05;
      this.camera.rotation.x = Math.max(minPolarAngle, Math.min(maxPolarAngle, this.camera.rotation.x));

      this.touchStartPos.x = currentX;
      this.touchStartPos.y = currentY;
    }, { passive: true });

    const handleTouchEnd = (e) => {
      if (this.touchActiveId === null) return;

      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.touchActiveId) {
          this.touchActiveId = null;
          break;
        }
      }
    };

    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });
  }

  /**
   * 射撃用コールバックの登録
   */
  registerOnShoot(callback) {
    this.onShootCallback = callback;
  }

  /**
   * マウスのボタンが押されたとき（ポインタロック中のみ射撃を実行）
   */
  onMouseDown(event) {
    if (this.isLocked && event.button === 0 && this.onShootCallback) {
      this.onShootCallback();
    }
  }

  /**
   * マウス感度スライダーが変更されたとき
   */
  onSensitivityChange() {
    if (!this.sensitivitySlider) return;
    const val = parseFloat(this.sensitivitySlider.value);
    // スライダーの 20 を 2.0 に見せる
    this.sensitivityValText.textContent = (val / 10).toFixed(1);
    // 実際の感度を計算 (スライダーが 5〜50 なので、sensitivity は 0.0005〜0.005)
    this.sensitivity = val * 0.0001;
  }

  /**
   * ポインタロックの要求（スマホなら直接ロック状態をシミュレート）
   */
  requestLock() {
    if (this.isTouchDevice) {
      this.isLocked = true;
      this.onPointerLockChange();
      // main.jsなどの'pointerlockchange'イベント監視に通知
      const event = new Event('pointerlockchange');
      document.dispatchEvent(event);
    } else {
      this.domElement.requestPointerLock();
    }
  }

  /**
   * ロック状態を強制解除（一時停止などに使用）
   */
  unlock() {
    if (this.isTouchDevice) {
      this.isLocked = false;
      this.onPointerLockChange();
      const event = new Event('pointerlockchange');
      document.dispatchEvent(event);
    } else {
      document.exitPointerLock();
    }
  }

  /**
   * ポインタロック状態が変化したときのハンドラ
   */
  onPointerLockChange() {
    const isCurrentlyLocked = (document.pointerLockElement === this.domElement) || (this.isTouchDevice && this.isLocked);
    
    if (isCurrentlyLocked) {
      this.isLocked = true;
      if (this.blocker) {
        this.blocker.style.opacity = '0';
        // トランジション後に要素を非表示にしてクリックを無効化
        setTimeout(() => {
          if (this.isLocked) this.blocker.style.display = 'none';
        }, 300);
      }

      // ロック中のみマウス移動を監視
      document.addEventListener('mousemove', this.onMouseMove);
    } else {
      this.isLocked = false;
      if (this.blocker) {
        this.blocker.style.display = 'flex';
        // ブラウザが再レンダリングするのを待ってから不透明度を上げる
        setTimeout(() => {
          this.blocker.style.opacity = '1';
        }, 10);
      }

      document.removeEventListener('mousemove', this.onMouseMove);
      
      // ロック解除時はすべての移動入力をリセット
      this.resetKeys();
    }
  }

  /**
   * ポインタロックでエラーが発生したときのハンドラ
   */
  onPointerLockError() {
    console.error('Pointer Lock Error: ポインタロックに失敗しました。');
  }

  /**
   * マウス移動を検知してカメラを回転
   * @param {MouseEvent} event 
   */
  onMouseMove(event) {
    if (!this.isLocked) return;

    const movementX = event.movementX || 0;
    const movementY = event.movementY || 0;

    // 左右の回転（Y軸まわり）
    this.camera.rotation.y -= movementX * this.sensitivity;

    // 上下の回転（X軸まわり）
    this.camera.rotation.x -= movementY * this.sensitivity;

    // 上下の回転角度を制限（真上・真下を向けないようにする、ジンバルロック回避）
    const minPolarAngle = -Math.PI / 2 + 0.05; // 約-87度
    const maxPolarAngle = Math.PI / 2 - 0.05;  // 約87度
    this.camera.rotation.x = Math.max(minPolarAngle, Math.min(maxPolarAngle, this.camera.rotation.x));
  }

  /**
   * キーが押されたとき
   * @param {KeyboardEvent} event 
   */
  onKeyDown(event) {
    if (!this.isLocked) return;

    switch (event.code) {
      // 視点移動 (WASD)
      case 'KeyW':
        this.keys.lookUp = true;
        break;
      case 'KeyS':
        this.keys.lookDown = true;
        break;
      case 'KeyA':
        this.keys.lookLeft = true;
        break;
      case 'KeyD':
        this.keys.lookRight = true;
        break;

      // 移動 (矢印キー)
      case 'ArrowUp':
        this.keys.forward = true;
        break;
      case 'ArrowDown':
        this.keys.backward = true;
        break;
      case 'ArrowLeft':
        this.keys.lookLeft = true;
        break;
      case 'ArrowRight':
        this.keys.lookRight = true;
        break;

      // 銃を撃つ (Spaceキー)
      case 'Space':
        if (!event.repeat && this.onShootCallback) {
          this.onShootCallback();
        }
        break;

      // ダッシュ (Shiftキー)
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.dash = true;
        break;
    }
  }

  /**
   * キーが離されたとき
   * @param {KeyboardEvent} event 
   */
  onKeyUp(event) {
    switch (event.code) {
      // 視点移動 (WASD)
      case 'KeyW':
        this.keys.lookUp = false;
        break;
      case 'KeyS':
        this.keys.lookDown = false;
        break;
      case 'KeyA':
        this.keys.lookLeft = false;
        break;
      case 'KeyD':
        this.keys.lookRight = false;
        break;

      // 移動 (矢印キー)
      case 'ArrowUp':
        this.keys.forward = false;
        break;
      case 'ArrowDown':
        this.keys.backward = false;
        break;
      case 'ArrowLeft':
        this.keys.lookLeft = false;
        break;
      case 'ArrowRight':
        this.keys.lookRight = false;
        break;

      // ダッシュ (Shiftキー)
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.dash = false;
        break;
    }
  }

  /**
   * 入力キー状態をリセット（ポーズ時などに移動し続けないようにするため）
   */
  resetKeys() {
    this.keys.forward = false;
    this.keys.backward = false;
    this.keys.left = false;
    this.keys.right = false;
    this.keys.dash = false;
    this.keys.lookUp = false;
    this.keys.lookDown = false;
    this.keys.lookLeft = false;
    this.keys.lookRight = false;
  }
}
