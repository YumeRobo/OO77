/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'https://unpkg.com/three@0.128.0/build/three.module.js';

/**
 * 宝箱 (Treasure Chest) クラス
 */
export class Treasure {
  /**
   * @param {THREE.Scene} scene シーン
   * @param {THREE.Vector3} position 配置位置
   * @param {string} itemType 'gun' | 'ammo' | 'key' | 'hp'
   */
  constructor(scene, position, itemType) {
    this.scene = scene;
    this.position = position.clone();
    this.itemType = itemType; // 'gun', 'ammo', 'key', 'hp'
    this.isOpen = false;
    this.isPickedUp = false;

    // 開けるアニメーションパラメータ
    this.lidRotation = 0;
    this.floatTimer = 0;

    this.build();
  }

  /**
   * 宝箱の3Dメッシュを構築
   */
  build() {
    this.group = new THREE.Group();
    this.group.position.copy(this.position);

    // 宝箱の底箱 (Base)
    const baseGeo = new THREE.BoxGeometry(0.8, 0.4, 0.6);
    // 木箱のような茶色
    const baseMat = new THREE.MeshStandardMaterial({ 
      color: 0x7c2d12, // 深い茶色
      roughness: 0.8, 
      metalness: 0.1 
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 0.2;
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    // 金の装飾バンド
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0xeab308, // 黄色/金
      roughness: 0.3,
      metalness: 0.9
    });
    const trim1Geo = new THREE.BoxGeometry(0.1, 0.42, 0.62);
    const trim1 = new THREE.Mesh(trim1Geo, metalMat);
    trim1.position.set(-0.25, 0.2, 0);
    this.group.add(trim1);

    const trim2 = new THREE.Mesh(trim1Geo, metalMat);
    trim2.position.set(0.25, 0.2, 0);
    this.group.add(trim2);

    // 宝箱の蓋 (Lid) - 回転のピボットを作成
    this.lidPivot = new THREE.Group();
    this.lidPivot.position.set(0, 0.4, -0.3); // 蓋の回転軸を背面に配置
    
    // 蓋本体
    const lidGeo = new THREE.BoxGeometry(0.8, 0.2, 0.6);
    const lid = new THREE.Mesh(lidGeo, baseMat);
    lid.position.set(0, 0.1, 0.3); // ピボットから前方にオフセット
    lid.castShadow = true;
    this.lidPivot.add(lid);

    // 蓋の金属装飾バンド
    const lidTrimGeo = new THREE.BoxGeometry(0.1, 0.22, 0.62);
    const lidTrim1 = new THREE.Mesh(lidTrimGeo, metalMat);
    lidTrim1.position.set(-0.25, 0.1, 0.3);
    this.lidPivot.add(lidTrim1);

    const lidTrim2 = new THREE.Mesh(lidTrimGeo, metalMat);
    lidTrim2.position.set(0.25, 0.1, 0.3);
    this.lidPivot.add(lidTrim2);

    this.group.add(this.lidPivot);

    // 宝箱から中身が浮き出るためのプレースホルダー（最初は非表示）
    this.initItemVisual();

    this.scene.add(this.group);
  }

  /**
   * 中から出現するアイテムの3D表示を作成
   */
  initItemVisual() {
    this.itemGroup = new THREE.Group();
    this.itemGroup.position.set(0, 0.4, 0);
    this.itemGroup.visible = false;

    let itemMesh;
    if (this.itemType === 'key') {
      // 鍵：金色のリングと細長いプレート
      const ringGeo = new THREE.TorusGeometry(0.1, 0.03, 8, 24);
      const ringMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.9, roughness: 0.2 });
      itemMesh = new THREE.Mesh(ringGeo, ringMat);
      
