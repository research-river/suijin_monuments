// 国土地理院標高API - キャッシュ付き実装例

// LocalStorageを使ったキャッシュ（座標を丸めてキャッシュキーにする）
class ElevationCache {
    constructor(precision = 4) {
        this.precision = precision; // 座標の精度（小数点以下4桁）
        this.cacheKey = 'gsi_elevation_cache';
        this.maxCacheSize = 1000; // 最大1000件
        this.cache = this.loadCache();
    }

    // キャッシュをLocalStorageから読み込み
    loadCache() {
        try {
            const cached = localStorage.getItem(this.cacheKey);
            return cached ? JSON.parse(cached) : {};
        } catch (e) {
            return {};
        }
    }

    // キャッシュをLocalStorageに保存
    saveCache() {
        try {
            // キャッシュサイズ制限
            const entries = Object.entries(this.cache);
            if (entries.length > this.maxCacheSize) {
                // 古いエントリーを削除（FIFO）
                const toKeep = entries.slice(-this.maxCacheSize);
                this.cache = Object.fromEntries(toKeep);
            }
            localStorage.setItem(this.cacheKey, JSON.stringify(this.cache));
        } catch (e) {
            console.warn('キャッシュ保存失敗:', e);
        }
    }

    // 座標からキャッシュキーを生成（座標を丸める）
    getKey(lon, lat) {
        const roundedLon = lon.toFixed(this.precision);
        const roundedLat = lat.toFixed(this.precision);
        return `${roundedLat},${roundedLon}`;
    }

    // キャッシュから取得
    get(lon, lat) {
        const key = this.getKey(lon, lat);
        return this.cache[key];
    }

    // キャッシュに保存
    set(lon, lat, elevation) {
        const key = this.getKey(lon, lat);
        this.cache[key] = {
            elevation: elevation,
            timestamp: Date.now()
        };
        this.saveCache();
    }
}

// グローバルキャッシュインスタンス
const elevationCache = new ElevationCache();

// API呼び出し回数を制限するデバウンス関数
let elevationTimeout = null;
let lastRequestTime = 0;
const MIN_REQUEST_INTERVAL = 500; // 最小500ms間隔

// 標高取得関数（キャッシュ・デバウンス付き）
async function getElevationWithCache(lon, lat) {
    // キャッシュチェック
    const cached = elevationCache.get(lon, lat);
    if (cached) {
        console.log('✓ キャッシュから取得:', cached.elevation);
        return cached.elevation;
    }

    // API呼び出し間隔を制限
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;

    if (timeSinceLastRequest < MIN_REQUEST_INTERVAL) {
        // 短時間に連続クリックされた場合は待機
        await new Promise(resolve =>
            setTimeout(resolve, MIN_REQUEST_INTERVAL - timeSinceLastRequest)
        );
    }

    try {
        lastRequestTime = Date.now();

        const url = `https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=${lon}&lat=${lat}&outtype=JSON`;
        const response = await fetch(url);
        const data = await response.json();

        const elevation = data.elevation;

        if (elevation !== null && elevation !== '-----') {
            // キャッシュに保存
            elevationCache.set(lon, lat, elevation);
            console.log('✓ APIから取得してキャッシュ:', elevation);
            return elevation;
        }

        return null;
    } catch (error) {
        console.error('標高取得エラー:', error);
        return null;
    }
}

// 地図クリックイベントの実装例
function setupElevationClick(map) {
    let elevationDisplay = document.getElementById('elevation-display');

    // 表示要素がなければ作成
    if (!elevationDisplay) {
        elevationDisplay = document.createElement('div');
        elevationDisplay.id = 'elevation-display';
        elevationDisplay.style.cssText = `
            position: absolute;
            bottom: 10px;
            left: 10px;
            background: rgba(255, 255, 255, 0.9);
            padding: 8px 12px;
            border-radius: 4px;
            font-size: 14px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.3);
            z-index: 1000;
            display: none;
        `;
        document.body.appendChild(elevationDisplay);
    }

    // 地図クリックイベント
    map.on('click', async function(e) {
        const lon = e.lngLat.lng;
        const lat = e.lngLat.lat;

        // ローディング表示
        elevationDisplay.style.display = 'block';
        elevationDisplay.innerHTML = '標高: 取得中...';

        // 標高取得（キャッシュ・デバウンス付き）
        const elevation = await getElevationWithCache(lon, lat);

        if (elevation !== null) {
            elevationDisplay.innerHTML = `標高: ${elevation}m`;
        } else {
            elevationDisplay.innerHTML = '標高: データなし';
        }

        // 5秒後に非表示
        setTimeout(() => {
            elevationDisplay.style.display = 'none';
        }, 5000);
    });
}

// 使用例:
// map.on('load', () => {
//     setupElevationClick(map);
// });
