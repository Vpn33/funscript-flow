// 音频同步：分析视频音频，并把结果映射为
//  1) 流式脉冲的「音量」参数
//  2) 脉冲频率 freqA/freqB 的偏移（频谱重心）
//  3) Howl 设备的电源强度 power_a / power_b
//
// 分析部分基于 audioMotion-analyzer（Web Audio + AnalyserNode），
// 使用其数据接口（getEnergy / getBars），传入 canvas 时同时绘制频谱带。

import AudioMotionAnalyzer from 'audiomotion-analyzer'

export const AUDIO_MIN_FREQ = 20
export const AUDIO_MAX_FREQ = 2400
// 分频映射：低频段 → A 通道，高频段 → B 通道
const LOW_BAND = [20, 300]
const HIGH_BAND = [300, 2400]

export function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value))
}

/**
 * 封装 audioMotion-analyzer：只负责把音频转成原始指标。
 * attach 之后实例会长期复用（MediaElementSource 一旦创建就无法再还原到直通输出，
 * 因此不要 destroy，只 stop/start 控制分析循环）。
 */
export class AudioReactiveAnalyzer {
    constructor() {
        this.analyzer = null
        this.media = null
    }

    get attached() {
        return !!this.analyzer
    }

    /**
     * @param {HTMLMediaElement} mediaElement 视频元素
     * @param {{ connectSpeakers?: boolean, canvas?: HTMLCanvasElement }} options
     *        connectSpeakers=false 时不连扬声器（扩展页面本来静音，安全）；
     *        connectSpeakers=true 时保持原网页声音可听（源网页悬浮面板使用）；
     *        canvas 传入时用默认参数在该 canvas 上绘制频谱，不传则不渲染画面。
     */
    attach(mediaElement, { connectSpeakers = true, canvas = null } = {}) {
        if (this.analyzer) return this.analyzer
        if (!mediaElement) throw new Error('未找到视频元素')

        const options = {
            "alphaBars": false,
            "ansiBands": false,
            "barSpace": 0.4,
            "bgAlpha": 0.7,
            "channelLayout": "single",
            "colorMode": "gradient",
            "fadePeaks": false,
            "fftSize": 8192,
            "fillAlpha": 1,
            "frequencyScale": "bark",
            "gradient": "classic",
            "gravity": 3.8,
            "ledBars": true,
            "linearAmplitude": true,
            "linearBoost": 1.6,
            "lineWidth": 0,
            "loRes": false,
            "lumiBars": false,
            "maxDecibels": -25,
            "maxFPS": 0,
            "minDecibels": -85,
            "mirror": 0,
            "mode": 6,
            "noteLabels": false,
            "outlineBars": false,
            "overlay": false,
            "peakFadeTime": 750,
            "peakHoldTime": 500,
            "peakLine": false,
            "radial": false,
            "radialInvert": false,
            "radius": 0.3,
            "reflexAlpha": 0.25,
            "reflexBright": 1,
            "reflexFit": true,
            "reflexRatio": 0.1,
            "roundBars": false,
            "showBgColor": true,
            "showFPS": false,
            "showPeaks": true,
            "showScaleX": true,
            "showScaleY": false,
            "smoothing": 0.5,
            "spinSpeed": 0,
            "splitGradient": false,
            "trueLeds": false,
            "volume": 1,
            "weightingFilter": "D"
        };

        Object.assign(options, {
            source: mediaElement,
            connectSpeakers,
            useCanvas: !!canvas,
            start: true,
            minFreq: AUDIO_MIN_FREQ,
            maxFreq: AUDIO_MAX_FREQ,
        });

        if (canvas) {
            options.canvas = canvas
            options.showScaleX = false
            options.showScaleY = false
        }

        this.analyzer = new AudioMotionAnalyzer(options)
        this.media = mediaElement

        try {
            if (this.analyzer.audioCtx && this.analyzer.audioCtx.state === 'suspended') {
                this.analyzer.audioCtx.resume()
            }
        } catch (_) { }

        return this.analyzer
    }

    setSmoothing(value) {
        if (!this.analyzer) return
        try {
            this.analyzer.smoothing = clamp(Number(value) || 0, 0, 0.95)
        } catch (_) { }
    }

    start() {
        if (!this.analyzer) return
        try {
            this.analyzer.start()
            if (this.analyzer.audioCtx && this.analyzer.audioCtx.state === 'suspended') {
                this.analyzer.audioCtx.resume()
            }
        } catch (_) { }
    }

    stop() {
        if (!this.analyzer) return
        try { this.analyzer.stop() } catch (_) { }
    }

