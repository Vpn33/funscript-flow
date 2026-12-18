// 源网页悬浮参数面板（纯 JS + Shadow DOM，避免被网页样式/CSP 影响）
import { DEFAULT_STREAM_CONFIG, STREAM_SLIDERS, STREAM_FLIP, AUDIO_SYNC_SLIDERS } from './streamSettings'

const HOST_ID = 'funscript-flow-stream-panel'

function formatValue(value, digits) {
    const num = Number(value)
    return Number.isFinite(num) ? num.toFixed(digits) : ''
}

function clampNumber(value, min, max) {
    const num = Number(value)
    if (!Number.isFinite(num)) return min
    return Math.min(max, Math.max(min, num))
}

/**
 * 在页面中注入可拖动的流式参数面板
 * @param {object} options
 * @param {object} options.config 初始参数（与流式处理器共享同一个对象）
 * @param {() => string} options.getStatus 返回状态文案
 * @param {(partial: object) => void} options.onLiveChange 实时参数变化
 * @param {(partial: object) => void} options.onStartChange 需要重建连接的参数变化
 * @param {(next: object) => void} options.onReset 点击重置默认
 * @param {() => void|Promise<void>} options.onToggle 开始/停止切换（可选）
 * @param {() => void|Promise<void>} options.onRetryFlow 重试光流采集（可选）
 * @param {Array<{id:string,name:string,builtin:boolean}>} options.modes 模式列表（可选）
 * @param {string} options.activeModeId 当前模式 id（可选）
 * @param {(id: string) => void} options.onModeSelect 切换模式（可选）
 * @param {() => void} options.onModeSave 覆盖保存当前模式（可选）
 * @param {(name: string) => void} options.onModeSaveAs 另存为新模式（可选）
 * @param {() => void} options.onModeDelete 删除当前模式（可选）
 * @param {object} options.howlStatus Howl 状态（可选）
 * @param {(status: object) => void|Promise<void>} options.onHowlChange Howl 状态变化回调（可选）
 */