      const shaftGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.2);
      const shaft = new THREE.Mesh(shaftGeo, ringMat);
      shaft.position.y = -0.15;
      itemMesh.add(shaft);
    } else if (this.itemType === 'gun') {
      // ミニチュア銃：グレーのボックス
      const gunGeo = new THREE.BoxGeometry(0.08, 0.12, 0.3);
      const gunMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.8, roughness: 0.3 });
      itemMesh = new THREE.Mesh(gunGeo, gunMat);
    } else if (this.itemType === 'hp') {
      // HP回復薬ポーションボトル
      itemMesh = new THREE.Group();
      
      // 1. ボトル本体（フラスコ風シリンダー）
      const bottleGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.16, 12);
      const bottleMat = new THREE.MeshStandardMaterial({ 
        color: 0xef4444, // 赤い液体
        roughness: 0.2,
        metalness: 0.1,
        transparent: true,
        opacity: 0.9
      });
      const bottle = new THREE.Mesh(bottleGeo, bottleMat);
      bottle.position.y = 0.05;
      itemMesh.add(bottle);

      // 2. ボトルの首
      const neckGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8);
      const neckMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0, // ガラス風
        roughness: 0.1,
        metalness: 0.9,
        transparent: true,
        opacity: 0.6
      });
      const neck = new THREE.Mesh(neckGeo, neckMat);
      neck.position.y = 0.14;
      itemMesh.add(neck);

      // 3. コルク栓（茶色）
      const capGeo = new THREE.CylinderGeometry(0.035, 0.025, 0.03, 8);
      const capMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.9 });
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.17;
      itemMesh.add(cap);
    } else if (this.itemType === 'gold') {
      // 金塊 (Gold Bars)：小さなゴールドインゴットをピラミッド風に配置
      itemMesh = new THREE.Group();
      const goldGeo = new THREE.BoxGeometry(0.18, 0.07, 0.1);
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.95, roughness: 0.15 });
      
      // 1本目
      const bar1 = new THREE.Mesh(goldGeo, goldMat);
      bar1.position.set(-0.06, 0, 0);
      itemMesh.add(bar1);
      
      // 2本目
      const bar2 = new THREE.Mesh(goldGeo, goldMat);
      bar2.position.set(0.06, 0, 0);
      itemMesh.add(bar2);

      // 3本目（上に載せる）
      const bar3 = new THREE.Mesh(goldGeo, goldMat);
      bar3.position.set(0, 0.06, 0);
      itemMesh.add(bar3);
    } else {
      // 弾薬 (ammo)：ネオンの細長いボックス
      const ammoGeo = new THREE.BoxGeometry(0.15, 0.1, 0.15);
      const ammoMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, metalness: 0.5 });
      itemMesh = new THREE.Mesh(ammoGeo, ammoMat);
    }

    this.itemGroup.add(itemMesh);

    // アイテムのネオン発光
    const colors = { key: 0xeab308, gun: 0xffffff, hp: 0xef4444, ammo: 0x6366f1, gold: 0xffd700 };
    this.itemLight = new THREE.PointLight(colors[this.itemType], 2, 2);
    this.itemGroup.add(this.itemLight);

    this.group.add(this.itemGroup);
  }

  /**
   * 宝箱を開ける
   * @param {Player} player 
   */
  open(player) {
    if (this.isOpen) return;
    this.isOpen = true;
    this.itemGroup.visible = true;

    // プレイヤーにアイテムを与える
    setTimeout(() => {
      this.collect(player);
    }, 1200); // 1.2秒間浮遊したあと獲得
  }

  /**
   * 浮いたアイテムを回収
   */
  collect(player) {
    if (this.isPickedUp) return;
    this.isPickedUp = true;

    // フェードアウト
    this.itemGroup.visible = false;

    // プレイヤーに効果適用
    if (this.itemType === 'key') {
      player.getKey();
      if (typeof player.showMessage === 'function') {
        player.showMessage('🔑 ゲートキーを獲得した！', 'text-yellow-400 font-bold');
      }
    } else if (this.itemType === 'gun') {
      player.getWeapon();
      if (typeof player.showMessage === 'function') {
        player.showMessage('🔫 特殊銃を獲得した！', 'text-indigo-400 font-bold');
      }
    } else if (this.itemType === 'hp') {
      player.heal(40); // 40ポイント回復
      player.addScore(50);
      if (typeof player.showMessage === 'function') {
        player.showMessage('🧪 HP回復薬を獲得！ (+40 HP)', 'text-emerald-400 font-bold');
      }
    } else if (this.itemType === 'ammo') {
      player.addAmmo(12); // 12発追加
      player.addScore(30);
      if (typeof player.showMessage === 'function') {
        player.showMessage('⚡ 弾薬を獲得！ (+12 AMMO)', 'text-indigo-300 font-bold');
      }
    } else if (this.itemType === 'gold') {
      player.addGold(300); // 300点加算
      if (typeof player.showMessage === 'function') {
        player.showMessage('💰 金塊を獲得！ (+300 SCORE)', 'text-amber-400 font-bold');
      }
    }
  }

  /**
   * 毎フレームの更新 (アニメーション)
   */
  update(deltaTime, player) {
    // 1. プレイヤーが近づいた時に自動で開く（距離 1.8m 以下）
    if (!this.isOpen) {
      const dist = this.position.distanceTo(player.position);
      if (dist < 1.8) {
        this.open(player);
      }
    }

    // 2. 蓋を開く回転アニメーション
    if (this.isOpen && this.lidRotation < Math.PI / 2.2) {
      this.lidRotation += deltaTime * 2.5; // 開く速度
      this.lidPivot.rotation.x = -this.lidRotation;
    }

    // 3. アイテム浮上＆回転アニメーション
    if (this.isOpen && !this.isPickedUp) {
      this.floatTimer += deltaTime * 3.0;
      // アイテムの位置を浮かせる
      this.itemGroup.position.y = 0.4 + Math.sin(this.floatTimer) * 0.12 + (this.floatTimer * 0.05);
      // アイテムを自転させる
      this.itemGroup.rotation.y += deltaTime * 2.0;
    }
  }

  /**
   * シーンから削除
   */
  destroy() {
    this.scene.remove(this.group);
  }
}

