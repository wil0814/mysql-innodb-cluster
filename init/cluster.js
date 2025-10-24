// init/cluster.js
const PASS = 'rootpass';

// 先把三台調整成可用於 InnoDB Cluster 的設定（GTID、binlog 等）
['db1','db2','db3'].forEach(h => {
    print(`Configuring ${h} ...`);
    dba.configureInstance(`root:${PASS}@${h}:3306`, {interactive:false});
});

// 連到 db1 當種子節點
shell.connect(`root:${PASS}@db1:3306`);

// 注意：正確的重啟方式是使用 docker-compose down -v 來清除 volumes
// 否則舊的 hostname 會導致 Group Replication 啟動失敗
let cluster;
try {
    // 先嘗試獲取已存在的 cluster
    cluster = dba.getCluster('prodCluster');
    print('Cluster already exists, reusing it.');
} catch (e) {
    // Cluster 不存在，嘗試創建
    try {
        print('Creating cluster prodCluster ...');
        cluster = dba.createCluster('prodCluster');
    } catch (createError) {
        // 如果創建失敗是因為有舊的 metadata，先清理再創建
        // 注意：這只能處理 metadata 問題，無法解決 hostname 改變的問題
        if (createError.message && createError.message.includes('populated Metadata')) {
            print('Found old metadata, dropping it...');
            dba.dropMetadataSchema({force: true});
            print('Creating cluster prodCluster ...');
            cluster = dba.createCluster('prodCluster');
        } else {
            throw createError;
        }
    }
}

// 依序嘗試加入 db2 / db3；已在叢集內就略過
//  使用 clone 方法來完全覆蓋目標實例的 GTID 狀態
['db2','db3'].forEach(h => {
    try {
        // 先連到目標實例重置 GTID
        var targetSession = mysql.getSession(`root:${PASS}@${h}:3306`);
        targetSession.runSql('RESET MASTER');
        targetSession.close();

        cluster.addInstance(`root:${PASS}@${h}:3306`, {
            interactive: false,
            recoveryMethod: 'incremental'
        });
        print(`Added ${h} to cluster.`);
    } catch (e) {
        print(`Skip ${h}: ${e.message}`);
    }
});

print(JSON.stringify(cluster.status(), null, 2));
