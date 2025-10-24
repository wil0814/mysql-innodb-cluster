# MySQL InnoDB Cluster - High Availability Database Solution

[![MySQL](https://img.shields.io/badge/MySQL-8.0-blue.svg)](https://www.mysql.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED.svg)](https://www.docker.com/)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> 使用 Docker Compose 實作的 MySQL InnoDB Cluster，支援自動故障轉移、讀寫分離和資料高可用性。

---

## 一分鐘快速理解

**這個專案提供了什麼？**

- ✅ **3 節點 MySQL cluster**：自動選舉 PRIMARY，可容許 1 個節點故障
- ✅ **自動故障轉移**：PRIMARY 故障時自動切換（大約 10-15 秒）
- ✅ **讀寫分離**：Port 6446 寫入，Port 6447 讀取
- ✅ **資料一致性**：基於 GTID 與 Group Replication 共識機制
- ✅ **開箱即用**：一條指令啟動完整 cluster

---

## 快速開始

### 前置需求
- Docker 20.10+
- Docker Compose 2.0+
- 至少 4GB 可用記憶體

### 啟動 cluster

```bash
# 1. Clone 專案
git clone <repo-url>
cd mysql-Leader-Follower-Replication

# 2. 啟動（首次啟動約需 30-60 秒）
docker compose up -d

# 3. 驗證 cluster 狀態
docker ps  # 確認 db1, db2, db3, router 狀態為 Up
```

### 連接測試

```bash
# 寫入測試（透過 PRIMARY）
docker run --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysql -h router -P 6446 -u root -prootpass \
  -e "CREATE DATABASE myapp; USE myapp; CREATE TABLE users (id INT PRIMARY KEY, name VARCHAR(50));"

# 讀取測試（透過 SECONDARY）
docker run --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysql -h router -P 6447 -u root -prootpass \
  -e "SHOW DATABASES;"
```

### 重啟與清除

```bash
# 重啟（保留資料）
docker compose down && docker compose up -d

# 完全重置（清除所有資料）
docker compose down -v && docker compose up
```

---

## 架構一覽

```
┌─────────────────────────────────────────────────────────────┐
│                        應用程式層                            │
│                   (你的 Web/API 應用)                        │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ↓
          ┌──────────────────────┐
          │   MySQL Router       │
          │  (自動路由與負載均衡)  │
          └─────┬────────┬───────┘
                │        │
       ┌────────┘        └────────┐
       │                          │
Port 6446                    Port 6447
 (讀寫)                       (唯讀)
   ↓                            ↓
   │                            │
   ↓                            ↓
┌────────────────────────────────────────────────────┐
│         InnoDB Cluster (3 節點)                     │
│                                                    │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐   │
│  │   db1    │◄──►│   db2    │◄──►│   db3    │   │
│  │ PRIMARY  │    │SECONDARY │    │SECONDARY │   │
│  │  (R/W)   │    │  (R/O)   │    │  (R/O)   │   │
│  └──────────┘    └──────────┘    └──────────┘   │
│       ▲               ▲               ▲          │
│       └───────────────┴───────────────┘          │
│         Group Replication (XCom 共識協議)           │
│         • 自動故障轉移                            │
│         • GTID 全域事務追蹤                       │
│         • 資料自動同步 (~ 10ms)                   │
└────────────────────────────────────────────────────┘
```

### 核心特性

| 特性 | 說明 | 測試結果 |
|------|------|---------|
| 高可用性 | PRIMARY 故障自動切換 | 已驗證 |
| 讀寫分離 | 寫入走 PRIMARY，讀取走 SECONDARY | 已驗證 |
| 資料一致性 | GTID + Group Replication | 已驗證 |
| 自動恢復 | 節點重啟自動重新加入 | 已驗證 |
| 故障轉移時間 | 10-15 秒內完成 | 已驗證 |

---

## 專案結構

### 目錄與檔案

```
.
├── docker-compose.yml    # 服務編排配置
├── my.cnf               # MySQL 配置（GTID、Group Replication）
├── init/
│   └── cluster.js       # cluster 初始化腳本
└── README.md            # 本文件
```

**Docker Managed Volumes（由 Docker 管理）：**
- `db1data`：db1 MySQL 資料目錄
- `db2data`：db2 MySQL 資料目錄
- `db3data`：db3 MySQL 資料目錄
- `routerconf`：Router 配置檔案

> **注意：** 這些 volumes 由 Docker 管理，不會出現在專案目錄中。
> 可用 `docker volume ls` 查看，`docker volume inspect <volume_name>` 查看實際路徑。

### 檔案詳細說明

#### docker-compose.yml
定義所有服務的編排配置：
- 3 個 MySQL 節點（固定 hostname）
- cluster 初始化容器
- Router bootstrap 和服務容器

#### my.cnf
MySQL 配置檔，包含：
- InnoDB Cluster 必要設定（GTID、binlog）
- 效能優化設定
- 持久性與 I/O 設定

#### init/cluster.js
MySQL Shell 腳本，用於：
- 配置所有節點
- 建立 InnoDB Cluster
- 將節點加入 cluster
- 錯誤處理（重複執行時的 idempotent 行為）

---

## 測試驗證

本專案包含 13 個測試案例，驗證所有核心功能。

**測試摘要：**
- cluster 初始化和拓撲正確（測試 1）
- 讀寫分離功能正常（測試 2-4）
- 資料同步一致性（測試 5-6）
- 故障轉移自動完成（測試 7-10）
- 節點自動恢復（測試 11-13）

[查看完整測試報告](#完整測試計劃)

---

## 常見問題

### Q1: 為什麼需要固定 hostname？
**A:** Cluster metadata 儲存在每個節點的 volume 中，記錄了所有成員的 hostname。如果 hostname 改變（Docker 預設會在每次重啟時產生隨機 hostname），Group Replication 會找不到其他成員，導致 cluster 無法啟動。

### Q2: 為什麼使用 incremental recovery 而不是 clone？
**A:** 在 `init/cluster.js:50` 中，當 db2 和 db3 加入 cluster 時需要選擇資料恢復方式。

- **`clone` (克隆恢復)**：完整複製 PRIMARY 的所有資料到新節點，但完成後需要重啟 mysqld。在容器環境中，mysqld 通常是主進程（PID 1），執行 RESTART 會導致容器退出，需由外部重啟容器。本專案的初始化流程未包含容器重啟步驟，因此採用 incremental。

- **`incremental` (增量恢復)**：透過 binlog 遞增同步差異事務，不需重啟，適合容器化環境。若編排流程能在克隆後安全重啟容器，仍可改用 clone。

### Q3: 遇到 "errant GTIDs" 錯誤怎麼辦？
**A:** 這表示節點有本地產生的事務，與 cluster 不一致。`init/cluster.js` 中已經加入 `RESET MASTER` 來清除這些 GTID。如果仍有問題，使用 `docker compose down -v` 清除所有 volumes 重建。

### Q4: 如何手動檢查 cluster 狀態？
**A:** 使用臨時容器執行 MySQL Shell：
```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysqlsh --no-defaults --js -uroot -prootpass --host=db1 --port=3306
```
然後執行：
```javascript
dba.getCluster('prodCluster').status()
```

### Q5: 為什麼 cluster-init 容器顯示 Exited？
**A:** 這是正常的。`cluster-init` 是一次性容器，執行完初始化腳本後會自動退出。只要退出碼是 0（`Exited (0)`），就表示初始化成功。

### Q6: 節點故障後如何恢復？
**A:** 恢復方式取決於故障類型：

- **容器停止**：需手動重啟容器（`docker start db1`），重啟後節點會自動重新加入 cluster，不需手動執行 `cluster.rejoinInstance()`

- **網絡閃斷**：若配置 `group_replication_autorejoin_tries` 參數，網絡恢復後會自動嘗試重新加入（本專案未配置此參數）

- **MySQL 進程崩潰**：容器會退出，需配置 Docker 的 `restart: always` 策略來自動重啟容器

### Q7: 為什麼剛寫入的資料在 6447 讀不到？
**A:** 這是**讀寫分離**場景下常見的「寫後讀一致性」問題：

- **6446（R/W Port）**：所有請求都路由到 PRIMARY，寫入後立即讀取同一節點，必定一致
- **6447（R/O Port）**：請求路由到 SECONDARY 節點，由於複製有延遲（通常 < 10ms），可能讀到舊資料

**解決方案**：

1. **短時間內改用 6446 查詢**：寫入後需要立即讀取時，使用 R/W Port 確保一致性
2. **設定會話一致性等級**：在讀取連線執行以下命令
   ```sql
   SET SESSION group_replication_consistency = 'AFTER';
   ```
   此設定會讓讀取操作等待該節點套用最新事務，代價是查詢延遲略增

**建議**：一般報表、統計等查詢使用 6447，關鍵業務邏輯（如訂單確認頁）使用 6446 或設定 `AFTER` 一致性。

---

# 進階說明

以下為深入的技術說明和測試結果。

---

## 架構說明

### 系統組成

本專案包含以下組件：

#### 1. MySQL 資料庫節點（db1, db2, db3）
- **3 個 MySQL 8.0 節點**組成 InnoDB Cluster
- **固定 hostname**（mysql-node-1, mysql-node-2, mysql-node-3）
  - 防止容器重啟後 hostname 改變導致 cluster 失效
  - cluster metadata 儲存在每個節點的 `mysql_innodb_cluster_metadata.instances` 表中
- **配置說明**（my.cnf）：
  - GTID 模式（`gtid_mode=ON`）：全域事務識別碼
  - Binlog 配置：支援 Group Replication
  - 每個節點有唯一的 `server-id`（1, 2, 3）

#### 2. cluster 初始化容器（cluster-init）
- **一次性容器**，使用 MySQL Shell 自動初始化 cluster
- 執行 `init/cluster.js` 腳本：
  - 配置所有節點為 InnoDB Cluster 實例
  - 在 db1 上建立 Cluster `prodCluster`
  - 將 db2 和 db3 加入 cluster
  - 使用 `incremental` 恢復方法（避免 Docker 容器無法重啟的問題）

#### 3. MySQL Router（router-bootstrap + router）
- **router-bootstrap**：一次性容器，產生 Router 配置檔
- **router**：常駐服務，提供以下端點：
  - **Port 6446**：讀寫端點（自動路由到 PRIMARY 節點）
  - **Port 6447**：唯讀端點（自動路由到 SECONDARY 節點）

---

## 核心原理與技術細節

### InnoDB Cluster 架構

**InnoDB Cluster = Group Replication + MySQL Router + MySQL Shell**

#### 1. Group Replication（群組複製）
- **多主複製協議**（本專案配置為單主模式）
- 使用 **XCom 共識協議**進行自動選舉
- 當 PRIMARY 故障時，自動從 SECONDARY 中選出新的 PRIMARY
- 需要**過半數節點**同意才能完成選舉（2/3 節點）

**為什麼需要 3 個節點？**

Group Replication 使用 XCom 共識協議，需要**過半數**節點同意才能完成選舉和寫入操作：
- 3 個節點：需要 2 個同意（可容許 1 個故障）
- 2 個節點：需要 2 個同意（無法容許任何故障）
- 1 個節點：無高可用性

#### 2. GTID（Global Transaction Identifier）
- **全域唯一的事務 ID**，格式：`server_uuid:transaction_id`
- 確保每個事務在所有節點上都有一致的標識
- 保證不會重複執行同一事務
- 簡化故障恢復（不需要指定 binlog position）

**範例：** `8e788504-fc28-11ef-8a4b-0242ac120002:1`

#### 3. 固定 Hostname 的重要性
- Cluster metadata 儲存在 `mysql_innodb_cluster_metadata.instances` 表中
- 如果 hostname 改變，Group Replication 會找不到其他成員
- **解決方案**：
  - 使用 `hostname:` 設定固定 hostname（本專案採用）
  - 或使用 `docker compose down -v` 清除 volumes 重建

#### 4. 故障轉移機制
1. PRIMARY 節點失聯
2. 剩餘節點偵測到故障（約 5-10 秒）
3. 剩餘節點投票選舉新的 PRIMARY
4. 新的 PRIMARY 自動接管讀寫流量
5. MySQL Router 自動更新路由表

**故障轉移時間線：**
1. **0s**: PRIMARY 節點失聯
2. **5s**: 其他節點偵測到心跳超時
3. **5-10s**: 開始選舉新的 PRIMARY
4. **10-15s**: 新 PRIMARY 上線，Router 更新路由
5. **15s+**: 服務完全恢復

#### 5. 讀寫分離
- **Port 6446**：Router 路由到 PRIMARY（`super_read_only=OFF`）
- **Port 6447**：Router 路由到 SECONDARY（`super_read_only=ON`）
- SECONDARY 節點會拒絕寫入操作

---

### 詳細寫入流程

完整的資料寫入與同步流程（Virtually Synchronous Replication）：

```
┌────────────┐      ┌──────────────┐      ┌──────────────┐
│  應用程式   │─────►│ MySQL Router │─────►│ db1 (PRIMARY)│
│            │      │  Port 6446   │      │              │
└────────────┘      └──────────────┘      └──────┬───────┘
       ▲                                          │
       │                                          ↓
       │                              ┌───────────────────────┐
       │                              │ 1. 寫入 binlog (未提交)│
       │                              │ 2. 產生 GTID          │
       │                              └──────────┬────────────┘
       │                                          │
       │                                          ↓
       │                              ┌───────────────────────┐
       │                              │ 3. Group Replication  │
       │                              │    廣播到 db2, db3    │
       │                              └──────────┬────────────┘
       │                                          │
       │                              ┌───────────┴───────────┐
       │                              ↓                       ↓
       │                    ┌─────────────────┐   ┌─────────────────┐
       │                    │ db2 (SECONDARY) │   │ db3 (SECONDARY) │
       │                    │ 寫入 Relay Log  │   │ 寫入 Relay Log  │
       │                    │ 回傳 ACK        │   │ 回傳 ACK        │
       │                    └────────┬────────┘   └────────┬────────┘
       │                              │                     │
       │                              └──────────┬──────────┘
       │                                          ↓
       │                              ┌───────────────────────┐
       │                              │ 4. XCom 共識         │
       │                              │    (收到 ≥2 個 ACK)   │
       │                              └──────────┬────────────┘
       │                                          ↓
       │                              ┌───────────────────────┐
       │                              │ 5. PRIMARY COMMIT ✓   │
       │                              │    返回成功           │
       │                              └──────────┬────────────┘
       │                                          │
       └──────────────────────────────────────────┘
                                                  │
                                                  ↓
                                      ┌───────────────────────┐
                                      │ 6. SECONDARY 異步應用 │
                                      │    db2 COMMIT ✓       │
                                      │    db3 COMMIT ✓       │
                                      │    (毫秒級延遲)       │
                                      └───────────────────────┘
```

**關鍵點說明**：
- **步驟 1-4**：同步階段（Synchronous Certification）- PRIMARY 等待過半數節點確認
- **步驟 5**：PRIMARY 提交並返回成功給應用程式
- **步驟 6**：SECONDARY 異步完成提交（Asynchronous Application）

這就是為什麼會有短暫的讀取不一致（EVENTUAL Consistency）：在步驟 5 和 6 之間，PRIMARY 已提交但 SECONDARY 可能還在處理中。

---

### 詳細故障轉移流程

當 PRIMARY 節點故障時，Group Replication 會自動進行故障檢測和選舉：

```
┌─────────────────────────────────────────────────────────┐
│  時間軸: PRIMARY (db1) 故障                              │
└─────────────────────────────────────────────────────────┘

T = 0s
┌──────────┐    ┌──────────┐    ┌──────────┐
│   db1    │    │   db2    │    │   db3    │
│ PRIMARY  │    │SECONDARY │    │SECONDARY │
│  (R/W)   │    │  (R/O)   │    │  (R/O)   │
└────💥────┘    └──────────┘    └──────────┘
    故障

T = 0-5s
【心跳檢測階段】
db2 和 db3 偵測不到 db1 的心跳訊號
- Group Replication 每 1 秒發送一次心跳
- 連續 5 秒無回應判定為故障

T = 5s
【故障確認】
┌──────────┐    ┌──────────┐    ┌──────────┐
│   db1    │    │   db2    │    │   db3    │
│ (MISSING)│    │ 偵測故障  │    │ 偵測故障  │
└──────────┘    └──────────┘    └──────────┘
                     │               │
                     └───────┬───────┘
                             ↓
                   【觸發選舉流程】

T = 5-10s
【XCom 選舉階段】
1. db2 和 db3 開始投票
2. 使用 XCom 共識協議
3. 考量因素：
   - GTID 執行位置（誰的資料最新）
   - 成員權重（預設相同）
   - 成員 UUID（作為 tie-breaker）

投票過程：
┌──────────┐              ┌──────────┐
│   db2    │◄────投票────►│   db3    │
│ 候選者1   │              │ 候選者2   │
└──────────┘              └──────────┘
     │                         │
     └─────────┬───────────────┘
               ↓
         【達成共識】
    (假設 db2 獲選為新 PRIMARY)

T = 10s
【新 PRIMARY 上線】
┌──────────┐    ┌──────────┐    ┌──────────┐
│   db1    │    │   db2    │    │   db3    │
│ (MISSING)│    │ PRIMARY  │    │SECONDARY │
│          │    │  (R/W) ✓ │    │  (R/O)   │
└──────────┘    └────┬─────┘    └──────────┘
                     │
         設定 super_read_only=OFF
         開始接受寫入請求

T = 10-15s
【Router 更新路由】
MySQL Router 偵測到拓撲變更：
1. 定期檢查 metadata（每 0.5-2 秒）
2. 發現 PRIMARY 已切換到 db2
3. 更新內部路由表
4. Port 6446 流量切換到 db2

┌──────────────┐
│ MySQL Router │
│ Port 6446 ───┼────► db2 (新 PRIMARY)
│ Port 6447 ───┼────► db3 (SECONDARY)
└──────────────┘

T = 15s
【服務完全恢復】
┌──────────┐    ┌──────────┐    ┌──────────┐
│   db1    │    │   db2    │    │   db3    │
│ (MISSING)│    │ PRIMARY  │    │SECONDARY │
│          │    │  服務中 ✓ │    │  服務中 ✓ │
└──────────┘    └──────────┘    └──────────┘

cluster 狀態：
- PRIMARY: db2 (處理所有寫入)
- SECONDARY: db3 (處理讀取)
- 故障容忍度: 0 (只剩 2 個節點，無法再容忍故障)
```

#### 關鍵技術細節

**1. 心跳機制（Heartbeat）**
- Group Replication 使用 `group_replication_member_expel_timeout` 參數
- 預設 5 秒，可調整（0-3600 秒）
- 心跳透過 Group Replication 專用通訊協議

**2. XCom 選舉條件**

選舉新 PRIMARY 時的優先順序：
```
1. GTID 完整性
   - 誰的 GTID 集合最完整（最新）
   - 確保不會遺失已提交的事務

2. 成員權重（Member Weight）
   - 可透過 group_replication_member_weight 設定
   - 預設 50，範圍 0-100
   - 權重較高的節點優先當選

3. 成員 UUID
   - 如果上述條件相同，使用 UUID 排序
   - 確保選舉結果的確定性
```

**3. Split-Brain 防護**
- 需要**過半數節點**才能選舉成功
- 如果cluster 分裂成兩半：
  - 節點較多的一邊繼續運作
  - 節點較少的一邊進入唯讀模式
- 例如 3 節點分裂成 2+1：
  - 2 個節點的一邊可以選舉新 PRIMARY
  - 1 個節點的一邊無法運作

---

### 故障節點恢復流程

當 db1 重新啟動後的完整恢復流程：

```
┌─────────────────────────────────────────────────────────┐
│  時間軸: PRIMARY (db1) 恢復                              │
└─────────────────────────────────────────────────────────┘

T = 0s (db1 重新啟動)
┌──────────┐    ┌──────────┐    ┌──────────┐
│   db1    │    │   db2    │    │   db3    │
│ 啟動中... │    │ PRIMARY  │    │SECONDARY │
│          │    │  (R/W)   │    │  (R/O)   │
└──────────┘    └──────────┘    └──────────┘

T = 0-5s
【MySQL 初始化階段】
db1 啟動 MySQL 服務：
1. 載入 my.cnf 配置
2. 恢復 InnoDB 資料檔案
3. 讀取本地 binlog
4. 啟動 Group Replication 插件

T = 5-10s
【cluster 發現階段】
db1 嘗試重新加入 cluster：

┌──────────┐                    ┌──────────┐
│   db1    │────連接請求───────►│   db2    │
│ 請求加入  │                    │ PRIMARY  │
└──────────┘                    └────┬─────┘
                                     │
                         【驗證 db1 身份】
                         1. 檢查 server_uuid
                         2. 檢查 cluster metadata
                         3. 確認是原cluster 成員

T = 10s
【GTID 狀態比對】
db2 (PRIMARY) 比對 GTID 狀態：

db1 最後的 GTID: uuid:1-100
db2 當前的 GTID: uuid:1-105

發現 db1 落後 5 個事務 (101-105)
決定使用 incremental recovery

┌──────────┐                    ┌──────────┐
│   db1    │◄───GTID 差異────────│   db2    │
│ 缺少:    │                    │ 準備傳送  │
│ 101-105  │                    │ binlog   │
└──────────┘                    └──────────┘

T = 10-15s
【Incremental Recovery 階段】
db2 傳送遺漏的 binlog 給 db1：

┌──────────┐                    ┌──────────┐
│   db1    │◄───binlog事務──────│   db2    │
│          │    (101-105)       │          │
│ 接收並應用│                    │          │
│ 事務 101  │                    │          │
│ 事務 102  │                    │          │
│ 事務 103  │                    │          │
│ 事務 104  │                    │          │
│ 事務 105 ✓│                    │          │
└──────────┘                    └──────────┘

進度：[████████████████████] 100%

T = 15s
【加入 cluster 完成】
db1 成功追上所有事務：

┌──────────┐    ┌──────────┐    ┌──────────┐
│   db1    │    │   db2    │    │   db3    │
│SECONDARY │    │ PRIMARY  │    │SECONDARY │
│  (R/O) ✓ │    │  (R/W)   │    │  (R/O)   │
└──────────┘    └──────────┘    └──────────┘
     │               │               │
     └───────────────┴───────────────┘
          Group Replication
      (3 節點全部 ONLINE)

設定狀態：
- super_read_only = ON
- member_state = ONLINE
- member_role = SECONDARY

T = 15s+
【Router 更新路由】
MySQL Router 偵測到拓撲變更：

┌──────────────┐
│ MySQL Router │
│ Port 6446 ───┼────► db2 (PRIMARY)
│ Port 6447 ───┼────► db1, db3 (SECONDARY)
│              │      負載均衡到兩個讀節點
└──────────────┘

cluster 完全恢復：
- PRIMARY: db2 (處理寫入)
- SECONDARY: db1, db3 (處理讀取，負載分散)
- 故障容忍度: 1 (可再容忍 1 個節點故障)
```

#### 特殊情況處理

**情況 1：db1 資料落後太多（> binlog 保留期）**
```
如果 db2 的 binlog 已經被清理：
1. Incremental recovery 失敗
2. 自動切換為 clone recovery
3. 完整複製 db2 的資料到 db1
4. 時間較長（取決於資料量）
```

**情況 2：db1 有額外的本地事務（Errant GTID）**
```
如果 db1 在離線期間有本地寫入：
1. 檢測到 GTID 不一致
2. 拒絕加入 cluster
3. 解決方法：
   - 手動執行 RESET MASTER（清除本地 GTID）
   - 或使用 cluster.rescan() 處理
```

**情況 3：db1 想要重新成為 PRIMARY**
```
db1 預設不會自動搶回 PRIMARY 角色
如需手動切換：

# 連接到任一節點
mysqlsh root:rootpass@db1:3306

# 切換 PRIMARY 到 db1
cluster = dba.getCluster('prodCluster')
cluster.setPrimaryInstance('mysql-node-1:3306')

切換過程：
1. db2 停止接受新寫入
2. 等待所有事務同步到 db1
3. db2 切換為 SECONDARY (super_read_only=ON)
4. db1 切換為 PRIMARY (super_read_only=OFF)
5. Router 自動更新路由
6. 總時間：約 5-10 秒
```

---

## 完整測試計劃

### 測試目標
驗證以下核心功能：
- ✅ cluster 正常運作（3 節點）
- ✅ 讀寫分離（Router 的 6446 vs 6447）
- ✅ 自動故障轉移（PRIMARY 故障時自動選舉）
- ✅ 資料一致性（所有節點資料同步）
- ✅ 自動恢復（故障節點重啟後自動加入）

---

### 測試前準備

#### 1. 檢查所有容器是否正常運行
```bash
docker ps
```

確認以下容器狀態為 `Up`：
- `db1`, `db2`, `db3` (MySQL 節點)
- `router` (MySQL Router)
- `cluster-init` 和 `router-bootstrap` 應該是 `Exited (0)`（正常，它們是一次性任務）


---

### 測試 1：檢查 cluster 初始狀態

使用臨時容器執行 MySQL Shell 查詢 cluster 狀態：

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysqlsh --no-defaults --js -uroot -prootpass --host=db1 --port=3306 \
  -e "print(JSON.stringify(dba.getCluster('prodCluster').status(), null, 2))"
```

**預期結果：**
- 1 個節點為 `R/W` (PRIMARY)
- 2 個節點為 `R/O` (SECONDARY)
- 所有節點狀態為 `ONLINE`
- 狀態文字：`"Cluster is ONLINE and can tolerate up to ONE failure."`

**實際測試結果：**
```
{
  "clusterName": "prodCluster",
  "defaultReplicaSet": {
    "name": "default",
    "primary": "mysql-node-1:3306",
    "ssl": "REQUIRED",
    "status": "OK",
    "statusText": "Cluster is ONLINE and can tolerate up to ONE failure.",
    "topology": {
      "mysql-node-1:3306": {
        "address": "mysql-node-1:3306",
        "memberRole": "PRIMARY",
        "mode": "R/W",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      },
      "mysql-node-2:3306": {
        "address": "mysql-node-2:3306",
        "memberRole": "SECONDARY",
        "mode": "R/O",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      },
      "mysql-node-3:3306": {
        "address": "mysql-node-3:3306",
        "memberRole": "SECONDARY",
        "mode": "R/O",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      }
    },
    "topologyMode": "Single-Primary"
  },
  "groupInformationSourceMember": "mysql-node-1:3306"
}
```

---

### 測試 2：驗證讀寫 Port（6446）可以寫入資料

使用臨時容器透過 Router 連接：

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
    mysql -h router -P 6446 -u root -prootpass \
    -e "CREATE DATABASE IF NOT EXISTS test; USE test;
  CREATE TABLE demo (id INT PRIMARY KEY, name
  VARCHAR(50)); INSERT INTO demo VALUES (1, 'Alice'), (2,
   'Bob');"
```

**預期結果：** 成功執行，無錯誤訊息

**實際測試結果：** 成功

---

### 測試 3：驗證唯讀 Port（6447）無法寫入

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysql -h router -P 6447 -u root -prootpass \
  -e "USE test; INSERT INTO demo VALUES (3, 'Charlie');" 2>&1
```

**預期結果：** 應該出現錯誤 `ERROR 1290` (super-read-only)

**實際測試結果：** ❌ 寫入被拒絕
```
ERROR 1290 (HY000) at line 1: The MySQL server is running with the --super-read-only option so it cannot execute this statement
```

---

### 測試 4：驗證唯讀 Port（6447）可以讀取資料

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysql -h router -P 6447 -u root -prootpass \
  -e "USE test; SELECT * FROM demo;"
```

**預期結果：** 顯示 Alice 和 Bob 的資料

**實際測試結果：** ✅ 成功讀取
```
+----+-------+
| id | name  |
+----+-------+
|  1 | Alice |
|  2 | Bob   |
+----+-------+
```

---

### 測試 5：檢查各節點的 super_read_only 設定

直接檢查各個資料庫節點的內部狀態：

```bash
echo "=== db1 ==="
docker exec db1 mysql -uroot -prootpass \
  -e "SELECT @@hostname, @@server_id, @@super_read_only;"

echo "=== db2 ==="
docker exec db2 mysql -uroot -prootpass \
  -e "SELECT @@hostname, @@server_id, @@super_read_only;"

echo "=== db3 ==="
docker exec db3 mysql -uroot -prootpass \
  -e "SELECT @@hostname, @@server_id, @@super_read_only;"
```

**預期結果：**
- PRIMARY 節點: `super_read_only = 0` (OFF)
- SECONDARY 節點: `super_read_only = 1` (ON)

**實際測試結果：**
```
=== db1 ===
@@hostname	@@server_id	@@super_read_only
mysql-node-1	1	0
=== db2 ===
@@hostname	@@server_id	@@super_read_only
mysql-node-2	2	1
=== db3 ===
@@hostname	@@server_id	@@super_read_only
mysql-node-3	3	1
```

---

### 測試 6：驗證資料已同步到所有節點

```bash
echo "=== db1 ==="
docker exec db1 mysql -uroot -prootpass -e "USE test; SELECT * FROM demo;"

echo "=== db2 ==="
docker exec db2 mysql -uroot -prootpass -e "USE test; SELECT * FROM demo;"

echo "=== db3 ==="
docker exec db3 mysql -uroot -prootpass -e "USE test; SELECT * FROM demo;"
```

**預期結果：** 三個節點都顯示相同的資料（Alice 和 Bob）

**實際測試結果：**
```
=== db1 ===
id	name
1	Alice
2	Bob
=== db2 ===
id	name
1	Alice
2	Bob
=== db3 ===
id	name
1	Alice
2	Bob
```

---

### 測試 7：模擬 PRIMARY 故障

首先確認哪個節點是 PRIMARY（從測試 1 或測試 5 的結果確認），假設是 db1：

```bash
docker stop db1
echo "等待 10-15 秒讓cluster 檢測故障並進行選舉..."
sleep 15
```

**實際測試結果：** ✅ db1 已停止,等待選舉中...

---

### 測試 8：驗證自動故障轉移完成

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysqlsh --no-defaults --js -uroot -prootpass --host=db2 --port=3306 \
  -e "print(JSON.stringify(dba.getCluster('prodCluster').status(), null, 2))"
```

**預期結果：**
- db2 或 db3 其中一個變成 `R/W` (新的 PRIMARY)
- db1 顯示為 `UNREACHABLE` 或 `(MISSING)`
- 狀態文字：`"Cluster is ONLINE and can tolerate up to 0 failures"`（因為只剩 2 個節點）

**實際測試結果：**
```
{
  "clusterName": "prodCluster",
  "defaultReplicaSet": {
    "name": "default",
    "primary": "mysql-node-2:3306",
    "ssl": "REQUIRED",
    "status": "OK_NO_TOLERANCE_PARTIAL",
    "statusText": "Cluster is NOT tolerant to any failures. 1 member is not active.",
    "topology": {
      "mysql-node-1:3306": {
        "address": "mysql-node-1:3306",
        "memberRole": "SECONDARY",
        "mode": "n/a",
        "readReplicas": {},
        "role": "HA",
        "shellConnectError": "MySQL Error 2005: Could not open connection to 'mysql-node-1:3306': Unknown MySQL server host 'mysql-node-1' (-2)",
        "status": "(MISSING)"
      },
      "mysql-node-2:3306": {
        "address": "mysql-node-2:3306",
        "memberRole": "PRIMARY",
        "mode": "R/W",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      },
      "mysql-node-3:3306": {
        "address": "mysql-node-3:3306",
        "memberRole": "SECONDARY",
        "mode": "R/O",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      }
    },
    "topologyMode": "Single-Primary"
  },
  "groupInformationSourceMember": "mysql-node-2:3306"
}
```

---

### 測試 9：透過 Router 寫入新資料到新 PRIMARY

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysql -h router -P 6446 -u root -prootpass \
  -e "USE test; INSERT INTO demo VALUES (3, 'Charlie');"
```

**預期結果：** 成功寫入（證明 Router 自動路由到新 PRIMARY）

**實際測試結果：** ✅ 成功

---

### 測試 10：驗證故障期間寫入的資料可以讀取

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysql -h router -P 6447 -u root -prootpass \
  -e "USE test; SELECT * FROM demo;"
```

**預期結果：** 顯示 Alice、Bob 和 Charlie 的資料

**實際測試結果：** ✅ 成功讀取,包含 Charlie
```
+----+---------+
| id | name    |
+----+---------+
|  1 | Alice   |
|  2 | Bob     |
|  3 | Charlie |
+----+---------+
```

---

### 測試 11：恢復故障節點

```bash
docker start db1
echo "等待 10-15 秒讓節點重新加入 cluster..."
sleep 15
```

**實際測試結果：** ✅ db1 已啟動,正在重新加入 cluster...

---

### 測試 12：驗證恢復節點同步了故障期間的資料

```bash
docker exec db1 mysql -uroot -prootpass \
  -e "USE test; SELECT * FROM demo;"
```

**預期結果：** db1 也能看到 Charlie 的資料（證明自動同步成功）

**實際測試結果：** ✅ db1 已同步,包含 Charlie
```
id	name
1	Alice
2	Bob
3	Charlie
```

---

### 測試 13：驗證最終cluster 狀態恢復正常

```bash
docker run -it --rm --network mysql-leader-follower-replication_dbnet mysql:8.0 \
  mysqlsh --no-defaults --js -uroot -prootpass --host=db1 --port=3306 \
  -e "print(JSON.stringify(dba.getCluster('prodCluster').status(), null, 2))"
```

**預期結果：**
- 3 個節點都恢復為 `ONLINE`
- 1 個 PRIMARY + 2 個 SECONDARY
- cluster 可以容忍 1 個故障
- 狀態文字：`"Cluster is ONLINE and can tolerate up to ONE failure."`

**實際測試結果：**
```
{
  "clusterName": "prodCluster",
  "defaultReplicaSet": {
    "name": "default",
    "primary": "mysql-node-2:3306",
    "ssl": "REQUIRED",
    "status": "OK",
    "statusText": "Cluster is ONLINE and can tolerate up to ONE failure.",
    "topology": {
      "mysql-node-1:3306": {
        "address": "mysql-node-1:3306",
        "memberRole": "SECONDARY",
        "mode": "R/O",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      },
      "mysql-node-2:3306": {
        "address": "mysql-node-2:3306",
        "memberRole": "PRIMARY",
        "mode": "R/W",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      },
      "mysql-node-3:3306": {
        "address": "mysql-node-3:3306",
        "memberRole": "SECONDARY",
        "mode": "R/O",
        "readReplicas": {},
        "replicationLag": "applier_queue_applied",
        "role": "HA",
        "status": "ONLINE",
        "version": "8.0.43"
      }
    },
    "topologyMode": "Single-Primary"
  },
  "groupInformationSourceMember": "mysql-node-2:3306"
}
```

---

### 測試總結

如果所有測試都通過，則證明：

✅ **高可用性**：PRIMARY 故障時自動選舉新 PRIMARY（10-15 秒內完成）
✅ **讀寫分離**：Port 6446 可寫入，Port 6447 只能讀取
✅ **資料一致性**：所有節點資料即時同步
✅ **自動恢復**：故障節點重啟後自動重新加入 cluster
✅ **故障期間資料同步**：恢復節點會自動追上故障期間的資料
✅ **應用透明**：Router 自動路由，應用程式無感知故障轉移

**實際測試驗證：**

你可以在「測試 7-11」中驗證故障恢復流程：
- 測試 7：停止 PRIMARY (db1)
- 測試 8：確認 db2 或 db3 成為新 PRIMARY（約 15 秒）
- 測試 9-10：驗證新 PRIMARY 可正常讀寫
- 測試 11-13：驗證 db1 恢復後自動以 SECONDARY 重新加入

---

## 參考資料

- [MySQL InnoDB Cluster 官方文件](https://dev.mysql.com/doc/mysql-shell/8.0/en/mysql-innodb-cluster.html)
- [MySQL Group Replication](https://dev.mysql.com/doc/refman/8.0/en/group-replication.html)
- [MySQL Router 官方文件](https://dev.mysql.com/doc/mysql-router/8.0/en/)
- [GTID 複製](https://dev.mysql.com/doc/refman/8.0/en/replication-gtids.html)

---

## License

MIT License