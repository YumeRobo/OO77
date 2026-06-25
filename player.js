/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'https://unpkg.com/three@0.128.0/build/three.module.js';

/**
 * プレイヤーの物理、移動、衝突判定、重力、武器、ステータス、およびHUD同期を管理するクラス
 */
export class Player {
  /**
   * @param {THREE.Camera} camera 操作・同期対象のカメラ
   * @param {THREE.Vector3} spawnPosition スポーン（初期）位置
   * @param {THREE.Scene} scene 銃弾の閃光（エフェクト）や銃を追加するシーン
   */
  constructor(camera, spawnPosition, scene) {
    this.camera = camera;
    this.scene = scene;
    
    // プレイヤーの足元の位置
    // カメラの高さ（目の高さ）分だけスポーン座標から引いて、足元の位置を基準にする
    this.eyeHeight = 1.6;
    this.position = new THREE.Vector3(
      spawnPosition.x,
      spawnPosition.y - this.eyeHeight,
      spawnPosition.z
    );

    // プレイヤーの速度 (x: 左右, y: 上下/重力, z: 前後)
    this.velocity = new THREE.Vector3();

    // プレイヤーの物理サイズ
    this.radius = 0.4;   // 横幅の当たり判定半径
    this.height = 1.8;   // プレイヤーの身長（足元から頭頂部）

    // 物理パラメータ
    this.gravity = 22.0;    // 重力加速度
    this.normalSpeed = 8.0; // 通常時の移動速度
    this.friction = 10.0;   // 地面との摩擦（急に止まれるように高めに設定）

    // 接地フラグ
    this.onGround = false;

    // ゲーム内ステータス
    this.maxHp = 100;
    this.hp = 100;
    this.hasGun = false;
    this.ammo = 0;
    this.hasKey = false;
    this.score = 0;
    
    // ローカルストレージからハイスコアをロード
    this.highScore = parseInt(localStorage.getItem('3d_maze_highscore') || '0', 10);

    // ダメージ無敵時間
    this.damageCooldown = 0;
    this.damageCooldownMax = 0.8; // 0.8秒間無敵

    // 当たり判定用の Box3 境界ボックス（一時計算用）
    this.boundingBox = new THREE.Box3();

    // 銃の3Dメッシュ構築
    this.initGunMesh();

    // ナイフの3Dメッシュ構築
    this.initKnifeMesh();

    // 武器表示の更新
    this.updateWeaponVisibility();

    // カメラ位置をプレイヤーの目の高さに初期同期
    this.updateCameraPosition();

    // HUDの初期更新
    this.updateHUD();
  }

