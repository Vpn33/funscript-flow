// 源网页悬浮参数面板（纯 JS + Shadow DOM，避免被网页样式/CSP 影响）
import { DEFAULT_STREAM_CONFIG, STREAM_SLIDERS, STREAM_FLIP } from './streamSettings'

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
 */
export function createStreamPanel({ config, getStatus, onLiveChange, onStartChange, onReset, onToggle, onRetryFlow }) {
    const existing = document.getElementById(HOST_ID)
    if (existing) existing.remove()

    const host = document.createElement('div')
    host.id = HOST_ID
    host.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;'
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
            .setting-head { display: flex; justify-content: space-between; margin-bottom: 4px; }
            .setting-head label { color: #ccc; }
            .value { color: #4fc3f7; font-variant-numeric: tabular-nums; }
            input[type="range"] { all: initial; box-sizing: border-box; width: 100%; accent-color: #4fc3f7; }
            .tip { color: #777; font-size: 11px; margin-top: 2px; }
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
    `

    shadow.innerHTML = `
        <div class="panel">
            <div class="header">
                <span class="title">FunScript Flow</span>
                <span class="status">等待播放</span>
                <button class="icon-btn toggle-btn" data-act="toggle" title="开始/停止">▶</button>
                <button class="icon-btn retry-btn" data-act="retry" title="重试光流" style="display:none">↻</button>
                <button class="icon-btn" data-act="min" title="收起">—</button>
                <button class="icon-btn" data-act="close" title="关闭">×</button>
            </div>
            <div class="body">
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
                ${sliderHtml}
                <label class="check"><input type="checkbox" data-live="${STREAM_FLIP.key}" ${config[STREAM_FLIP.key] ? 'checked' : ''} /> ${STREAM_FLIP.label}</label>
                <div class="footer">
                    <button class="reset">重置默认</button>
                    <span class="hint">临时调整，不保存</span>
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
            const slider = STREAM_SLIDERS.find((item) => item.key === key)
            if (valueEl && slider) valueEl.textContent = formatValue(value, slider.digits)
            onLiveChange({ [key]: value })
        })
        input.addEventListener('change', () => {
            if (input.type === 'checkbox') return
            onLiveChange({ [input.dataset.live]: Number(input.value) })
        })
    })

    // ===== 重置默认 =====
    const resetPanel = () => {
        const next = { ...DEFAULT_STREAM_CONFIG }
        shadow.querySelectorAll('[data-start]').forEach((input) => {
            const key = input.dataset.start
            if (input.type === 'checkbox') input.checked = Boolean(next[key])
            else input.value = String(next[key])
        })
        STREAM_SLIDERS.forEach((slider) => {
            const input = shadow.querySelector(`[data-live="${slider.key}"]`)
            const valueEl = shadow.querySelector(`[data-value="${slider.key}"]`)
            if (input) input.value = String(next[slider.key])
            if (valueEl) valueEl.textContent = formatValue(next[slider.key], slider.digits)
        })
        const flipInput = shadow.querySelector(`[data-live="${STREAM_FLIP.key}"]`)
        if (flipInput) flipInput.checked = Boolean(next[STREAM_FLIP.key])
        onReset(next)
    }
    shadow.querySelector('.reset').addEventListener('click', resetPanel)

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
        const hidden = body.style.display === 'none'
        body.style.display = hidden ? 'flex' : 'none'
        panel.classList.toggle('collapsed', !hidden)
    }

    shadow.querySelector('[data-act="min"]').addEventListener('click', toggleCollapse)
    shadow.querySelector('[data-act="close"]').addEventListener('click', destroy)

    // ===== 开始 / 停止切换 =====
    const toggleBtn = shadow.querySelector('.toggle-btn')
    if (onToggle && toggleBtn) {
        toggleBtn.addEventListener('click', onToggle)
    }

    // ===== 重试光流 =====
    const retryBtn = shadow.querySelector('.retry-btn')
    if (onRetryFlow && retryBtn) {
        retryBtn.addEventListener('click', onRetryFlow)
        // 面板收起时隐藏按钮，展开时显示
        toggleCollapse()
    }

    const statusTimer = setInterval(() => {
        try {
            statusEl.textContent = getStatus() || ''
        } catch (_) { }
    }, 1000)

    document.documentElement.appendChild(host)
    return { destroy }
}