/**
 * 脱出ゲート (Escape Goal) クラス
 */
export class Goal {
  constructor(scene, position) {
    this.scene = scene;
    this.position = position.clone();
    this.isTriggered = false;

    this.build();
  }

  build() {
    this.group = new THREE.Group();
    this.group.position.copy(this.position);

    // 地面のネオンサークル
    const ringGeo = new THREE.RingGeometry(0.7, 0.8, 32);
    const ringMat = new THREE.MeshBasicMaterial({ 
      color: 0x10b981, // 緑
      side: THREE.DoubleSide 
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    this.group.add(ring);

    // 半透明の脱出ビーム (シリンダー)
    const beamGeo = new THREE.CylinderGeometry(0.7, 0.7, 4, 32, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide
    });
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.position.y = 2; // 地面から浮かせる
    this.group.add(this.beam);

    // 天井への光輪
    const topRing = new THREE.Mesh(ringGeo, ringMat);
    topRing.rotation.x = Math.PI / 2;
    topRing.position.y = 4;
    this.group.add(topRing);

    // ポイントライト
    this.light = new THREE.PointLight(0x10b981, 3, 5);
    this.light.position.y = 1.5;
    this.group.add(this.light);

    this.scene.add(this.group);
  }

  /**
   * 毎フレームの更新 (ビームの呼吸エフェクト)
   */
  update(deltaTime, player, onGoalReached) {
    if (this.isTriggered) return;

    // ビームを脈動＆回転させる
    const time = Date.now() * 0.002;
    this.beam.scale.x = 1.0 + Math.sin(time) * 0.05;
    this.beam.scale.z = 1.0 + Math.sin(time) * 0.05;
    this.beam.rotation.y += deltaTime * 0.5;

    // プレイヤーがゲートに入ったか（距離 1.0m 以下）
    const dist = new THREE.Vector2(this.position.x, this.position.z)
      .distanceTo(new THREE.Vector2(player.position.x, player.position.z));
    
    // 高低差の確認も含む
    if (dist < 1.0 && Math.abs(player.position.y - this.position.y) < 2.0) {
      if (player.hasKey) {
        this.isTriggered = true;
        this.light.color.setHex(0xeab308); // ゴール時に色を変える
        this.light.intensity = 8;
        onGoalReached();
      } else {
        // 鍵がない場合は警告メッセージ
        player.showMessage('🔑 GATE KEY IS REQUIRED TO ESCAPE!', 'text-red-400');
      }
    }
  }

  destroy() {
    this.scene.remove(this.group);
  }
}

/**
 * 敵 (Enemy/Drone) クラス
 */
export class Enemy {
  /**
   * @param {THREE.Scene} scene シーン
   * @param {THREE.Vector3} position 初期位置
   * @param {World} world 衝突判定用のワールドデータ
   */
  constructor(scene, position, world) {
    this.scene = scene;
    this.world = world;
    this.position = position.clone();
    this.velocity = new THREE.Vector3();

    this.hp = 100;
    this.maxHp = 100;
    this.isDead = false;

    // AIステート: 'patrol'（巡回） | 'chase'（プレイヤー追跡）
    this.state = 'patrol';

    // 巡回用の目標位置
    this.patrolTarget = this.position.clone();
    this.patrolTimer = 0;

    // 能力値
    this.patrolSpeed = 0.8;
    this.chaseSpeed = 1.6;
    this.detectRange = 7.0; // 探知範囲 7m
    this.attackRange = 1.2; // 攻撃範囲 1.2m
    this.attackCooldown = 0;
    this.attackDamage = 20;

    this.build();
  }

