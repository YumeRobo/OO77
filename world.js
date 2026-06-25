/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'https://unpkg.com/three@0.128.0/build/three.module.js';

/**
 * レベルごとに動的迷路（DFS）を生成し、地面、壁、ライティング、およびエンティティ（敵・宝箱・ゴール）のスポーン地点を管理するクラス
 */
export class World {
  /**
   * @param {THREE.Scene} scene Three.js のシーン
   * @param {number} level 現在のゲームレベル（ステージ面数）
   */
  constructor(scene, level = 1) {
    this.scene = scene;
    this.level = level;

    // 衝突判定用の Box3 境界ボックスの配列
    this.wallBoxes = [];
    this.meshes = []; // シーンから削除するためのメッシュ保持用

    // 迷路のセルサイズ (1マスの幅・奥行き) と壁の高さ
    this.cellSize = 4;
    this.wallHeight = 3.5;

    // レベルに応じて迷路の広さをスケールアップ
    // レベル1: 11x11, レベル2: 15x15, レベル3: 19x19, レベル4: 23x23, レベル5以降: 27x27
    this.rows = Math.min(11 + (level - 1) * 4, 27);
    this.cols = this.rows;

    // 1. 迷路の自動生成
    this.mapData = this.generateMaze(this.rows, this.cols);

    // 2. スタート位置、ゴール位置、エンティティ配置を計算
    this.spawnInfo = this.calculateSpawns();

    // 3. ワールド（地面、壁、光）の生成
    this.build();
  }

  /**
   * 掘削法 (DFS: 深さ優先探索) による確実にクリア可能な迷路生成
   */
  generateMaze(rows, cols) {
    // 全て壁（1）で埋める
    const maze = Array(rows).fill(null).map(() => Array(cols).fill(1));

    const stack = [];
    // スタート地点
    const startR = 1;
    const startC = 1;
    maze[startR][startC] = 0; // 通路
    stack.push([startR, startC]);

    while (stack.length > 0) {
      const [r, c] = stack[stack.length - 1];

      // 2マス先（壁を挟んだ通路候補）の隣接セルを探索
      const neighbors = [];
      const dirs = [
        [-2, 0], // 上
        [2, 0],  // 下
        [0, -2], // 左
        [0, 2]   // 右
      ];

      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;

        // マップの境界をはみ出さない（外周壁を削らない）ように
        if (nr > 0 && nr < rows - 1 && nc > 0 && nc < cols - 1) {
          if (maze[nr][nc] === 1) {
            neighbors.push([nr, nc, dr, dc]);
          }
        }
      }

      if (neighbors.length > 0) {
        // ランダムに候補を選択
        const [nr, nc, dr, dc] = neighbors[Math.floor(Math.random() * neighbors.length)];
        // 間の壁を通路（0）にする
        maze[r + dr / 2][c + dc / 2] = 0;
        // 2マス先を通路（0）にする
        maze[nr][nc] = 0;

        stack.push([nr, nc]);
      } else {
        stack.pop();
      }
    }

    // プレイヤビリティ向上のために、いくつかの壁をランダムで壊してループ（複流通路）を作る
    // これにより完全な一本道にならず、敵から逃げやすくなります
    const loopsToCreate = Math.floor((rows * cols) * 0.03); // マップサイズの3%
    let created = 0;
    for (let attempt = 0; attempt < 100 && created < loopsToCreate; attempt++) {
      const r = 1 + Math.floor(Math.random() * (rows - 2));
      const c = 1 + Math.floor(Math.random() * (cols - 2));
      if (maze[r][c] === 1) {
        // 周囲の通路の接続具合を判定
        let horizontalPass = (maze[r][c-1] === 0 && maze[r][c+1] === 0);
        let verticalPass = (maze[r-1][c] === 0 && maze[r+1][c] === 0);
        // 十字路でなく、水平または垂直のみのバイパスを作る
        if (horizontalPass !== verticalPass) {
          maze[r][c] = 0;
          created++;
        }
      }
    }

