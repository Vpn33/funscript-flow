import * as oflowPkg from 'oflow';
import { StreamingFunscriptProcessor } from './utils/streamPulse';
import {
    AudioReactiveAnalyzer,
    AudioPowerController,
    computeAudioTargets,
    computePowerRatios,
    effectiveSmoothing,
} from './utils/audioReactive';
import {
    DEFAULT_STREAM_CONFIG,
    STREAM_SLIDERS,
    STREAM_FLIP,
    STREAM_START_KEYS,
    STREAM_CONFIG_STORAGE_KEY,
    STREAM_MODES_STORAGE_KEY,
    STREAM_ACTIVE_MODE_STORAGE_KEY,
    HOWL_CONFIG_STORAGE_KEY,
    BUILTIN_STREAM_MODES,
    STREAM_CONFIG_KEYS,
    AUDIO_SYNC_LIVE_KEYS,
    mergeStreamModes,
} from './utils/streamSettings';
import { createStreamPanel } from './utils/streamPanel';
import { matchListenerUrl } from './utils/urlMatch';

const injectScript = (filePath, tag) => {
    const node = document.getElementsByTagName(tag)[0];
    if (!node) {
        console.warn('FunScript Flow: 未找到注入节点', tag);
        return false;
    }
    const script = document.createElement('script');
    script.setAttribute('type', 'text/javascript');
    script.setAttribute('src', filePath);
    script.setAttribute('id', 'flow-bridge-js');
    node.appendChild(script);
    return true;
};

// 通知后台更新当前标签页的工具栏徽标
// enabled：已成功注入桥接脚本时显示“ON”，其余页面清除
function updateActionBadge(page, listenerId = '') {
    try {
        chrome.runtime.sendMessage({ type: 'set-action-badge', listenerId, page }, () => {
            // 读取 lastError，避免扩展重载后旧页面报“消息端口已关闭”
            void chrome.runtime.lastError;
        });
    } catch (error) {
        console.warn('FunScript Flow: 更新徽标状态失败:', error);
    }
};

function getTopDomain() {
    const currentDomain = window.location.host.toLowerCase();
    const domainParts = currentDomain.split('.');
    const topLevelDomain = domainParts[domainParts.length - 2];
    const secondLevelDomain = domainParts[domainParts.length - 1];
    const topDomain = topLevelDomain + '.' + secondLevelDomain;

    return topDomain;
}

const currentUrl = new URL(window.location.href);
// 获取 Origin 
const origin = currentUrl.origin;

// 获取 Referer (通常防盗链需要的是当前页面的完整 URL，而不是 document.referrer)
const referer = currentUrl.href;
const page = {
    origin,
    referer,
    cookie: document.cookie
};

const topDomain = getTopDomain();
let injected = false;
let pathname = window.location.href.replace(window.location.origin, '');

// 只处理 xvideos.com域名
if (topDomain === 'xvideos.com' && pathname.match(/\/video.\w+\/\w+/)) {
    injected = injectScript(chrome.runtime.getURL('xvdos.js'), 'body');
}
if (topDomain === 'pornhub.com' && pathname.match(/view_video.php\?viewkey=\w+/)) {
    injected = injectScript(chrome.runtime.getURL('phub.js'), 'body') || injected;
}
if ((topDomain === 'xhamster.com' || topDomain === 'xhzone.life') && pathname.match(/\/videos\/\w+/)) {
    injected = injectScript(chrome.runtime.getURL('xhm.js'), 'body') || injected;
}
if (topDomain === 'x.com' && pathname.match(/\/\w+\/status\/\w+/)) {
    injected = injectScript(chrome.runtime.getURL('xcom.js'), 'body') || injected;
}
if (topDomain === 'redtube.com' && pathname.match(/\/\w+/)) {
    injected = injectScript(chrome.runtime.getURL('redt.js'), 'body') || injected;
}
if (topDomain === 'hanime1.me' && pathname.match(/\/watch\?v=\w+/)) {
    injected = injectScript(chrome.runtime.getURL('hanime.js'), 'body') || injected;
}
if (topDomain === 'crazyshit.com' && pathname.match(/\/cnt\/medias\/\w+/)) {
    injected = injectScript(chrome.runtime.getURL('crst.js'), 'body') || injected;
}

if (injected) {
    // 注入成功后在工具栏图标上显示“ON”徽标，其余页面清除徽标
    updateActionBadge(page);
}