  build() {
    this.group = new THREE.Group();
    this.group.position.copy(this.position);

    // 1. 中央コア (眼・センサー)
    const coreGeo = new THREE.SphereGeometry(0.3, 16, 16);
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0x3f3f46, // ダークグレー
      roughness: 0.3,
      metalness: 0.8
    });
    const core = new THREE.Mesh(coreGeo, this.coreMat);
    core.castShadow = true;
    this.group.add(core);

    // 2. モノアイ（インジケータ光・警戒状態によって色が変わる）
    const eyeGeo = new THREE.SphereGeometry(0.08, 8, 8);
    // 初期状態は青（パトロール）
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
    eye.position.set(0, 0, -0.28); // 正面に配置
    this.group.add(eye);

    // 3. ホバー用のアウターリング
    const ringGeo = new THREE.TorusGeometry(0.42, 0.05, 8, 24);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      metalness: 0.9,
      roughness: 0.1
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    this.group.add(ring);

    // 4. 赤く光るアンテナ/ネオンバー
    const glowGeo = new THREE.BoxGeometry(0.04, 0.2, 0.04);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    this.leftAntenna = new THREE.Mesh(glowGeo, glowMat);
    this.leftAntenna.position.set(-0.35, 0.15, 0);
    this.group.add(this.leftAntenna);

    this.rightAntenna = this.leftAntenna.clone();
    this.rightAntenna.position.set(0.35, 0.15, 0);
    this.group.add(this.rightAntenna);

    // ユーザー判定用メタデータを追加（Raycastのヒット時にクラスを参照するため）
    // THREE.Mesh自身に owner 参照を登録
    core.userData = { owner: this };
    eye.userData = { owner: this };
    ring.userData = { owner: this };