    /**
     * 读取当前音频指标。
     * @returns {{amplitude:number, low:number, high:number, centroidNorm:number}}
     * amplitude 为 20-2400Hz 整体能量（0-1）；
     * centroidNorm 为频谱重心在对数频率轴上的归一化位置（0-1）。
     */
    read() {
        if (!this.analyzer) return { amplitude: 0, low: 0, high: 0, centroidNorm: 0.5 }

        let amplitude = 0
        let low = 0
        let high = 0
        let centroidNorm = 0.5

        try {
            amplitude = clamp(this.analyzer.getEnergy(AUDIO_MIN_FREQ, AUDIO_MAX_FREQ) || 0, 0, 1)
            low = clamp(this.analyzer.getEnergy(LOW_BAND[0], LOW_BAND[1]) || 0, 0, 1)
            high = clamp(this.analyzer.getEnergy(HIGH_BAND[0], HIGH_BAND[1]) || 0, 0, 1)

            const bars = this.analyzer.getBars() || []
            let weighted = 0
            let weight = 0
            for (const bar of bars) {
                const value = Math.max(bar.value?.[0] || 0, bar.value?.[1] || 0)
                if (value <= 0) continue
                const freq = clamp(bar.freq || AUDIO_MIN_FREQ, AUDIO_MIN_FREQ, AUDIO_MAX_FREQ)
                const norm = Math.log(freq / AUDIO_MIN_FREQ) / Math.log(AUDIO_MAX_FREQ / AUDIO_MIN_FREQ)
                weighted += norm * value
                weight += value
            }
            if (weight > 0) centroidNorm = clamp(weighted / weight, 0, 1)
        } catch (_) { }

        return { amplitude, low, high, centroidNorm }
    }
}

/**
 * 音频平滑的生效值：关闭音频平滑开关时不做平滑。
 */
export function effectiveSmoothing(config) {
    if (config.audioSmoothingEnabled === false) return 0
    return clamp(Number(config.audioSmoothing) || 0, 0, 0.95)
}

/**
 * 把原始音频指标换算成调制目标。
 * 注意：所有分支都受开关控制，未开启时返回中性值，不影响原有逻辑。
 */
export function computeAudioTargets(data, config) {
    // 关闭输入增益开关时按 1（不放大）计算
    const gain = config.audioGainEnabled === false
        ? 1
        : clamp(Number(config.audioGain) || 0.5, 0.5, 4)
    const amplitude = clamp(data.amplitude * gain, 0, 1)
    const low = clamp(data.low * gain, 0, 1)
    const high = clamp(data.high * gain, 0, 1)

    let volume = null
    if (config.audioVolumeEnabled) {
        const base = clamp(Number(config.volume) || 0, 0, 1)
        const depth = clamp(Number(config.audioVolumeDepth) || 0, 0, 1)
        volume = clamp(base + amplitude * depth * (1 - base), 0, 1)
    }

    let freqBias = 0
    if (config.audioFreqEnabled) {
        const depth = clamp(Number(config.audioFreqDepth) || 0, 0, 1)
        // 安静时频谱重心不稳定，用振幅做活动度门限
        const activity = clamp(amplitude * 2, 0, 1)
        freqBias = (data.centroidNorm - 0.5) * 2 * depth * activity
    }

    return { amplitude, low, high, volume, freqBias }
}

/** 电源强度调制比例：整体模式两通道相同，分频模式低频→A、高频→B */
export function computePowerRatios(targets, config) {
    if (!config.audioPowerSplit && !config.audioPowerLowToB) return { a: targets.amplitude, b: targets.amplitude }
    if (config.audioPowerSplit && !config.audioPowerLowToB) return { a: targets.low, b: targets.high }
    if (!config.audioPowerSplit && config.audioPowerLowToB) return { a: targets.high, b: targets.low }
    // 两者都开启：低频→B，高频→A（反向模式）
    return { a: targets.high, b: targets.low }
}

/**
 * Howl 电源强度调制控制器。
 * 通过 /status 获取 power_a_limit / power_b_limit 与当前强度，
 * 再按「基于当前强度」或「从 0 开始」计算目标值并调用 /set_power。
 */
export class AudioPowerController {
    constructor({ callApi, onLog } = {}) {
        this.callApi = callApi || (async () => { throw new Error('未配置 Howl API') })
        this.onLog = onLog || (() => { })
        this.reset()
        this.lastSentAt = 0
        this.lastTickAt = 0
        this.lastErrorAt = 0
    }