// 监听桥接脚本回传的数据
const handleMessage = async (event) => {
    // 如果是注入脚本的消息
    if (event.data.type === 'get-xv-info') {
        try {
            // 消息格式 { type: 'get-xv-info', data: [ { videoTitle: '视频标题', videoUrl: window['html5player'].sUrlLow, quality: 'low', format: 'mp4' } ] }
            chrome.runtime.sendMessage({ type: 'video-info', data: event.data, pageInfo: page });
        } catch (error) {
            console.error('Error in message handler:', error);
        } finally {
            // window.removeEventListener('message', handleMessage);
            // 如果需要删除注入的脚本就删除，这里不需要 先注释掉
            // script.remove();
        }
    }
};

window.addEventListener('message', handleMessage);

// ===================== 源网页流式同步 (streamWithSourcePage) =====================
const LISTENER_STORAGE_KEY = 'funscript_listeners_list';
const STREAM_IDLE_RESTART_MS = 4000;

const VideoFlow =
    oflowPkg.VideoFlow ||
    (oflowPkg.default && oflowPkg.default.VideoFlow) ||
    oflowPkg.default;

// 流式参数默认值与分析参数相互独立，统一来自 streamSettings，页面保存的配置会覆盖它
const DEFAULT_SOURCE_STREAM_CONFIG = { ...DEFAULT_STREAM_CONFIG };

const STREAM_LIVE_KEYS = [
    ...STREAM_SLIDERS.map((slider) => slider.key),
    STREAM_FLIP.key,
    ...AUDIO_SYNC_LIVE_KEYS,
];

let persistConfigTimer = null;

// 共享参数统一经由 background 使用 chrome.storage.sync 读写
// （移动端 content 脚本里的 chrome.storage.local 不可靠，background 的 sync 实测可用）
function storageSharedGet(keys) {
    return new Promise((resolve) => {
        try {
            if (typeof chrome === 'undefined' || !chrome.runtime) { resolve({}); return; }
            chrome.runtime.sendMessage(
                { type: 'shared-storage-get', keys: Array.isArray(keys) ? keys : [keys] },
                (response) => {
                    if (chrome.runtime.lastError) { resolve({}); return; }
                    resolve(response && response.success ? (response.data || {}) : {});
                }
            );
        } catch (error) {
            resolve({});
        }
    });
}

function storageSharedSet(items) {
    try {
        if (typeof chrome === 'undefined' || !chrome.runtime) return;
        chrome.runtime.sendMessage({ type: 'shared-storage-set', items }, () => {
            void chrome.runtime.lastError;
        });
    } catch (_) { }
}

function snapshotStreamConfig(config) {
    const snapshot = {};
    for (const key of STREAM_CONFIG_KEYS) snapshot[key] = config[key];
    return snapshot;
}

// 面板调整参数后写回存储（防抖）；不做实时监听同步，刷新页面后读取同一份值
function persistStreamConfig(config) {
    clearTimeout(persistConfigTimer);
    persistConfigTimer = setTimeout(() => {
        storageSharedSet({ [STREAM_CONFIG_STORAGE_KEY]: snapshotStreamConfig(config) });
    }, 800);
}

// 只持久化自定义模式（内置模式不落盘）
function saveCustomStreamModes(modesState) {
    const custom = modesState.list
        .filter((mode) => !mode.builtin)
        .map((mode) => ({ id: mode.id, name: mode.name, config: snapshotStreamConfig(mode.config) }));
    storageSharedSet({ [STREAM_MODES_STORAGE_KEY]: custom });
}

function saveActiveStreamMode(modesState) {
    storageSharedSet({ [STREAM_ACTIVE_MODE_STORAGE_KEY]: modesState.activeId });
}

function sendToBackground(message) {
    return new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage(message, (response) => {
                if (chrome.runtime.lastError) {
                    resolve({ success: false, error: chrome.runtime.lastError.message });
                    return;
                }
                resolve(response || { success: false, error: '无响应' });
            });
        } catch (error) {
            resolve({ success: false, error: error.message });
        }
    });
}

const callHowlApi = (endpoint, data = {}) => sendToBackground({ action: 'howl_api', endpoint, data });

// 与扩展页面一致：支持普通包含、通配符（*）与正则，见 utils/urlMatch

// 与扩展页面 handleCalculated 一致：减去均值背景后取最大分量
function computeVelocity(direction) {
    if (!direction) return 0;
    if (direction.zones && direction.zones.length > 0) {
        const bgU = direction.u;
        const bgV = direction.v;
        let maxAbsSpeed = 0;
        let velocity = 0;
        for (const zone of direction.zones) {
            const du = zone.u - bgU;
            const dv = zone.v - bgV;
            const absU = Math.abs(du);
            const absV = Math.abs(dv);
            const speed = absV > absU ? dv : du;
            const absSpeed = Math.max(absU, absV);
            if (absSpeed > maxAbsSpeed) {
                maxAbsSpeed = absSpeed;
                velocity = speed;
            }
        }
        return velocity;
    }
    return Math.abs(direction.v) > Math.abs(direction.u) ? direction.v : direction.u;
}