    this.scene.add(this.group);
  }

  /**
   * ダメージを受ける
   * @param {number} amount 
   */
  takeDamage(amount) {
    if (this.isDead) return;

    this.hp -= amount;
    // 被弾時は強制的にプレイヤー追跡状態に移行
    this.state = 'chase';
    this.eyeMat.color.setHex(0xef4444); // 赤（激怒/追跡）
    
    // 被弾エフェクト：一瞬色を白くする
    this.coreMat.color.setHex(0xffffff);
    setTimeout(() => {
      if (!this.isDead) this.coreMat.color.setHex(0x3f3f46);
    }, 100);

    if (this.hp <= 0) {
      this.die();
    }
  }

  /**
   * 敵の死亡処理
   */
  die() {
    this.isDead = true;
    this.eyeMat.color.setHex(0x000000); // 消灯

    // 死亡消滅アニメーション（爆発や縮小）
    // メインループで isDead === true の敵をシーンから消去・ドロップ判定します
  }

  /**
   * 巡回先のランダムな新しいポイントを決める
   */
  chooseNewPatrolTarget() {
    // 迷路の通路からランダム（現在地の周辺 XZ ±5m 内で、壁に衝突しない点）
    const angle = Math.random() * Math.PI * 2;
    const dist = 2 + Math.random() * 4;
    
    const targetX = this.position.x + Math.cos(angle) * dist;
    const targetZ = this.position.z + Math.sin(angle) * dist;
    
    // その位置が衝突するかどうか簡易チェック
    const testPos = new THREE.Vector3(targetX, this.position.y, targetZ);
    const box = new THREE.Box3().setFromCenterAndSize(testPos, new THREE.Vector3(0.6, 0.6, 0.6));
    
    if (!this.world.checkCollision(box)) {
      this.patrolTarget.set(targetX, this.position.y, targetZ);
    }
    this.patrolTimer = 2 + Math.random() * 3; // 2〜5秒ごとに再設定
  }

  /**
   * 毎フレームのAI更新
   */
  update(deltaTime, player) {
    if (this.isDead) {
      // 死亡時の縮小アニメーション
      if (this.group.scale.x > 0.05) {
        this.group.scale.subScalar(deltaTime * 4.0);
        this.group.rotation.y += deltaTime * 10;
        this.group.position.y -= deltaTime * 1;
      }
      return;
    }

    const dt = Math.min(deltaTime, 0.1);

    // 攻撃クールダウンの消化
    if (this.attackCooldown > 0) {
      this.attackCooldown -= dt;
    }

    // ホバーの上下浮遊エフェクト (サイン波)
    const hoverOffset = Math.sin(Date.now() * 0.005) * 0.1;
    this.group.position.y = 0.8 + hoverOffset; // 地面から約 0.8m の高さにホバー

    // プレイヤーへの距離を測定
    const distToPlayer = this.position.distanceTo(player.position);

    // AIステートマシンの遷移
    if (this.state === 'patrol') {
      // プレイヤーが探知範囲内に入ったら追跡に切り替え
      if (distToPlayer < this.detectRange) {
        this.state = 'chase';
        this.eyeMat.color.setHex(0xef4444); // 赤（警告）
        player.showMessage('⚠️ WARNING: SECURITY DRONE DETECTED YOU!', 'text-red-400');
      } else {
        // パトロール移動
        this.patrolTimer -= dt;
        if (this.patrolTimer <= 0) {
          this.chooseNewPatrolTarget();
        }

        // パトロールターゲットへの移動ベクトル
        const dir = new THREE.Vector3().subVectors(this.patrolTarget, this.position);
        dir.y = 0; // 高低はホバーが制御
        
        if (dir.length() > 0.1) {
          dir.normalize();
          this.velocity.copy(dir).multiplyScalar(this.patrolSpeed);
          
          // 向きを進行方向に向ける
          const targetAngle = Math.atan2(dir.x, dir.z);
          this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetAngle + Math.PI, 0.1);
        } else {
          this.velocity.set(0, 0, 0);
        }
      }
    } else if (this.state === 'chase') {
      // プレイヤーが著しく離れたら見失う（距離が 12m 以上）
      if (distToPlayer > 12.0) {
        this.state = 'patrol';
        this.eyeMat.color.setHex(0x3b82f6); // 青（通常）
        this.chooseNewPatrolTarget();
      } else {
        // プレイヤーへの直接移動ベクトル
        const dir = new THREE.Vector3().subVectors(player.position, this.position);
        dir.y = 0;
        
        if (dir.length() > 0.1) {
          dir.normalize();
          this.velocity.copy(dir).multiplyScalar(this.chaseSpeed);
          
          // プレイヤーの方向を向く
          const targetAngle = Math.atan2(dir.x, dir.z);
          this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetAngle + Math.PI, 0.15);
        }

        // プレイヤーを攻撃（攻撃範囲内に入っていて、かつクールダウンなし）
        if (distToPlayer <= this.attackRange && this.attackCooldown <= 0) {
          player.takeDamage(this.attackDamage);
          this.attackCooldown = 1.5; // 次の攻撃まで1.5秒

          // 突撃攻撃アニメーション（一瞬前に乗り出す）
          this.group.position.addScaledVector(this.velocity, 0.1);
        }
      }
    }

    // 物理移動と衝突判定 (XZのみ、壁めり込み防止)
    const nextX = this.position.x + this.velocity.x * dt;
    const nextZ = this.position.z + this.velocity.z * dt;

    // 横幅の当たり判定
    const testPosX = this.position.clone();
    testPosX.x = nextX;
    let boxX = new THREE.Box3().setFromCenterAndSize(testPosX, new THREE.Vector3(0.6, 1.2, 0.6));
    if (!this.world.checkCollision(boxX)) {
      this.position.x = nextX;
    } else {
      this.velocity.x = -this.velocity.x; // 跳ね返る
      if (this.state === 'patrol') this.chooseNewPatrolTarget();
    }

    const testPosZ = this.position.clone();
    testPosZ.z = nextZ;
    let boxZ = new THREE.Box3().setFromCenterAndSize(testPosZ, new THREE.Vector3(0.6, 1.2, 0.6));
    if (!this.world.checkCollision(boxZ)) {
      this.position.z = nextZ;
    } else {
      this.velocity.z = -this.velocity.z;
      if (this.state === 'patrol') this.chooseNewPatrolTarget();
    }

    // グループモデルの座標を同期
    this.group.position.x = this.position.x;
    this.group.position.z = this.position.z;
  }

  destroy() {
    this.scene.remove(this.group);
  }
}