export function createStreamPanel({
    config,
    getStatus,
    onLiveChange,
    onStartChange,
    onReset,
    onToggle,
    onRetryFlow,
    modes = [],
    activeModeId = '',
    onModeSelect,
    onModeSave,
    onModeSaveAs,
    onModeDelete,
    howlStatus,
    onHowlChange
}) {
    var statusTimer = null;
    const existing = document.getElementById(HOST_ID)
    if (existing) existing.remove()

    const host = document.createElement('div')
    host.id = HOST_ID
    host.style.cssText = `position:fixed;top:16px;right:16px;z-index:2147483647;opacity: ${config.opacity || 0.95}`
    const shadow = host.attachShadow({ mode: 'open' })

    const sliderHtml = STREAM_SLIDERS.map((slider) => `
        <div class="setting" data-key="${slider.key}">
            <div class="setting-head">
                <label>${slider.label}:</label>
                <span class="value" data-value="${slider.key}">${formatValue(config[slider.key], slider.digits)}</span>
            </div>
            <input type="range" min="${slider.min}" max="${slider.max}" step="${slider.step}"
                value="${config[slider.key]}" data-live="${slider.key}" />
            <div class="tip">${slider.tip}</div>
        </div>
    `).join('')

    const renderAudioSlider = (slider) => `
        <div class="setting" data-key="${slider.key}">
            <div class="setting-head">
                <label>${slider.label}:</label>
                <span class="value" data-value="${slider.key}">${formatValue(config[slider.key], slider.digits)}</span>
            </div>
            <input type="range" min="${slider.min}" max="${slider.max}" step="${slider.step}"
                value="${config[slider.key]}" data-live="${slider.key}" />
            <div class="tip">${slider.tip}</div>
        </div>
    `
    const audioSlider = (key) => {
        const slider = AUDIO_SYNC_SLIDERS.find((item) => item.key === key)
        return slider ? renderAudioSlider(slider) : ''
    }

    const PANEL_CSS = `
            .panel {
                all: initial;
                display: flex;
                flex-direction: column;
                box-sizing: border-box;
                width: 320px;
                max-height: 70vh;
                overflow: hidden;
                background: #1b1b1b;
                color: #e0e0e0;
                border: 1px solid #3a3a3a;
                border-radius: 8px;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                font-size: 12px;
                line-height: 1.4;
            }
            .panel.collapsed .body { display: none; }
            .header {
                display: flex;
                align-items: center;
                gap: 8px;
                flex: 0 0 auto;
                padding: 8px 10px;
                background: #242424;
                border-bottom: 1px solid #333;
                cursor: move;
                user-select: none;
                /* 移动端：禁用默认手势，交给拖动逻辑处理 */
                touch-action: none;
            }
            .title { font-size: 12px; font-weight: 600; color: #fff; flex: 0 0 auto; }
            .status { flex: 1; text-align: right; color: #8bc34a; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .icon-btn {
                all: unset;
                cursor: pointer;
                color: #aaa;
                font-size: 14px;
                line-height: 1;
                padding: 2px 6px;
                border-radius: 4px;
            }
            .icon-btn:hover { background: #333; color: #fff; }
            .toggle-btn { color: #8bc34a; }
            .retry-btn { color: #ff9800; }
            .panel.collapsed .toggle-btn,
            .panel.collapsed .retry-btn { display: none; }
            .body {
                display: flex;
                flex-direction: column;
                gap: 10px;
                flex: 1 1 auto;
                /* 允许在 flex 容器内收缩，滚动区域才会正确计算 */
                min-height: 0;
                box-sizing: border-box;
                padding: 10px;
                overflow-y: auto;
                -webkit-overflow-scrolling: touch;
                overscroll-behavior: contain;
            }
            .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
            .row label { color: #ccc; }
            .row input[type="number"] {
                all: initial;
                box-sizing: border-box;
                width: 70px;
                padding: 4px 6px;
                background: #111;
                color: #e0e0e0;
                border: 1px solid #3a3a3a;
                border-radius: 4px;
                font-family: inherit;
                font-size: 12px;
                text-align: right;
            }
            .check { display: flex; align-items: center; gap: 6px; color: #ccc; cursor: pointer; }
            .check input { margin: 0; }
            .opacity-row label { color: #aaa; font-size: 11px; }
            .opacity-row input[type="range"] {
                flex: 1;
                padding: 2px 4px;
                background: transparent;
            }
            .audio-section {
                display: flex;
                flex-direction: column;
                gap: 8px;
                padding-top: 8px;
                border-top: 1px solid #2c2c2c;
            }
            .audio-body { display: flex; flex-direction: column; gap: 8px; padding-left: 8px; }
            .audio-sub { display: flex; flex-direction: column; gap: 4px; padding-left: 4px; }
            .audio-sub .check { font-size: 11px; color: #aaa; }
            .mode-bar {
                display: flex;
                align-items: center;
                gap: 6px;
                padding-bottom: 8px;
                border-bottom: 1px solid #2c2c2c;
            }
            .mode-select {
                all: initial;
                box-sizing: border-box;
                flex: 1 1 auto;
                min-width: 0;
                padding: 4px 6px;
                background: #111;
                color: #e0e0e0;
                border: 1px solid #3a3a3a;
                border-radius: 4px;
                font-family: inherit;
                font-size: 12px;
                cursor: pointer;
            }
            .mode-select option { background: #111; color: #e0e0e0; }
            .mode-btn {
                all: initial;
                cursor: pointer;
                padding: 4px 8px;
                background: #333;
                color: #ddd;
                border: 1px solid #444;
                border-radius: 4px;
                font-family: inherit;
                font-size: 12px;
                white-space: nowrap;
            }
            .mode-btn:hover { background: #444; }
            .mode-btn:disabled { opacity: 0.4; cursor: not-allowed; }
            .mode-btn:disabled:hover { background: #333; }
            .footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid #333; padding-top: 8px; }
            .reset {
                all: initial;
                cursor: pointer;
                padding: 4px 10px;
                background: #333;
                color: #ddd;
                border: 1px solid #444;
                border-radius: 4px;
                font-family: inherit;
                font-size: 12px;
            }
            .reset:hover { background: #444; }
            .hint { color: #666; font-size: 11px; text-align: right; }
            .right-tools { font-weight: 1000; font-size: large;}
            .right-tools:hover { color: #fd0000ff; }
            .howl-header { display: flex; flex-direction: column; gap: 4px;}
            .howl-status { display: flex; flex-direction: column; align-items: center; gap: 4px; }
            .howl-status-item { display: flex; flex-direction: row;align-items: center; gap: 10px; }
            .btn-small {padding: 4px 10px; font-size: 12px;background: #333;color: #ddd;border: 1px solid #444;}
        }
    `

    shadow.innerHTML = `
        <div class="panel">
            <div class="header">
                <span class="title">FunScript Flow</span>
                <span class="status">等待播放</span>
                <button class="icon-btn toggle-btn" data-act="toggle" title="开始/停止">▶</button>
                <button class="icon-btn retry-btn" data-act="retry" title="重试光流" style="display:none">↻</button>
                <button class="icon-btn right-tools" data-act="min" title="收起">—</button>
                <button class="icon-btn right-tools" data-act="close" title="关闭">×</button>
            </div>
            <div class="header">
                <div class="howl-header">
                    <span class="title">Howl</span>
                    <span class="status">${howlStatus.connected ? '已连接' : '未连接'}</span>
                    <button class="btn btn-small getstatus-howl-btn" title="刷新状态">↻</button>
                </div>
                <div class="howl-status">
                    <div class="howl-status-item">
                        <div class="">
                            <label>A:</label>
                        </div>
                        <input type="range" min="0" max="${howlStatus.options.power_a_limit}" step="1"
                            value="${howlStatus.options.power_a}" data-howl="options.power_a" />
                          <span class="value" data-value="options.power_a">${howlStatus.options.power_a}</span> / ${howlStatus.options.power_a_limit}
                    </div>
                    <div class="howl-status-item">
                        <div class="">
                            <label>B:</label>
                        </div>
                        <input type="range" min="0" max="${howlStatus.options.power_b_limit}" step="1"
                            value="${howlStatus.options.power_b}" data-howl="options.power_b" />
                          <span class="value" data-value="options.power_b">${howlStatus.options.power_b}</span> / ${howlStatus.options.power_b_limit}
                    </div>
                    <div class="howl-status-item">
                        <label class="check"><input type="checkbox" data-howl="options.mute" ${howlStatus.options.mute ? 'checked' : ''} />静音</label>
                        <label class="check"><input type="checkbox" data-howl="options.auto_increase" ${howlStatus.options.auto_increase_power ? 'checked' : ''} />自动增加功率</label>
                        <label class="check"><input type="checkbox" data-howl="options.swap_channels" ${howlStatus.options.swap_channels ? 'checked' : ''}"/>交换通道</label>
                    </div>
                </div>
                <div>
                    <button class="icon-btn toggle-howl-btn" title="开始/停止">▶</button>
                </div>
            </div>
            <div class="body">
                <div class="row opacity-row" style="flex-direction: column; align-items: stretch; padding-bottom: 6px;">
                    <label style="margin-bottom: 4px; color: #aaa;">透明度:</label>
                    <input type="range" id="opacity-slider" min="0.1" max="1" step="0.05" value="${config.opacity || 0.95}" data-live="opacity" />
                </div>
                <div class="mode-bar">
                    <select class="mode-select" title="选择参数模式"></select>
                    <button class="mode-btn" data-act="mode-save" title="用当前参数覆盖保存到所选模式">保存</button>
                    <button class="mode-btn" data-act="mode-saveas" title="将当前参数另存为新模式">另存为</button>
                    <button class="mode-btn" data-act="mode-delete" title="删除所选模式">删除</button>
                </div>
                <div class="row">
                    <label>脉冲速率 (Hz):</label>
                    <input type="number" min="1" max="60" step="1" value="${config.pulseRateHz}" data-start="pulseRateHz" />
                </div>
                <div class="row">
                    <label>缓冲大小 (2-40):</label>
                    <input type="number" min="2" max="40" step="1" value="${config.bufferSize}" data-start="bufferSize" />
                </div>
                <label class="check"><input type="checkbox" data-start="interpolate" ${config.interpolate ? 'checked' : ''} /> 插值模式</label>
                <div class="tip">以上三项修改后会在流式运行中自动重建连接生效。</div>
                <div class="audio-section">
                    <label class="check">
                         🎞️ 光流同步
                    </label>
                    ${sliderHtml}
                    <label class="check"><input type="checkbox" data-live="${STREAM_FLIP.key}" ${config[STREAM_FLIP.key] ? 'checked' : ''} /> ${STREAM_FLIP.label}</label>
                </div>
                
                <div class="audio-section">
                    <label class="check">
                        <input type="checkbox" data-live="audioSyncEnabled" ${config.audioSyncEnabled ? 'checked' : ''} />
                        🎵 音频同步
                    </label>
                    <div class="audio-body" style="${config.audioSyncEnabled ? '' : 'display:none'}">
                        <label class="check"><input type="checkbox" data-live="audioSpectrumEnabled" ${config.audioSpectrumEnabled ? 'checked' : ''} /> 显示频谱带</label>
                        <label class="check"><input type="checkbox" data-live="audioVolumeEnabled" ${config.audioVolumeEnabled ? 'checked' : ''} /> 振幅 → 音量</label>
                        ${audioSlider('audioVolumeDepth')}
                        <label class="check"><input type="checkbox" data-live="audioPowerEnabled" ${config.audioPowerEnabled ? 'checked' : ''} /> 振幅 → 电源强度</label>
                        <div class="audio-sub">
                            <label class="check"><input type="checkbox" data-live="audioPowerSplit" ${config.audioPowerSplit ? 'checked' : ''} /> A/B 分频映射（低频→A，高频→B）</label>
                            <label class="check"><input type="checkbox" data-live="audioPowerLowToB" ${config.audioPowerLowToB ? 'checked' : ''} /> 低频→B 通道（反向）</label>
                            <label class="check"><input type="checkbox" data-live="audioPowerFromZero" ${config.audioPowerFromZero ? 'checked' : ''} /> 从 0 强度开始计算</label>
                        </div>
                        ${audioSlider('audioPowerDepth')}
                        <label class="check"><input type="checkbox" data-live="audioFreqEnabled" ${config.audioFreqEnabled ? 'checked' : ''} /> 频谱 → 波形频率</label>
                        ${audioSlider('audioFreqDepth')}
                        ${audioSlider('audioGain')}
                        ${audioSlider('audioSmoothing')}
                        <div class="tip">声音无响应时请确认视频未静音；跨域视频需允许 CORS 才能分析音频。</div>
                    </div>
                </div>
                <div class="footer">
                    <button class="reset" title="恢复为当前模式保存的参数值">重置为模式默认</button>
                    <span class="hint">参数自动保存</span>
                </div>
            </div>
        </div>
    `

    // 优先使用构造样式表（CSSOM），避免网页 CSP 拦截 <style>
    try {
        const sheet = new CSSStyleSheet()
        sheet.replaceSync(PANEL_CSS)
        shadow.adoptedStyleSheets = [sheet]
    } catch (_) {
        const styleEl = document.createElement('style')
        styleEl.textContent = PANEL_CSS
        shadow.appendChild(styleEl)
    }

    const panel = shadow.querySelector('.panel')
    const header = shadow.querySelector('.header')
    const body = shadow.querySelector('.body')
    const statusEl = shadow.querySelector('.status')
    const opacitySlider = shadow.querySelector('#opacity-slider')

    // 音频同步总开关控制参数区显示
    const audioMasterInput = shadow.querySelector('[data-live="audioSyncEnabled"]')
    const audioBody = shadow.querySelector('.audio-body')
    const syncAudioVisibility = () => {
        if (audioBody && audioMasterInput) audioBody.style.display = audioMasterInput.checked ? 'flex' : 'none'
    }
    if (audioMasterInput) audioMasterInput.addEventListener('change', syncAudioVisibility)

    // 默认折叠，透明度控制
    panel.classList.add('collapsed')  // 默认收起状态
    opacitySlider.addEventListener('input', () => {
        const opacity = Number(opacitySlider.value)
        host.style.opacity = String(opacity)
        config.opacity = opacity
        onLiveChange({ opacity })
    })

    // ===== 拖动（Pointer Events 同时兼容鼠标与触屏） =====
    let dragging = false
    let dragOffsetX = 0
    let dragOffsetY = 0

    const onDragStart = (event) => {
        if (event.target.closest('.icon-btn')) return
        if (event.pointerType === 'mouse' && event.button !== 0) return
        const rect = host.getBoundingClientRect()
        host.style.left = `${rect.left}px`
        host.style.top = `${rect.top}px`
        host.style.right = 'auto'
        dragging = true
        dragOffsetX = event.clientX - rect.left
        dragOffsetY = event.clientY - rect.top
        // 捕获指针，手指滑出标题栏后仍能继续拖动
        try { header.setPointerCapture(event.pointerId) } catch (_) { }
        event.preventDefault()
    }
    const onDragMove = (event) => {
        if (!dragging) return
        // 限制在视口内，避免面板拖到屏幕外导致底部内容无法触及
        const maxLeft = Math.max(0, window.innerWidth - host.offsetWidth)
        const maxTop = Math.max(0, window.innerHeight - host.offsetHeight)
        const left = Math.max(0, Math.min(maxLeft, event.clientX - dragOffsetX))
        const top = Math.max(0, Math.min(maxTop, event.clientY - dragOffsetY))
        host.style.left = `${left}px`
        host.style.top = `${top}px`
        event.preventDefault()
    }
    const onDragEnd = () => { dragging = false }

    header.addEventListener('pointerdown', onDragStart)
    window.addEventListener('pointermove', onDragMove)
    window.addEventListener('pointerup', onDragEnd)
    window.addEventListener('pointercancel', onDragEnd)

    // ===== 起始参数（需要重建连接） =====
    shadow.querySelectorAll('[data-start]').forEach((input) => {
        input.addEventListener('change', () => {
            const key = input.dataset.start
            if (input.type === 'checkbox') {
                onStartChange({ [key]: input.checked })
                return
            }
            const min = Number(input.min) || 1
            const max = Number(input.max) || 60
            const value = Math.round(clampNumber(input.value, min, max))
            input.value = String(value)
            onStartChange({ [key]: value })
        })
    })

    // ===== 实时参数 =====
    shadow.querySelectorAll('[data-live]').forEach((input) => {
        input.addEventListener('input', () => {
            const key = input.dataset.live
            if (input.type === 'checkbox') {
                onLiveChange({ [key]: input.checked })
                return
            }
            const value = Number(input.value)
            const valueEl = shadow.querySelector(`[data-value="${key}"]`)
            const slider = [...STREAM_SLIDERS, ...AUDIO_SYNC_SLIDERS].find((item) => item.key === key)
            if (valueEl && slider) valueEl.textContent = formatValue(value, slider.digits)
            onLiveChange({ [key]: value })
        })
        input.addEventListener('change', () => {
            if (input.type === 'checkbox') return
            onLiveChange({ [input.dataset.live]: Number(input.value) })
        })
    })

    // ===== howl配置参数 =====

    shadow.querySelector('.toggle-howl-btn').addEventListener('click', () => {
        let key = 'start_player';
        if (howlStatus.player.playing === true) {
            key = 'stop_player'
            shadow.querySelector('.toggle-howl-btn').textContent = '▶'
        } else {
            key = 'start_player'
            shadow.querySelector('.toggle-howl-btn').textContent = '⏸'
        }
        onHowlChange({ key })
    })

    shadow.querySelectorAll('[data-howl]').forEach((input) => {
        const key = input.dataset.howl
        input.addEventListener('input', () => {
            if (input.type === 'checkbox') {
                onHowlChange({ key, value: input.checked })
                return
            }
            const value = Number(input.value)
            const valueEl = shadow.querySelector(`[data-value="${key}"]`)
            if (valueEl) valueEl.textContent = value
            onHowlChange({ key, value })
                .then((response) => {
                    initHowlStatus();
                    // console.log(howlStatus)
                }).catch((error) => {
                    input.value = 0;
                })
        })
    })

    const initHowlStatus = () => {
        const valueEl = shadow.querySelector(`.howl-header .status`)
        if (howlStatus.connected === true) {
            valueEl.textContent = '已连接';
        } else {
            valueEl.textContent = '未连接';
        }
        if (howlStatus.player.playing === true) {
            shadow.querySelector('.toggle-howl-btn').textContent = '⏸'
        } else {
            shadow.querySelector('.toggle-howl-btn').textContent = '▶'
        }
        const powerElA = shadow.querySelector('[data-howl="options.power_a"]')
        const powerTextElA = shadow.querySelector(`[data-value="options.power_a"]`)
        const powerElB = shadow.querySelector('[data-howl="options.power_b"]')
        const powerTextElB = shadow.querySelector(`[data-value="options.power_b"]`)
        if (powerElA) powerElA.value = howlStatus.options.power_a
        if (powerElB) powerElB.value = howlStatus.options.power_b
        if (powerTextElA) powerTextElA.textContent = howlStatus.options.power_a
        if (powerTextElB) powerTextElB.textContent = howlStatus.options.power_b
        const muteEl = shadow.querySelector('[data-howl="options.mute"]')
        if (muteEl) muteEl.checked = howlStatus.options.mute
        const autoIncreaseEl = shadow.querySelector('[data-howl="options.auto_increase"]')
        if (autoIncreaseEl) autoIncreaseEl.checked = howlStatus.options.auto_increase_power
        const swapChannelsEl = shadow.querySelector('[data-howl="options.swap_channels"]')
        if (swapChannelsEl) swapChannelsEl.checked = howlStatus.options.swap_channels
        // console.log(howlStatus)
    }

    // ===== 重置为当前模式的默认值 =====
    const applyLiveValues = (next = {}) => {
        shadow.querySelectorAll('[data-live]').forEach((input) => {
            const key = input.dataset.live
            if (next[key] === undefined) return
            if (input.type === 'checkbox') {
                input.checked = Boolean(next[key])
            } else {
                input.value = String(next[key])
                const valueEl = shadow.querySelector(`[data-value="${key}"]`)
                const slider = [...STREAM_SLIDERS, ...AUDIO_SYNC_SLIDERS].find((item) => item.key === key)
                if (valueEl && slider) valueEl.textContent = formatValue(next[key], slider.digits)
            }
        })
        syncAudioVisibility()
    }

    const resetPanel = () => {
        const mode = currentMode()
        const next = { ...((mode && mode.config) || DEFAULT_STREAM_CONFIG) }
        shadow.querySelectorAll('[data-start]').forEach((input) => {
            const key = input.dataset.start
            if (input.type === 'checkbox') input.checked = Boolean(next[key])
            else input.value = String(next[key])
        })
        applyLiveValues(next)
        onReset(next)
    }
    shadow.querySelector('.reset').addEventListener('click', resetPanel)
    shadow.querySelector('.getstatus-howl-btn').addEventListener('click', () => {
        getStatus();
    })

    // ===== 模式选择 / 保存 / 另存为 / 删除 =====
    const modeSelect = shadow.querySelector('.mode-select')
    const modeSaveBtn = shadow.querySelector('[data-act="mode-save"]')
    const modeSaveAsBtn = shadow.querySelector('[data-act="mode-saveas"]')
    const modeDeleteBtn = shadow.querySelector('[data-act="mode-delete"]')

    let modeList = Array.isArray(modes) ? modes : []
    let currentModeId = activeModeId || (modeList[0] ? modeList[0].id : '')

    const escapeHtml = (text) => String(text == null ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')

    const currentMode = () => modeList.find((mode) => mode.id === currentModeId) || null

    const refreshModeUI = () => {
        modeSelect.innerHTML = modeList
            .map((mode) => `<option value="${escapeHtml(mode.id)}">${escapeHtml(mode.name)}</option>`)
            .join('')
        modeSelect.value = currentModeId
        const mode = currentMode()
        // 内置模式不允许覆盖/删除
        const readOnly = !mode || mode.builtin
        modeSaveBtn.disabled = readOnly
        modeDeleteBtn.disabled = readOnly
    }

    modeSelect.addEventListener('change', () => {
        currentModeId = modeSelect.value
        refreshModeUI()
        if (onModeSelect) onModeSelect(currentModeId)
    })
    modeSaveBtn.addEventListener('click', () => {
        if (onModeSave) onModeSave()
    })
    modeSaveAsBtn.addEventListener('click', () => {
        if (!onModeSaveAs) return
        const customCount = modeList.filter((mode) => !mode.builtin).length
        const name = window.prompt('请输入新模式名称', `模式 ${customCount + 1}`)
        if (!name || !name.trim()) return
        onModeSaveAs(name.trim())
    })
    modeDeleteBtn.addEventListener('click', () => {
        const mode = currentMode()
        if (!mode || mode.builtin) return
        if (!window.confirm(`确定删除模式「${mode.name}」？`)) return
        if (onModeDelete) onModeDelete()
    })

    // 外部更新参数（存储同步 / 切换模式），直接改控件值，不触发回调
    const setConfig = (next = {}) => {
        shadow.querySelectorAll('[data-start]').forEach((input) => {
            const key = input.dataset.start
            if (next[key] === undefined) return
            if (input.type === 'checkbox') input.checked = Boolean(next[key])
            else input.value = String(next[key])
        })
        applyLiveValues(next)
    }

    // 外部更新模式列表 / 当前模式
    const setModes = (list = [], nextActiveId = '') => {
        modeList = Array.isArray(list) ? list : []
        if (nextActiveId && modeList.some((mode) => mode.id === nextActiveId)) {
            currentModeId = nextActiveId
        } else if (!modeList.some((mode) => mode.id === currentModeId)) {
            currentModeId = modeList[0] ? modeList[0].id : ''
        }
        refreshModeUI()
    }

    refreshModeUI()

    // ===== 拖动清理（用于 destroy）=====
    const destroy = () => {
        clearInterval(statusTimer)
        header.removeEventListener('pointerdown', onDragStart)
        window.removeEventListener('pointermove', onDragMove)
        window.removeEventListener('pointerup', onDragEnd)
        window.removeEventListener('pointercancel', onDragEnd)
        host.remove()
    }

    // ===== 收起 / 关闭 =====
    const toggleCollapse = () => {
        const isCollapsed = panel.classList.contains('collapsed')
        panel.classList.toggle('collapsed', !isCollapsed)
    }

    shadow.querySelector('[data-act="min"]').addEventListener('click', toggleCollapse)
    shadow.querySelector('[data-act="close"]').addEventListener('click', destroy)

    // ===== 开始 / 停止切换（带图标状态） =====
    const toggleBtn = shadow.querySelector('.toggle-btn')
    if (onToggle && toggleBtn) {
        let isRunning = false
        const updateIcon = () => {
            toggleBtn.textContent = isRunning ? '⏸' : '▶'
        }

        // 点击按钮切换状态并更新图标
        toggleBtn.addEventListener('click', async () => {
            await onToggle()
            isRunning = !isRunning
            updateIcon()
        })
    }

    // ===== 重试光流 =====
    const retryBtn = shadow.querySelector('.retry-btn')
    if (onRetryFlow && retryBtn) {
        retryBtn.addEventListener('click', onRetryFlow)
        // 收起时由 .panel.collapsed 样式隐藏该按钮
    }

    const stopStatusTimer = () => {
        if (statusTimer) {
            clearInterval(statusTimer)
        }
        statusTimer = null;
    }

    const startStatusTimer = () => {
        if (statusTimer) {
            stopStatusTimer()
        }
        // 每秒获取一次状态
        statusTimer = setInterval(() => {
            try {
                statusEl.textContent = getStatus() || ''
                initHowlStatus();
            } catch (_) { }
        }, 500)
    }


    document.documentElement.appendChild(host)
    // 默认加载一次
    getStatus();
    return { destroy, setConfig, setModes, startStatusTimer, stopStatusTimer, initHowlStatus }
}