// 在源网页内实时计算光流并推送到设备
class SourcePageStreamer {
    constructor(video, streamConfig) {
        this.video = video;
        this.config = streamConfig;
        this.processor = null;
        this.flow = null;
        this.timer = null;
        this.baseTimeMs = null;
        this.pulseIndex = 0;
        this.lastPulseAt = 0;
        this.lastErrorAt = 0;
        this.lastRestartAt = 0;
        this.restarting = false;
        this.running = false;
        // 音频同步
        this.audio = null;
        this.spectrum = null;
        this.audioGestureHandler = null;
        this.power = new AudioPowerController({
            callApi: async (endpoint, data) => {
                const result = await callHowlApi(endpoint, data);
                if (!result || !result.success) throw new Error((result && result.error) || '请求失败');
                return result.data;
            },
            onLog: (message, level) => (level === 'warn'
                ? this.warn(message)
                : console.log(`FunScript Flow: ${message}`)),
        });
    }

    buildStartPayload() {
        return {
            pulse_rate_hz: Math.max(1, Math.round(this.config.pulseRateHz)),
            buffer_size: Math.max(2, Math.round(this.config.bufferSize)),
            interpolate: !!this.config.interpolate,
            title: document.title || 'Source page',
        };
    }

    async start() {
        if (this.running) return;
        this.video.setAttribute('crossorigin', 'anonymous');
        // 等待视频加载完成 (readyState >= 2: HAVE_CURRENT_DATA)
        if (!this.video || this.video.readyState < 2) {
            await new Promise((resolve) => {
                const handler = () => {
                    this.video.removeEventListener('waiting', handler);
                    this.video.removeEventListener('error', handler);
                    resolve();
                };
                this.video.addEventListener('waiting', handler);
                this.video.addEventListener('error', handler);
            });
        }

        this.running = true;

        const result = await callHowlApi('/start_stream', this.buildStartPayload());
        if (!result.success) {
            this.running = false;
            this.warn(`启动流式输出失败: ${result.error}`);
        }
        if (!this.running) return;

        this.processor = new StreamingFunscriptProcessor({
            detrendWindow: this.config.detrendWindow,
            normWindow: this.config.normWindow,
            amplitudeWindow: this.config.amplitudeWindow,
            volume: this.config.volume,
            freqEnergyProportion: this.config.freqEnergyProportion,
            directionalFreqShift: this.config.directionalFreqShift,
            flipDirectionalFreqShift: this.config.flipDirectionalFreqShift,
            positionalEffectStrength: this.config.positionalEffectStrength,
        });
        this.baseTimeMs = null;
        this.pulseIndex = 0;
        this.lastPulseAt = 0;
        this.lastErrorAt = 0;
        this.lastRestartAt = 0;

        this.ensureAudio();

        if (!this.startFlow()) {
            this.stop('无法读取视频帧');
            return;
        }

        this.timer = setInterval(() => this.tick(), 10);
        console.log('FunScript Flow: 源网页流式输出已启动。');
    }

    startFlow() {
        try {
            this.flow = new VideoFlow(this.video);
            this.flow.onCalculated((direction) => this.onFlow(direction));
            this.flow.startCapture();
            return true;
        } catch (error) {
            console.warn('FunScript Flow: 启动光流采集失败。', error);
            return false;
        }
    }

    // 悬浮面板实时参数：交给合成器做渐变平滑
    setLiveOptions(partial = {}) {
        // 音频同步开关 / 参数变化
        if ('audioSyncEnabled' in partial) {
            if (partial.audioSyncEnabled && this.config.audioSyncEnabled) this.ensureAudio();
            else if (!partial.audioSyncEnabled) this.disableAudio();
        }
        if ('audioSpectrumEnabled' in partial || 'audioSyncEnabled' in partial) this.updateSpectrumVisibility();
        if (('audioSmoothing' in partial || 'audioSmoothingEnabled' in partial) && this.audio) {
            this.audio.setSmoothing(effectiveSmoothing(this.config));
        }
        if ('audioPowerEnabled' in partial) {
            if (partial.audioPowerEnabled && this.config.audioSyncEnabled) {
                this.power.prepare(this.config.audioPowerFromZero);
            } else {
                this.power.restore();
            }
        }
        if ('audioPowerFromZero' in partial) this.power.setBase(partial.audioPowerFromZero);

        if (!this.processor) return;
        const live = {};
        for (const key of STREAM_LIVE_KEYS) {
            if (key in partial) live[key] = partial[key];
        }
        this.processor.setOptions(live);
    }