  /**
   * 画面内の3Dナイフメッシュを初期化（カメラの右下に固定配置）
   */
  initKnifeMesh() {
    this.knifeGroup = new THREE.Group();

    // 1. 刃 (Blade)
    const bladeGeo = new THREE.BoxGeometry(0.015, 0.05, 0.25);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xcccccc,
      metalness: 0.9,
      roughness: 0.1
    });
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0, 0, -0.15);
    blade.castShadow = true;
    this.knifeGroup.add(blade);

    // 2. ガード（鍔）
    const guardGeo = new THREE.BoxGeometry(0.02, 0.08, 0.015);
    const guardMat = new THREE.MeshStandardMaterial({
      color: 0x444444,
      metalness: 0.8,
      roughness: 0.2
    });
    const guard = new THREE.Mesh(guardGeo, guardMat);
    guard.position.set(0, 0, -0.025);
    this.knifeGroup.add(guard);

    // 3. 柄 (Handle)
    const handleGeo = new THREE.BoxGeometry(0.02, 0.03, 0.1);
    const handleMat = new THREE.MeshStandardMaterial({
      color: 0x452a10, // ダークブラウン
      roughness: 0.8
    });
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.position.set(0, 0, 0.03);
    handle.castShadow = true;
    this.knifeGroup.add(handle);

    // カメラの右下前方にナイフを配置
    this.knifeGroup.position.set(0.16, -0.16, -0.25);
    // 少し刃先を斜めに傾けて構える
    this.knifeGroup.rotation.set(-0.2, 0.2, -0.2);

    this.camera.add(this.knifeGroup);
    this.knifeGroup.visible = true;
  }

  /**
   * 装備中の武器の表示・非表示を弾数や獲得状況により切り替える
   */
  updateWeaponVisibility() {
    if (this.hasGun && this.ammo > 0) {
      this.gunGroup.visible = true;
      this.knifeGroup.visible = false;
    } else {
      this.gunGroup.visible = false;
      this.knifeGroup.visible = true;
    }
  }

  /**
   * 画面内の3D銃メッシュを初期化（カメラの右下に固定配置）
   */
  initGunMesh() {
    // 銃のグループ（カメラの子要素にする）
    this.gunGroup = new THREE.Group();

    // 銃身 (Barrel)
    const barrelGeo = new THREE.BoxGeometry(0.06, 0.06, 0.4);
    const gunMat = new THREE.MeshStandardMaterial({ 
      color: 0x27272a, 
      metalness: 0.8, 
      roughness: 0.2 
    });
    const barrel = new THREE.Mesh(barrelGeo, gunMat);
    barrel.position.set(0, 0, -0.2);
    barrel.castShadow = true;
    this.gunGroup.add(barrel);

    // グリップ (Grip)
    const gripGeo = new THREE.BoxGeometry(0.05, 0.14, 0.06);
    const grip = new THREE.Mesh(gripGeo, gunMat);
    grip.position.set(0, -0.08, -0.05);
    grip.rotation.x = Math.PI / 6; // 少し傾ける
    grip.castShadow = true;
    this.gunGroup.add(grip);

    // マズルフラッシュ用の光源と球体（最初は非表示）
    const flashGeo = new THREE.SphereGeometry(0.04, 8, 8);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffaa44 });
    this.flashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.flashMesh.position.set(0, 0, -0.42);
    this.flashMesh.visible = false;
    this.gunGroup.add(this.flashMesh);

    this.flashLight = new THREE.PointLight(0xffaa44, 5, 3);
    this.flashLight.position.copy(this.flashMesh.position);
    this.flashLight.visible = false;
    this.gunGroup.add(this.flashLight);

    // カメラの右下前方に銃を配置
    this.gunGroup.position.set(0.18, -0.18, -0.3);
    
    // カメラの子供として銃を追加することで、カメラの回転に追従する
    this.camera.add(this.gunGroup);

    // 最初は銃を持っていないため非表示
    this.gunGroup.visible = false;
  }

  /**
   * プレイヤーの現在位置から境界ボックスを更新する
   * @param {THREE.Vector3} pos 基準とするプレイヤーの位置（足元）
   * @returns {THREE.Box3}
   */
  getBoundingBox(pos) {
    // プレイヤーを足元から身長分の高さがある箱として定義
    return this.boundingBox.set(
      new THREE.Vector3(pos.x - this.radius, pos.y, pos.z - this.radius),
      new THREE.Vector3(pos.x + this.radius, pos.y + this.height, pos.z + this.radius)
    );
  }

  /**
   * カメラの位置をプレイヤーの目の高さに同期させる
   */
  updateCameraPosition() {
    this.camera.position.set(
      this.position.x,
      this.position.y + this.eyeHeight,
      this.position.z
    );
  }

  /**
   * ステータスの変更を HTML の HUD 要素に同期
   */
  updateHUD() {
    // HPバーの更新
    const hpPercent = Math.max(0, (this.hp / this.maxHp) * 100);
    const hpBar = document.getElementById('hp-bar');
    const hpText = document.getElementById('hp-text');
    if (hpBar) {
      hpBar.style.width = `${hpPercent}%`;
      // HPが低くなったらバーの色を赤っぽく
      if (hpPercent < 30) {
        hpBar.style.background = 'linear-gradient(90deg, #ef4444, #b91c1c)';
      } else {
        hpBar.style.background = 'linear-gradient(90deg, #10b981, #059669)';
      }
    }
    if (hpText) hpText.textContent = `${Math.ceil(this.hp)} / ${this.maxHp}`;

    // 武器表示の同期も行う
    this.updateWeaponVisibility();

    // 武器情報
    const weaponName = document.getElementById('weapon-name');
    const hudAmmo = document.getElementById('hud-ammo');
    const isUsingPistol = this.hasGun && this.ammo > 0;
    if (weaponName) {
      weaponName.textContent = isUsingPistol ? 'TACTICAL PISTOL' : 'SURVIVAL KNIFE';
    }
    if (hudAmmo) {
      hudAmmo.textContent = isUsingPistol ? this.ammo : '∞';
    }

    // 鍵インジケータ
    const keyInd = document.getElementById('key-indicator');
    const keyText = document.getElementById('key-text');
    if (keyInd && keyText) {
      if (this.hasKey) {
        keyInd.className = 'key-indicator unlocked';
        keyText.textContent = 'GATE KEY ACQUIRED';
      } else {
        keyInd.className = 'key-indicator locked';
        keyText.textContent = 'GATE KEY REQUIRED';
      }
    }

    // スコアとハイスコアのパディング表示 (00120 など)
    const scoreText = document.getElementById('hud-score');
    const highscoreText = document.getElementById('hud-highscore');
    if (scoreText) scoreText.textContent = String(this.score).padStart(5, '0');
    if (highscoreText) highscoreText.textContent = String(this.highScore).padStart(5, '0');

    // ポーズ(一時停止)メニュー用のステータスも連動
    const sHp = document.getElementById('status-hp');
    const sWeapon = document.getElementById('status-weapon');
    const sAmmo = document.getElementById('status-ammo');
    const sKey = document.getElementById('status-key');
    const sScore = document.getElementById('status-score');
    const sHighScore = document.getElementById('status-highscore');

    if (sHp) sHp.textContent = `${Math.ceil(this.hp)} / ${this.maxHp}`;
    if (sWeapon) sWeapon.textContent = isUsingPistol ? 'TACTICAL PISTOL' : 'SURVIVAL KNIFE';
    if (sAmmo) sAmmo.textContent = isUsingPistol ? this.ammo : '∞';
    if (sKey) {
      sKey.textContent = this.hasKey ? 'YES' : 'NO';
      sKey.className = this.hasKey ? 'status-value text-green-400' : 'status-value text-gray-400';
    }
    if (sScore) sScore.textContent = this.score;
    if (sHighScore) sHighScore.textContent = this.highScore;
  }

  /**
   * メッセージを画面中央にポップアップ表示する
   * @param {string} text 
   * @param {string} colorClass 
   */
  showMessage(text, colorClass = 'text-indigo-400') {
    const msg = document.getElementById('game-message');
    if (!msg) return;

    msg.textContent = text;
    msg.className = `game-message show ${colorClass}`;
    
    // 既存のタイマーをクリアして、2秒後に非表示にする
    if (this.messageTimeout) clearTimeout(this.messageTimeout);
    this.messageTimeout = setTimeout(() => {
      msg.classList.remove('show');
    }, 2000);
  }

  /**
   * 銃を入手する
   */
  getWeapon() {
    this.hasGun = true;
    this.gunGroup.visible = true;
    this.addAmmo(15); // 初期弾薬を付与
    this.showMessage('🔫 PISTOL ACQUIRED! SPACE TO SHOOT.', 'text-green-400');
    this.updateHUD();
  }

  /**
   * 金を入手する
   */
  addGold(amount = 250) {
    this.addScore(amount);
    this.showMessage(`💰 GOLD ACQUIRED! (+${amount} SCORE)`, 'text-yellow-400');
  }

  /**
   * 弾薬を追加
   * @param {number} count 
   */
  addAmmo(count) {
    this.ammo += count;
    this.showMessage(`+${count} AMMO`, 'text-indigo-400');
    this.updateHUD();
  }

  /**
   * スコアを加算、ハイスコア更新
   * @param {number} points 
   */
  addScore(points) {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      localStorage.setItem('3d_maze_highscore', this.highScore);
    }
    this.updateHUD();
  }

  /**
   * 鍵を手に入れる
   */
  getKey() {
    this.hasKey = true;
    this.showMessage('🔑 GATE KEY ACQUIRED! ESCAPE GATE UNLOCKED.', 'text-yellow-400');
    this.updateHUD();
  }

  /**
   * ダメージを受ける
   * @param {number} amount 
   */
  takeDamage(amount) {
    if (this.damageCooldown > 0 || this.hp <= 0) return;

    this.hp -= amount;
    this.damageCooldown = this.damageCooldownMax;
    this.showMessage(`💥 DAMAGE RECEIVED! (-${amount} HP)`, 'text-red-400');
    this.updateHUD();

    // 被弾フラッシュ：画面を一瞬赤くするエフェクト（CSSなどの変化でも可。簡易的にHUDを振動/赤くする）
    const hud = document.getElementById('hud');
    if (hud) {
      hud.style.boxShadow = 'inset 0 0 50px rgba(239, 68, 68, 0.6)';
      setTimeout(() => {
        hud.style.boxShadow = 'none';
      }, 200);
    }
  }

  /**
   * HP回復
   * @param {number} amount 
   */
  heal(amount) {
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.showMessage(`❤️ RECOVERED! (+${amount} HP)`, 'text-green-400');
    this.updateHUD();
  }

  /**
   * ナイフ近接攻撃処理
   * @param {Array<Enemy>} enemies 敵のリスト
   */
  knifeAttack(enemies) {
    // 1. ナイフの突き・切りアクション演出
    this.knifeGroup.position.set(0.16, -0.16, -0.38); // 前方に突く
    this.knifeGroup.rotation.set(-0.5, 0.4, -0.4); // 角度を鋭く

    setTimeout(() => {
      this.knifeGroup.position.set(0.16, -0.16, -0.25); // 構え位置に戻す
      this.knifeGroup.rotation.set(-0.2, 0.2, -0.2);
    }, 150);

    // 2. カメラの正面から射程1.8mの範囲でレイキャストを飛ばす
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    raycaster.far = 1.8; // 近接攻撃の射程

    const hits = raycaster.intersectObjects(this.scene.children, true);

    if (hits.length > 0) {
      const hitObject = hits[0].object;
      let current = hitObject;
      let hitEnemy = null;

      while (current) {
        if (current.userData && current.userData.owner) {
          hitEnemy = current.userData.owner;
          break;
        }
        current = current.parent;
      }

      if (hitEnemy && typeof hitEnemy.takeDamage === 'function') {
        hitEnemy.takeDamage(34); // ナイフダメージは34 (3回で倒せる)
        this.addScore(15); // スコア+15
        this.showMessage('⚔️ KNIFE SLASH! (-34 HP)', 'text-green-400');
        return;
      }
    }

    // 空振り時のメッセージ
    this.showMessage('⚔️ SWING!', 'text-gray-400');
  }

  /**
   * 射撃 / 攻撃処理（スペースキー等で呼び出し）
   * @param {World} world マップデータ
   * @param {Array<Enemy>} enemies 敵のリスト
   */
  shoot(world, enemies) {
    // 銃がない、または弾切れの場合はナイフ攻撃に自動切り替え
    if (!this.hasGun || this.ammo <= 0) {
      this.knifeAttack(enemies);
      return;
    }

    // 照準アシスト (Auto-aim)
    if (enemies && enemies.length > 0) {
      let bestEnemy = null;
      let maxDot = -1;
      
      const camDir = new THREE.Vector3();
      this.camera.getWorldDirection(camDir);
      
      for (const enemy of enemies) {
        if (enemy.isDead) continue;
        
        // 敵へのベクトル
        const toEnemy = new THREE.Vector3().copy(enemy.position).sub(this.camera.position);
        toEnemy.y += 0.5; // 敵の中心高さに補正
        
        const dist = toEnemy.length();
        if (dist > 15.0) continue; // 射程範囲外
        
        const normToEnemy = toEnemy.clone().normalize();
        const dot = camDir.dot(normToEnemy);
        
        // 視野角約60度 (dot > 0.86) の範囲で最も照準に近い敵
        if (dot > 0.86 && dot > maxDot) {
          maxDot = dot;
          bestEnemy = enemy;
        }
      }
      
      if (bestEnemy) {
        // 敵の方向にカメラを向ける
        const targetPos = new THREE.Vector3().copy(bestEnemy.position);
        targetPos.y += 0.5; // 敵の中心
        this.camera.lookAt(targetPos);
        this.camera.rotation.z = 0; // 傾きを修正
        
        const minPolarAngle = -Math.PI / 2 + 0.05;
        const maxPolarAngle = Math.PI / 2 - 0.05;
        this.camera.rotation.x = Math.max(minPolarAngle, Math.min(maxPolarAngle, this.camera.rotation.x));
      }
    }

    // 弾薬の消費
    this.ammo--;
    this.updateHUD();

    // 1. マズルフラッシュ演出
    this.flashMesh.visible = true;
    this.flashLight.visible = true;
    
    // 銃の反動アニメーション
    this.gunGroup.position.z = -0.24; // 後退
    this.gunGroup.position.y = -0.16; // 跳ね上がり

    setTimeout(() => {
      this.flashMesh.visible = false;
      this.flashLight.visible = false;
      this.gunGroup.position.set(0.18, -0.18, -0.3); // 元に戻す
    }, 80);

    // 2. 弾丸トレースライン（ビームエフェクト）の作成
    const raycaster = new THREE.Raycaster();
    // 画面中央（カメラの向き）から前方へレイを飛ばす
    raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);

    const hitIntersection = raycaster.intersectObjects(this.scene.children, true);
    
    let targetPoint = new THREE.Vector3();
    let hitObject = null;

    if (hitIntersection.length > 0) {
      // 最初の衝突ポイントを取得
      targetPoint.copy(hitIntersection[0].point);
      hitObject = hitIntersection[0].object;
    } else {
      // 何も当たらなかったら、カメラの前方20mの点をターゲットにする
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      targetPoint.copy(this.camera.position).addScaledVector(dir, 20);
    }

    // ビームラインの描画
    // 銃の銃口位置を計算
    const muzzlePos = new THREE.Vector3();
    this.flashMesh.getWorldPosition(muzzlePos);

    const points = [muzzlePos, targetPoint];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
    const lineMat = new THREE.LineBasicMaterial({ 
      color: 0xffaa44, 
      transparent: true, 
      opacity: 0.8 
    });
    const laserLine = new THREE.Line(lineGeo, lineMat);
    this.scene.add(laserLine);

    // 0.05秒後にビームを消す
    setTimeout(() => {
      this.scene.remove(laserLine);
      lineGeo.dispose();
      lineMat.dispose();
    }, 50);

    // 3. 敵へのヒット判定
    // 敵メッシュと親子関係を考慮して検索
    if (hitObject) {
      // 親オブジェクトをさかのぼって、敵インスタンスの uuid と一致するものを探す
      let current = hitObject;
      let hitEnemy = null;

      while (current) {
        if (current.userData && current.userData.owner) {
          hitEnemy = current.userData.owner;
          break;
        }
        current = current.parent;
      }

      if (hitEnemy && typeof hitEnemy.takeDamage === 'function') {
        // 敵にダメージを与える
        hitEnemy.takeDamage(100); // 1発100ダメージ (1回で倒せる)
        this.addScore(10); // ヒットで10点
      }
    }
  }

  /**
   * 毎フレームのプレイヤー状態アップデート
   * @param {number} deltaTime 前フレームからの経過時間（秒）
   * @param {Controls} controls キー入力管理インスタンス
   * @param {World} world 衝突判定用のマップデータを持つインスタンス
   */
  update(deltaTime, controls, world) {
    // 経過時間が極端に大きい場合（タブがバックグラウンドにいた後など）は、挙動が破綻しないようにクランプ
    const dt = Math.min(deltaTime, 0.1);

    // 無敵時間の消化
    if (this.damageCooldown > 0) {
      this.damageCooldown -= dt;
    }

    // キーボード入力による視点移動（カメラ回転）
    const rotationSpeed = 2.0; // 1秒あたりの回転角（ラジアン）
    if (controls.keys.lookLeft) {
      this.camera.rotation.y += rotationSpeed * dt;
    }
    if (controls.keys.lookRight) {
      this.camera.rotation.y -= rotationSpeed * dt;
    }
    if (controls.keys.lookUp) {
      this.camera.rotation.x += rotationSpeed * dt;
    }
    if (controls.keys.lookDown) {
      this.camera.rotation.x -= rotationSpeed * dt;
    }

    // 上下の回転角度を制限（真上・真下を向けないようにする、ジンバルロック回避）
    const minPolarAngle = -Math.PI / 2 + 0.05; // 約-87度
    const maxPolarAngle = Math.PI / 2 - 0.05;  // 約87度
    this.camera.rotation.x = Math.max(minPolarAngle, Math.min(maxPolarAngle, this.camera.rotation.x));

    // 1. カメラの向きから前後左右のベクトルを算出
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    forward.y = 0; // 高低差を排除して水平方向に限定
    forward.normalize();

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    right.y = 0;
    right.normalize();

    // 2. キー入力による移動方向の算出
    const moveDirection = new THREE.Vector3();

    if (controls.keys.forward) moveDirection.add(forward);
    if (controls.keys.backward) moveDirection.sub(forward);
    if (controls.keys.right) moveDirection.add(right);
    if (controls.keys.left) moveDirection.sub(right);

    moveDirection.normalize(); // 斜め移動で速くならないように正規化

    // 3. 速度の計算（摩擦と加速）
    // 横方向 (XZ平面) のダンピング（摩擦）を適用
    this.velocity.x -= this.velocity.x * this.friction * dt;
    this.velocity.z -= this.velocity.z * this.friction * dt;

    // 現在の移動速度（シフトダッシュ時は 1.5 倍）
    const speed = controls.keys.dash ? this.normalSpeed * 1.5 : this.normalSpeed;

    // キー入力方向へ加速
    if (moveDirection.lengthSq() > 0) {
      this.velocity.addScaledVector(moveDirection, speed * this.friction * dt);
    }

    // 4. 重力の適用
    this.velocity.y -= this.gravity * dt;

    // 5. 衝突判定とスライディング移動
    // 次フレームで移動する予定の座標（まずはXZのみ）
    const nextX = this.position.x + this.velocity.x * dt;
    const nextZ = this.position.z + this.velocity.z * dt;
    const nextY = this.position.y + this.velocity.y * dt;

    // --- X 軸方向の衝突判定 ---
    const testPosX = this.position.clone();
    testPosX.x = nextX;
    let boxX = this.getBoundingBox(testPosX);
    if (!world.checkCollision(boxX)) {
      // 衝突しなければ移動を適用
      this.position.x = nextX;
    } else {
      // 衝突した場合はX方向の速度を 0 に
      this.velocity.x = 0;
    }

    // --- Z 軸方向の衝突判定 ---
    const testPosZ = this.position.clone();
    testPosZ.z = nextZ;
    let boxZ = this.getBoundingBox(testPosZ);
    if (!world.checkCollision(boxZ)) {
      // 衝突しなければ移動を適用
      this.position.z = nextZ;
    } else {
      // 衝突した場合はZ方向の速度を 0 に
      this.velocity.z = 0;
    }

    // --- Y 軸方向（上下・重力）の衝突判定と接地処理 ---
    const testPosY = this.position.clone();
    testPosY.y = nextY;
    let boxY = this.getBoundingBox(testPosY);

    if (nextY <= 0) {
      // 地面 (Y = 0) より下には落ちない
      this.position.y = 0;
      this.velocity.y = 0;
      this.onGround = true;
    } else if (world.checkCollision(boxY)) {
      // 壁の上などに乗った場合、または天井にぶつかった場合
      if (this.velocity.y < 0) {
        // 下降中にぶつかった場合は「着地」とする
        this.velocity.y = 0;
        this.onGround = true;
      } else {
        // 上昇中にぶつかった場合（天井衝突）
        this.velocity.y = 0;
      }
    } else {
      // 空中にいる場合
      this.position.y = nextY;
      this.onGround = false;
    }

    // 6. カメラ位置を更新
    this.updateCameraPosition();
  }
}