    reset() {
        this.ready = false
        this.limits = null
        this.restoreValues = null
        this.base = null
        this.smooth = { a: 0, b: 0 }
        this.smoothDepth = 0
        this.lastSent = { a: -1, b: -1 }
    }

    /** 查询设备状态并记录基准值；fromZero 为 true 时基准为 0 */
    async prepare(fromZero = false) {
        if (this.ready) return true
        try {
            const status = await this.callApi('/status', {})
            const options = (status && status.options) || {}
            const limitA = Math.max(0, Math.round(Number(options.power_a_limit) || 0))
            const limitB = Math.max(0, Math.round(Number(options.power_b_limit) || 0))
            const curA = clamp(Math.round(Number(options.power_a) || 0), 0, limitA)
            const curB = clamp(Math.round(Number(options.power_b) || 0), 0, limitB)

            this.limits = { a: limitA, b: limitB }
            this.restoreValues = { a: curA, b: curB }
            this.base = fromZero ? { a: 0, b: 0 } : { a: curA, b: curB }
            this.smooth = { ...this.base }
            this.lastSent = { a: curA, b: curB }
            this.ready = true
            this.onLog(
                `音频电源调制就绪：上限 A=${limitA}/B=${limitB}，基准 A=${this.base.a}/B=${this.base.b}`,
                'good'
            )
            return true
        } catch (error) {
            this.reset()
            this.onLog(`读取设备状态失败，音频电源调制已停用：${error.message || error}`, 'warn')
            return false
        }
    }

    /** 切换「基于当前强度 / 从 0 开始」 */
    setBase(fromZero) {
        if (!this.restoreValues) return
        this.base = fromZero ? { a: 0, b: 0 } : { ...this.restoreValues }
    }

    /** 每个脉冲周期调用：平滑逼近目标值，并限制调用频率 */
    // 👇 增加一个 smoothingConfig 参数，把你 UI 上的滑块值传进来
    update(ratios, depth, smoothingConfig = 0.5) {
        if (!this.ready || !this.limits || !this.base) return


        // 安全初始化
        if (!this.smooth) this.smooth = { a: this.base.a, b: this.base.b }
        if (!this.lastSent) this.lastSent = { a: -1, b: -1 }
        if (!this.lastSentAt) this.lastSentAt = 0
        if (!this.lastTickAt) this.lastTickAt = performance.now()

        const now = performance.now()
        // 节流：限制更新频率为 60Hz（每帧一次），避免高频调用导致性能问题
        if (now - this.lastTickAt < 16) return
        const dt = this.lastTickAt ? Math.min(now - this.lastTickAt, 500) : 16
        this.lastTickAt = now

        // 👇 核心修改：将滑块的值映射为时间常数。
        // 滑块越小 (0)，响应越快；滑块越大 (0.95)，惯性越大、越平滑。
        // 设定最灵敏为 30ms，最平滑为 300ms
        const tau = 100 + smoothingConfig * 1000;
        const k = 1 - Math.exp(-dt / tau)

        const depthValue = clamp(Number(depth) || 0, 0, 1)
        const ratioA = clamp(Number(ratios.a ?? ratios[0]) || 0, 0, 1)
        const ratioB = clamp(Number(ratios.b ?? ratios[1]) || 0, 0, 1)

        const targetA = this.base.a + ratioA * depthValue * (this.limits.a - this.base.a)
        const targetB = this.base.b + ratioB * depthValue * (this.limits.b - this.base.b)

        this.smooth.a += (targetA - this.smooth.a) * k
        this.smooth.b += (targetB - this.smooth.b) * k

        if (now - this.lastSentAt < 100) return // 10Hz 发送频率

        const outA = Math.round(clamp(this.smooth.a, 0, this.limits.a))
        const outB = Math.round(clamp(this.smooth.b, 0, this.limits.b))

        if (outA === this.lastSent.a && outB === this.lastSent.b) return

        this.lastSentAt = now
        this.lastSent = { a: outA, b: outB }

        this.callApi('/set_power', { power_a: outA, power_b: outB }).catch((error) => {
            const time = Date.now()
            if (time - this.lastErrorAt < 3000) return
            this.lastErrorAt = time
            this.onLog(`音频电源强度推送失败：${error.message || error}`, 'warn')
        })
    }

    /** 停止调制时把电源强度恢复到开始前的值 */
    restore() {
        const values = this.restoreValues
        const wasReady = this.ready
        this.reset()
        if (!wasReady || !values) return
        this.callApi('/set_power', { power_a: values.a, power_b: values.b }).catch(() => { })
    }
}