    // 参数整体重置后应用：实时参数立即生效，起始参数触发重建
    applyConfig(force = false) {
        if (!this.running && !force) return;
        const live = {};
        for (const key of STREAM_LIVE_KEYS) live[key] = this.config[key];
        this.setLiveOptions(live);
        this.restart('参数重置');
    }

    // ===== 音频同步 =====
    // 创建可拖动的悬浮频谱图（类似悬浮组件）
    ensureSpectrum() {
        if (this.spectrum) return this.spectrum;
        const video = this.video;
        if (!video) return null;
        // 初始定位：跟随悬浮组件位置，显示在组件下方
        const panelHost = document.getElementById('funscript-flow-stream-panel');
        let targetLeft, targetTop, panelWidth;

        // 创建频谱图宿主（使用 Shadow DOM 隔离样式）
        const host = document.createElement('div');
        host.id = 'funscript-flow-spectrum';
        host.className = 'ff-spectrum-host';
        host.style.cssText = `
            position: fixed;
            z-index: 2147483647;
            background: #000;
            border-radius: 6px;
            overflow: hidden;
            box-shadow: 0 4px 12px rgba(0,0,0,0.5);
            user-select: none;
            touch-action: none;
        `;

        // 创建 Shadow DOM
        const shadow = host.attachShadow({ mode: 'open' });

        // 创建内部结构：标题栏 + 频谱画布
        const header = document.createElement('div');
        header.className = 'ff-spectrum-header';
        header.style.cssText = `
            height: 32px;
            background: linear-gradient(180deg, #2a2a2a 0%, #1a1a1a 100%);
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 8px;
            cursor: grab;
            border-radius: 6px 6px 0 0;
        `;

        // 标题文字
        const title = document.createElement('span');
        title.textContent = '音频频谱';
        title.style.cssText = 'color: #ddd; font-size: 12px; font-weight: 500;';
        header.appendChild(title);

        // 关闭按钮
        const closeBtn = document.createElement('button');
        closeBtn.className = 'ff-spectrum-close';
        closeBtn.innerHTML = '&times;';
        closeBtn.style.cssText = `
            width: 24px;
            height: 24px;
            border: none;
            background: transparent;
            color: #aaa;
            font-size: 18px;
            cursor: pointer;
            border-radius: 4px;
            display: flex;
            align-items: center;
            justify-content: center;
        `;
        closeBtn.addEventListener('click', () => this.spectrum.hideSpectrum());
        header.appendChild(closeBtn);

        // 频谱内容区
        const content = document.createElement('div');
        content.style.cssText = 'height: calc(80px - 32px);';

        // 画布容器（保持宽度与视频一致）
        const canvasWrap = document.createElement('div');
        canvasWrap.style.cssText = `
            width: ${panelWidth}px;
            height: 100%;
            background: #000;
        `;

        // Canvas 元素
        const canvas = document.createElement('canvas');
        canvas.id = 'funscript-flow-spectrum-canvas';
        canvas.style.cssText = 'width: 100%; height: 100%; display: block;';
        canvasWrap.appendChild(canvas);
        content.appendChild(canvasWrap);
        shadow.appendChild(header);
        shadow.appendChild(content);



        if (panelHost) {
            const panelRect = panelHost.getBoundingClientRect();
            targetLeft = panelRect.left;
            targetTop = panelRect.bottom + 8;
            panelWidth = panelRect.width;
        } else {
            // 如果悬浮组件不存在，使用视频位置作为后备
            const videoRect = video.getBoundingClientRect();
            targetLeft = videoRect.left;
            targetTop = videoRect.bottom + 8;
            panelWidth = Math.max(videoRect.width, 320);
        }

        host.style.left = `${targetLeft}px`;
        host.style.top = `${targetTop}px`;
        host.style.width = `${panelWidth}px`;
        host.style.height = '80px';

        // ===== 简化拖动逻辑 =====
        let dragging = false;
        let offsetX = 0, offsetY = 0;

        const onPointerDown = (e) => {
            if (e.target.closest('.ff-spectrum-close') || e.button !== 0) return;
            host.style.left = `${host.offsetLeft}px`;
            host.style.top = `${host.offsetTop}px`;
            host.style.right = 'auto';
            dragging = true;
            offsetX = e.clientX - host.offsetLeft;
            offsetY = e.clientY - host.offsetTop;
            e.preventDefault();
        };

        const onPointerMove = (e) => {
            if (!dragging) return;
            const maxL = Math.max(0, window.innerWidth - host.offsetWidth);
            const maxT = Math.max(0, window.innerHeight - host.offsetHeight);
            host.style.left = `${Math.max(0, Math.min(maxL, e.clientX - offsetX))}px`;
            host.style.top = `${Math.max(0, Math.min(maxT, e.clientY - offsetY))}px`;
        };

        const onPointerUp = () => { dragging = false };

        header.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);