    return maze;
  }

  /**
   * スタート地点から最も遠い位置にゴールを配置し、宝箱と敵のスポーン位置を算出
   */
  calculateSpawns() {
    const maze = this.mapData;
    const rStart = 1;
    const cStart = 1;

    // 1. ゴール地点の算出 (スタート地点 (1,1) から最も遠い通路セル)
    let maxDist = -1;
    let rGoal = rStart;
    let cGoal = cStart;

    // 通路の全リスト
    const passages = [];
    // 行き止まり（三方が壁の通路）の全リスト
    const deadEnds = [];

    for (let r = 1; r < this.rows - 1; r++) {
      for (let c = 1; c < this.cols - 1; c++) {
        if (maze[r][c] === 0) {
          passages.push([r, c]);

          // 周囲の壁数を数えて行き止まりを判別
          let wallCount = 0;
          if (maze[r-1][c] === 1) wallCount++;
          if (maze[r+1][c] === 1) wallCount++;
          if (maze[r][c-1] === 1) wallCount++;
          if (maze[r][c+1] === 1) wallCount++;

          if (wallCount >= 3 && !(r === rStart && c === cStart)) {
            deadEnds.push([r, c]);
          }

          // マンハッタン距離で最も離れている点（簡易最奥判定）
          const dist = Math.abs(r - rStart) + Math.abs(c - cStart);
          if (dist > maxDist) {
            maxDist = dist;
            rGoal = r;
            cGoal = c;
          }
        }
      }
    }

    // 2. 宝箱 (Treasure) の配置
    // 行き止まりに最優先で配置。行き止まりが足りない場合は一般通路から選ぶ
    const chestCoords = [];
    const usedCoords = new Set();
    usedCoords.add(`${rStart},${cStart}`); // スタートには置かない
    usedCoords.add(`${rGoal},${cGoal}`);   // ゴールにも置かない

    // 配置数：レベルごとに増量
    const chestCount = Math.min(2 + (this.level - 1), 9);

    // まずは行き止まりから配置
    for (const [r, c] of deadEnds) {
      if (chestCoords.length >= chestCount) break;
      const key = `${r},${c}`;
      if (!usedCoords.has(key)) {
        chestCoords.push([r, c]);
        usedCoords.add(key);
      }
    }

    // 足りなければ一般通路からランダム配置
    while (chestCoords.length < chestCount && passages.length > chestCoords.length + 2) {
      const idx = Math.floor(Math.random() * passages.length);
      const [r, c] = passages[idx];
      const key = `${r},${c}`;
      if (!usedCoords.has(key)) {
        chestCoords.push([r, c]);
        usedCoords.add(key);
      }
    }

    // 宝箱の中身を決定 (必ずどれか1つは鍵、どれか1つは銃、残りは弾薬か回復)
    const treasures = chestCoords.map((coord, index) => {
      let type = 'ammo';
      if (index === 0) {
        type = 'key'; // 最初の1つは必ず鍵
      } else if (index === 1) {
        type = 'gun'; // 2つ目は必ず武器
      } else {
        const rand = Math.random();
        if (rand < 0.3) type = 'ammo';
        else if (rand < 0.6) type = 'hp';
        else if (rand < 0.8) type = 'gold'; // 追加：金塊
        else type = 'gun';
      }
      return { r: coord[0], c: coord[1], type };
    });

    // 3. 敵 (Enemy) の配置
    // スタートから一定距離離れた位置に配置
    const enemyCount = Math.min(2 + (this.level - 1) * 2, 12); // レベルに応じて2ずつ増加、最大12
    const enemies = [];

    // シャッフルした通路から、スタート地点より3セル以上離れた場所を選ぶ
    const validPassagesForEnemies = passages.filter(([r, c]) => {
      const dist = Math.abs(r - rStart) + Math.abs(c - cStart);
      const isNearGoal = (r === rGoal && c === cGoal);
      return dist >= 4 && !isNearGoal;
    });

    // ランダムサンプリング
    const shuffled = [...validPassagesForEnemies].sort(() => 0.5 - Math.random());
    for (let i = 0; i < Math.min(enemyCount, shuffled.length); i++) {
      enemies.push({ r: shuffled[i][0], c: shuffled[i][1] });
    }

    return {
      spawn: this.gridToWorld(rStart, cStart),
      goal: this.gridToWorld(rGoal, cGoal),
      treasures: treasures.map(t => ({ pos: this.gridToWorld(t.r, t.c), type: t.type })),
      enemies: enemies.map(e => this.gridToWorld(e.r, e.c))
    };
  }

  /**
   * グリッドインデックス (r, c) から3D空間の実座標 (x, y=1.6, z) への変換
   */
  gridToWorld(r, c) {
    const offsetX = -(this.cols - 1) * this.cellSize / 2;
    const offsetZ = -(this.rows - 1) * this.cellSize / 2;
    const x = offsetX + c * this.cellSize;
    const z = offsetZ + r * this.cellSize;
    return new THREE.Vector3(x, 0, z);
  }

  /**
   * 3D空間の座標 (x, z) からグリッドインデックス (r, c) への変換
   */
  worldToGrid(x, z) {
    const offsetX = -(this.cols - 1) * this.cellSize / 2;
    const offsetZ = -(this.rows - 1) * this.cellSize / 2;
    const c = Math.round((x - offsetX) / this.cellSize);
    const r = Math.round((z - offsetZ) / this.cellSize);
    return { r: Math.max(0, Math.min(this.rows - 1, r)), c: Math.max(0, Math.min(this.cols - 1, c)) };
  }

  /**
   * 地面、壁、照明などの構築
   */
  build() {
    // 1. 地面の作成
    const groundSize = Math.max(this.rows, this.cols) * this.cellSize * 1.5;
    const groundGeometry = new THREE.PlaneGeometry(groundSize, groundSize);
    
    // サイバーパンク・テックな雰囲気の暗い地面
    const groundMaterial = new THREE.MeshStandardMaterial({
      color: 0x0c0d14,
      roughness: 0.9,
      metalness: 0.1,
      side: THREE.DoubleSide
    });
    
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2; // 水平にする
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.meshes.push(ground);

    // 一人称視点での移動量を視覚的に掴みやすくするためのグリッドヘルパー
    const gridHelper = new THREE.GridHelper(groundSize, Math.floor(groundSize / 2), 0x4f46e5, 0x111322);
    gridHelper.position.y = 0.01; // 地面のチラつき(Z-fighting)防止
    this.scene.add(gridHelper);
    this.meshes.push(gridHelper);

    // 2. 迷路の壁の作成
    const wallGeometry = new THREE.BoxGeometry(this.cellSize, this.wallHeight, this.cellSize);
    
    // マットなダークグレーの壁マテリアル
    const wallMaterial = new THREE.MeshStandardMaterial({
      color: 0x151824,
      roughness: 0.6,
      metalness: 0.4
    });

    // 壁のアウトライン（ネオン調のインディゴ）用マテリアル
    const outlineMaterial = new THREE.LineBasicMaterial({ 
      color: 0x6366f1, 
      linewidth: 1.5
    });

    const offsetX = -(this.cols - 1) * this.cellSize / 2;
    const offsetZ = -(this.rows - 1) * this.cellSize / 2;

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.mapData[r][c] === 1) {
          // 壁メッシュの作成
          const wall = new THREE.Mesh(wallGeometry, wallMaterial);
          
          const posX = offsetX + c * this.cellSize;
          const posZ = offsetZ + r * this.cellSize;
          wall.position.set(posX, this.wallHeight / 2, posZ);
          
          wall.castShadow = true;
          wall.receiveShadow = true;

          // 壁の輪郭線をエッジとして追加（サイバーパンク風のスタイリッシュな見た目）
          const edges = new THREE.EdgesGeometry(wallGeometry);
          const outline = new THREE.LineSegments(edges, outlineMaterial);
          wall.add(outline);

          this.scene.add(wall);
          this.meshes.push(wall);

          // 衝突判定用の Box3 を作成
          const box = new THREE.Box3().setFromObject(wall);
          this.wallBoxes.push(box);
        }
      }
    }

    // 3. 空間のライティング
    // 環境光 (少し怪しげなダークトーン)
    const ambientLight = new THREE.AmbientLight(0x0f111a, 0.4);
    this.scene.add(ambientLight);
    this.meshes.push(ambientLight);

    // ディレクショナルライト (天井からの月明かりのような光)
    const dirLight = new THREE.DirectionalLight(0xa5b4fc, 0.6);
    dirLight.position.set(10, 50, 10);
    dirLight.castShadow = true;
    
    // シャドウマップの設定
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 100;
    const d = 50;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    
    this.scene.add(dirLight);
    this.meshes.push(dirLight);

    // ネオンカラーのポイントライト（ゲーム開始時に数カ所自動配置し、サイバー感を強調）
    const colors = [0x6366f1, 0xec4899, 0x10b981]; // インディゴ、ピンク、緑
    const mapCenter = Math.floor(this.rows / 2);
    const lightPositions = [
      { r: 2, c: 2 },
      { r: this.rows - 3, c: this.cols - 3 },
      { r: 2, c: this.cols - 3 },
      { r: this.rows - 3, c: 2 }
    ];

    lightPositions.forEach((pos, i) => {
      // その位置が壁だった場合は、付近の通路にずらす
      let r = pos.r;
      let c = pos.c;
      if (this.mapData[r][c] === 1) {
        // 近隣の通路を探す
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of dirs) {
          if (this.mapData[r+dr][c+dc] === 0) {
            r += dr;
            c += dc;
            break;
          }
        }
      }

      const worldPos = this.gridToWorld(r, c);
      const pointLight = new THREE.PointLight(colors[i % colors.length], 2.5, 14);
      pointLight.position.set(worldPos.x, 1.8, worldPos.z);
      this.scene.add(pointLight);
      this.meshes.push(pointLight);

      // ライトのある位置に光るネオン球体を追加
      const glowGeo = new THREE.SphereGeometry(0.18, 8, 8);
      const glowMat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length] });
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.copy(pointLight.position);
      this.scene.add(glow);
      this.meshes.push(glow);
    });
  }

  /**
   * 指定したプレイヤーの境界ボックスが壁に衝突しているか判定する
   * @param {THREE.Box3} playerBox プレイヤーの Box3 境界ボックス
   * @returns {boolean} 衝突している場合は true
   */
  checkCollision(playerBox) {
    for (let i = 0; i < this.wallBoxes.length; i++) {
      if (playerBox.intersectsBox(this.wallBoxes[i])) {
        return true;
      }
    }
    return false;
  }

  /**
   * プレイヤーの開始地点 (空いている通路) の3D座標を返す
   * @returns {THREE.Vector3}
   */
  getSpawnPosition() {
    return this.spawnInfo.spawn;
  }

  /**
   * 次のレベル移行等で、このワールドオブジェクトによって生成された全てのオブジェクトをシーンからクリーンアップする
   */
  destroy() {
    this.meshes.forEach(mesh => {
      this.scene.remove(mesh);
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(mat => mat.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
    this.wallBoxes = [];
    this.meshes = [];
  }
}