        // 将频谱图添加到 body（确保它出现在 DOM 中）
        if (!document.documentElement.contains(host)) {
            document.documentElement.appendChild(host);
        }

        // 保存频谱信息
        this.spectrum = {
            host,
            canvas,
            onPointerDown,
            onPointerMove,
            onPointerUp,
            hideSpectrum: () => {
                host.style.display = 'none';
            },
            showSpectrum: () => {
                host.style.display = 'block';
            }
        };

        this.updateSpectrumVisibility();
        return this.spectrum;
    }

    setSpectrumVisible(visible) {
        if (!this.spectrum) return;
        this.spectrum.host.style.display = visible ? 'block' : 'none';
    }

    updateSpectrumVisibility() {
        if (!this.spectrum) return;
        // 基于配置决定是否显示频谱图（与视频播放状态无关）
        const visible = !!(this.config.audioSyncEnabled && this.config.audioSpectrumEnabled);
        if (visible) {
            this.spectrum.showSpectrum();
        } else {
            this.spectrum.hideSpectrum();
        }
    }

    // 源网页里音频必须保持在声卡上可听；等待用户手势后再接入，避免 AudioContext 挂起导致视频没声音
    ensureAudio() {
        if (!this.config.audioSyncEnabled) return;
        if (this.audio) {
            this.audio.start();
            this.audio.setSmoothing(effectiveSmoothing(this.config));
            this.updateSpectrumVisibility();
            return;
        }

        const hasActivation = typeof navigator !== 'undefined' &&
            navigator.userActivation && navigator.userActivation.hasBeenActive;
        if (!hasActivation) {
            if (!this.audioGestureHandler) {
                this.audioGestureHandler = () => {
                    window.removeEventListener('pointerdown', this.audioGestureHandler, true);
                    window.removeEventListener('keydown', this.audioGestureHandler, true);
                    this.audioGestureHandler = null;
                    if (this.running) this.ensureAudio();
                };
                window.addEventListener('pointerdown', this.audioGestureHandler, true);
                window.addEventListener('keydown', this.audioGestureHandler, true);
            }
            return;
        }

        try {
            const spectrum = this.ensureSpectrum();
            const analyzer = new AudioReactiveAnalyzer();
            analyzer.attach(this.video, { connectSpeakers: true, canvas: spectrum ? spectrum.canvas : null }, { mode: 10 });
            analyzer.setSmoothing(effectiveSmoothing(this.config));
            this.audio = analyzer;
            this.updateSpectrumVisibility();
            console.log('FunScript Flow: 音频同步已启用。');
            if (this.config.audioPowerEnabled) this.power.prepare(this.config.audioPowerFromZero);
        } catch (error) {
            this.audio = null;
            this.warn(`音频同步启用失败: ${error.message || error}`);
        }
    }

    disableAudio() {
        if (this.processor) this.processor.setModulation({ volume: null, freqBias: 0 });
        this.power.restore();
        if (this.audio) this.audio.stop();
        // 根据配置决定是否显示频谱图：如果开启了音频同步和频谱，即使停止播放也保持显示
        const shouldShowSpectrum = !!(this.config.audioSyncEnabled && this.config.audioSpectrumEnabled);
        this.setSpectrumVisible(shouldShowSpectrum);
        if (this.audioGestureHandler) {
            window.removeEventListener('pointerdown', this.audioGestureHandler, true);
            window.removeEventListener('keydown', this.audioGestureHandler, true);
            this.audioGestureHandler = null;
        }
    }

    applyAudioModulation() {
        if (!this.processor) return;
        if (!this.config.audioSyncEnabled || !this.audio) {
            this.processor.setModulation({ volume: null, freqBias: 0 });
            return;
        }

        const data = this.audio.read();
        const targets = computeAudioTargets(data, this.config);
        // 只在对应开关开启时才应用调制
        this.processor.setModulation({
            volume: this.config.audioVolumeEnabled ? targets.volume : null,
            freqBias: this.config.audioFreqEnabled ? targets.freqBias : 0,
        });
        if (this.config.audioPowerEnabled) {
            // 使用用户在 UI 上设置的输入增益（如果没有开启增益，默认给 0.5）
            const powerGain = this.config.audioGainEnabled ? this.config.audioGain : 0.5;
            const safeTargets = {
                ...targets,
                low: Math.min(1, data.low * powerGain),
                high: Math.min(1, data.high * powerGain)
            };

            // 获取当前配置的平滑值（如果开启了平滑，否则用默认值 0.5）
            const smoothValue = this.config.audioSmoothingEnabled ? this.config.audioSmoothing : 0.5;

            // 依然使用你原版的 computePowerRatios 来计算比例，保留原有映射逻辑
            const ratios = computePowerRatios(safeTargets, this.config);
            this.power.update(ratios, this.config.audioPowerDepth, smoothValue);
        }
    }

    onFlow(direction) {
        if (!this.running || !this.processor) return;
        const video = this.video;
        if (!video || video.paused || video.ended || video.readyState < 3) return;

        const tMs = video.currentTime * 1000;
        this.processor.addSample(tMs, computeVelocity(direction));
        if (this.baseTimeMs === null) {
            this.baseTimeMs = tMs;
            this.pulseIndex = 0;
            this.lastPulseAt = Date.now();
        }
    }

    tick() {
        if (!this.running || !this.processor || this.restarting) return;
        if (this.baseTimeMs === null) return;
        const video = this.video;
        if (!video) return;

        // 音频同步：每帧更新音量 / 频率 / 电源调制
        this.applyAudioModulation();

        const intervalMs = 1000 / Math.max(1, Math.round(this.config.pulseRateHz));
        const nowMs = video.currentTime * 1000;
        const pulses = [];

        let guard = 0;
        while (nowMs - this.baseTimeMs >= this.pulseIndex * intervalMs && guard < 120) {
            pulses.push(this.processor.getPulseAt(this.baseTimeMs + this.pulseIndex * intervalMs));
            this.pulseIndex++;
            guard++;
        }
        if (pulses.length === 0) return;

        // 缓冲时视频时间冻结，设备端长时间收不到脉冲会断开，恢复时先重建连接
        if (this.lastPulseAt > 0 && Date.now() - this.lastPulseAt > STREAM_IDLE_RESTART_MS) {
            this.lastPulseAt = Date.now();
            this.restart('视频缓冲导致长时间无脉冲');
            return;
        }

        this.lastPulseAt = Date.now();
        callHowlApi('/stream_pulse', { pulses }).then((result) => {
            if (!result.success) this.onPulseFailed(result.error);
        });
    }

    onPulseFailed(error) {
        const now = Date.now();
        if (now - this.lastErrorAt < 2000) return;
        this.lastErrorAt = now;
        this.warn(`推送脉冲失败: ${error}`);
        this.restart('推送脉冲失败');
    }

    async restart(reason) {
        if (!this.running || this.restarting) return;
        const now = Date.now();
        if (now - this.lastRestartAt < 2000) return;

        this.restarting = true;
        this.lastRestartAt = now;
        this.warn(`流式连接可能已断开（${reason}），正在重建…`);
        try {
            const result = await callHowlApi('/start_stream', this.buildStartPayload());
            if (result.success) {
                this.lastPulseAt = Date.now();
                console.log('FunScript Flow: 源网页流式连接已重建。');
            } else {
                this.warn(`重建流式连接失败: ${result.error}`);
            }
        } finally {
            this.restarting = false;
        }
    }

    stop(reason) {
        if (!this.running) return Promise.resolve();
        this.running = false;
        if (this.timer) { clearInterval(this.timer); this.timer = null; }
        if (this.flow) {
            try { this.flow.stopCapture(); } catch (_) { }
            this.flow = null;
        }
        // 音频同步：停止调制并恢复设备原电源强度（分析器保留，避免切断网页音频）
        this.disableAudio();
        this.processor = null;
        this.baseTimeMs = null;
        this.pulseIndex = 0;
        console.log(`FunScript Flow: 源网页流式输出已停止（${reason}）。`);
        return callHowlApi('/stop_stream', {});
    }

    async seek() {
        if (!this.running) return;
        await this.stop('跳转进度');
        await this.start();
    }

    warn(message) {
        console.warn(`FunScript Flow: ${message}`);
    }
}

// 绑定视频事件：播放→开始流式，暂停/结束→停止流式，跳转→重建流式
const boundSourceVideos = new WeakSet();

function bindSourcePageStreaming(selector, streamConfig, modesState, howlStatus) {
    let streamer = null;
    let boundVideo = null;
    let panel = null;

    const getStreamer = () => {
        if (!streamer) streamer = new SourcePageStreamer(boundVideo, streamConfig);
        return streamer;
    };

    // 应用一组参数（切换模式 / 扩展页面同步共用）
    const applyConfigValues = (next, reason) => {
        if (!next) return;
        const live = {};
        let hasLive = false;
        let startChanged = false;
        let changed = false;
        for (const key of STREAM_LIVE_KEYS) {
            if (next[key] !== undefined && next[key] !== streamConfig[key]) {
                live[key] = next[key];
                hasLive = true;
            }
        }
        for (const key of STREAM_START_KEYS) {
            if (next[key] !== undefined && next[key] !== streamConfig[key]) startChanged = true;
        }
        for (const key of STREAM_CONFIG_KEYS) {
            if (next[key] !== undefined && next[key] !== streamConfig[key]) {
                streamConfig[key] = next[key];
                changed = true;
            }
        }
        if (!changed) return;
        if (hasLive && streamer) streamer.setLiveOptions(live);
        if (startChanged && streamer && streamer.running) streamer.restart(reason);
        if (panel) panel.setConfig(streamConfig);
    };

    // 源网页参数面板：参数双向同步，并支持模式保存
    const ensurePanel = () => {
        if (panel) return;
        panel = createStreamPanel({
            config: streamConfig,
            modes: modesState.list,
            activeModeId: modesState.activeId,
            getStatus: () => {
                // 每秒获取一次状态
                callHowlApi('/status').then((response) => {
                    if (response.success) {
                        howlStatus.connected = true;
                        Object.assign(howlStatus, response.data);
                    } else {
                        howlStatus.connected = false;
                    }
                    panel.initHowlStatus();
                })
                if (streamer && streamer.running) return '流式运行中';
                if (!boundVideo) return '等待视频';
                return boundVideo.paused ? '未播放' : '准备中';
            },
            onLiveChange: (partial) => {
                Object.assign(streamConfig, partial);
                if (streamer) streamer.setLiveOptions(partial);
                persistStreamConfig(streamConfig);
            },
            onStartChange: (partial) => {
                const changed = Object.keys(partial).some(
                    (key) => STREAM_START_KEYS.includes(key) && streamConfig[key] !== partial[key]
                );
                Object.assign(streamConfig, partial);
                if (changed && streamer && streamer.running) streamer.restart('参数调整');
                persistStreamConfig(streamConfig);
            },
            onReset: (next) => {
                Object.assign(streamConfig, next);
                if (streamer) streamer.applyConfig();
                persistStreamConfig(streamConfig);
            },
            onToggle: async () => {
                if (!streamer) return;  // 如果还没有创建 streamer，不执行任何操作
                if (!streamer.running) {
                    await streamer.start();
                } else {
                    await streamer.stop('面板切换停止');
                }
            },
            onRetryFlow: async () => {
                if (!streamer) return;
                streamer.warn('光流加载失败，正在重试…');
                await streamer.stop('手动重试光流');
                await streamer.start();
            },
            onModeSelect: (id) => {
                const mode = modesState.list.find((item) => item.id === id);
                if (!mode) return;
                modesState.activeId = id;
                saveActiveStreamMode(modesState);
                applyConfigValues(mode.config, '切换模式');
                persistStreamConfig(streamConfig);
                if (panel) panel.setModes(modesState.list, modesState.activeId);
            },
            onModeSave: () => {
                const mode = modesState.list.find((item) => item.id === modesState.activeId);
                if (!mode || mode.builtin) return;
                mode.config = snapshotStreamConfig(streamConfig);
                saveCustomStreamModes(modesState);
                if (panel) panel.setModes(modesState.list, modesState.activeId);
            },
            onModeSaveAs: (name) => {
                const id = 'custom_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
                modesState.list.push({
                    id,
                    name,
                    builtin: false,
                    config: snapshotStreamConfig(streamConfig),
                });
                modesState.activeId = id;
                saveCustomStreamModes(modesState);
                saveActiveStreamMode(modesState);
                if (panel) panel.setModes(modesState.list, modesState.activeId);
            },
            onModeDelete: () => {
                const mode = modesState.list.find((item) => item.id === modesState.activeId);
                if (!mode || mode.builtin) return;
                modesState.list = modesState.list.filter((item) => item.id !== mode.id);
                const fallback = modesState.list[0];
                modesState.activeId = fallback ? fallback.id : '';
                saveCustomStreamModes(modesState);
                saveActiveStreamMode(modesState);
                if (panel) panel.setModes(modesState.list, modesState.activeId);
            },
            howlStatus,
            onHowlChange: async ({ key, value }) => {
                // 处理悬浮组件中howl的checkbox和滑块请求howl接口
                const attr = key.split('.')[1];
                let api = '';
                let payload = {};
                if (key.indexOf('player') !== -1) {
                    api = '/' + key;
                } else if (attr.indexOf('power') !== -1) {
                    payload[attr] = value;
                    api = '/set_power';
                } else {
                    api = '/set_' + attr;
                    payload.value = value;
                }
                callHowlApi(api, payload).then((response) => {
                    if (response.success) {
                        howlStatus.connected = true;
                        Object.assign(howlStatus, response.data)
                        return howlStatus;
                    }
                    return Promise.reject(response);
                }).catch((error) => {
                    console.warn(`音频电源强度推送失败：${error.message || error}`, 'warn')
                })
            }
        });
    };

    const attach = (video) => {
        if (!video || video === boundVideo || boundSourceVideos.has(video)) return;
        ensurePanel();

        boundSourceVideos.add(video);
        boundVideo = video;
        streamer = null;

        video.addEventListener('play', async () => {
            if (streamer) streamer.applyConfig(true);
            getStreamer().start();
            panel.startStatusTimer();
        });
        video.addEventListener('pause', () => {
            if (streamer) streamer.stop('视频已暂停');
            panel.stopStatusTimer();
        });
        video.addEventListener('ended', () => {
            if (streamer) streamer.stop('视频播放结束');
            panel.stopStatusTimer();
        });
        video.addEventListener('seeked', () => {
            if (streamer && !video.paused) streamer.seek();
        });

        // 页面加载时视频可能已经在播放（自动播放）
        if (!video.paused && !video.ended) {
            getStreamer().start();
            panel.startStatusTimer();
        }
        // 根据配置决定是否显示频谱图：如果开启了音频同步和频谱，即使停止播放也保持显示
        const shouldShowSpectrum = !!(streamConfig.audioSyncEnabled && streamConfig.audioSpectrumEnabled);
        if (shouldShowSpectrum) {
            getStreamer().ensureSpectrum();
        }
    };

    const existing = document.querySelector(selector);
    if (existing) {
        attach(existing);
        return;
    }

    // 视频元素可能晚于 document_end 才插入（懒加载 / SPA）
    const observer = new MutationObserver(() => {
        const found = document.querySelector(selector);
        if (found) {
            observer.disconnect();
            attach(found);
        }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });


}

async function initSourcePageStreaming(page) {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    const [listenerStore, streamStore, modesStore, activeStore] = await Promise.all([
        storageSharedGet(LISTENER_STORAGE_KEY),
        storageSharedGet(STREAM_CONFIG_STORAGE_KEY),
        storageSharedGet(STREAM_MODES_STORAGE_KEY),
        storageSharedGet(STREAM_ACTIVE_MODE_STORAGE_KEY),
    ]);

    // 监听器是数组；兼容旧版单条规则对象，以及数组被序列化成 {0:..,1:..} 的情况
    const rawListeners = listenerStore[LISTENER_STORAGE_KEY];
    let listeners = [];
    if (Array.isArray(rawListeners)) {
        listeners = rawListeners;
    } else if (rawListeners && typeof rawListeners === 'object') {
        if (typeof rawListeners.url === 'string') {
            listeners = [rawListeners];
        } else {
            listeners = Object.values(rawListeners).filter(
                (item) => item && typeof item === 'object' && typeof item.url === 'string'
            );
        }
    }
    if (listeners.length === 0) return;

    const streamConfig = { ...DEFAULT_SOURCE_STREAM_CONFIG, ...(streamStore[STREAM_CONFIG_STORAGE_KEY] || {}) };
    const modesState = {
        list: mergeStreamModes(modesStore[STREAM_MODES_STORAGE_KEY]),
        activeId: activeStore[STREAM_ACTIVE_MODE_STORAGE_KEY] || BUILTIN_STREAM_MODES[0].id,
    };
    // Howl 状态监控相关响应式数据
    let howlStatus = {
        connected: false,
        options: {
            power_a: 0,
            power_b: 0,
            power_a_limit: 100,
            power_b_limit: 100,
            mute: false,
            auto_increase_power: false,
            swap_channels: false
        },
        player: {
            playing: false,
            position: 0,
            title: '',
            duration: 0
        }
    };

    const pageUrl = window.location.href;
    const boundSelectors = new Set();

    for (const item of listeners) {
        if (!item || !item.videoSelector) continue;
        if (!matchListenerUrl(item.url, pageUrl)) continue;
        if (boundSelectors.has(item.videoSelector)) continue;
        // 如果不是流式页面，就走插件解析
        if (item.streamWithSourcePage) {
            // 如果是流式页面，就绑定视频元素
            boundSelectors.add(item.videoSelector);
            bindSourcePageStreaming(item.videoSelector, streamConfig, modesState, howlStatus);
        }
        // 如果找到了匹配项就发消息
        updateActionBadge(page, item.id);
    }
}

// const getHowlStatus = async (howlStatus) => {
//     const howlConfStore = await storageSharedGet(HOWL_CONFIG_STORAGE_KEY);
//     const howlConfig = howlConfStore[HOWL_CONFIG_STORAGE_KEY];
//     if (howlConfig && howlConfig.howlEnabled === true && howlConfig.serverAddress && howlConfig.howlKey) {
//         const response = await callHowlApi('/status', {});
//         if (response.success === true) {
//             howlStatus.connected = true;
//         }
//         Object.assign(howlStatus, response.data);
//     }
// };

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSourcePageStreaming, { once: true });
} else {
    initSourcePageStreaming(page);
}
