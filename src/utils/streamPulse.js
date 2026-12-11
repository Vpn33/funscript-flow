// 流式 Funscript → Pulse 合成
//
// 目标：把光流实时产生的 {t, magnitude} 采样，按 Funscript 的解析规则
// （积分 → 滑动去趋势 → 滑动归一化）得到位置曲线，再按 FunscriptPulseSource
// 的公式合成 Pulse（ampA/ampB/freqA/freqB）。
//
// 与文件版 Funscript 的差异：实时流只能使用“过去”的数据，因此这里使用
// 尾随窗口（trailing window）而不是居中窗口，不做需要向前看的极值提取。

// 与 FunscriptPulseSource 中的 MAX_SPEED 保持一致（归一化位置/秒）
const MAX_SPEED = 5.0

// 振幅低于该值时视为静止（与 FunscriptPulseSource.calculateTotalAmplitude 一致）
const AMPLITUDE_THRESHOLD = 0.005

// 计算速度时回看的时间窗口
const VELOCITY_WINDOW_MS = 120

// 归一化窗口内信号几乎不变时输出的中间位置
const FLAT_POSITION = 0.5

// 可在流式过程中实时调整的参数（改动时做指数渐变，避免脉冲突变）
const SMOOTHED_PARAMS = [
    'amplitudeWindow',
    'volume',
    'freqEnergyProportion',
    'directionalFreqShift',
    'positionalEffectStrength',
]

// 渐变时间常数（毫秒）
const SMOOTH_TAU_MS = 300

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value))
}

function round4(value) {
    return Math.round(value * 10000) / 10000
}

export const DEFAULT_STREAM_SYNTH_CONFIG = {
    // 与插件分析参数保持一致（秒）
    detrendWindow: 1.5,
    normWindow: 4,
    // 对应 FunscriptPulseSource 的 Prefs 参数
    amplitudeWindow: 0.5,
    volume: 0.5,
    freqEnergyProportion: 0.5,
    directionalFreqShift: 0.25,
    flipDirectionalFreqShift: false,
    positionalEffectStrength: 0.5,
}

export class StreamingFunscriptProcessor {
    constructor(options = {}) {
        this.options = { ...DEFAULT_STREAM_SYNTH_CONFIG, ...options }
        this.reset()
    }

    reset() {
        this.t0 = null
        this.lastT = -1
        this.lastMagnitude = 0
        this.acc = 0
        this.samples = []      // 积分用的原始采样（保留 magnitude 以计算下一段梯形面积）
        this.integral = []     // { t, value }
        this.detrended = []    // { t, value }
        this.track = []        // { t, pos, vel, energy }
        this.lastPos = FLAT_POSITION
        this.lastVel = 0

        // 外部调制（音频同步）：volume 为 null 时使用 smooth.volume，freqBias 为 0 时不影响频率
        this.modulation = { volume: null, freqBias: 0 }

        // 实时参数：smooth 为当前生效值，target 为用户设定值，两者之间做指数渐变
        this.target = {
            amplitudeWindow: this.options.amplitudeWindow,
            volume: this.options.volume,
            freqEnergyProportion: this.options.freqEnergyProportion,
            directionalFreqShift: this.options.directionalFreqShift,
            positionalEffectStrength: this.options.positionalEffectStrength,
        }
        this.smooth = { ...this.target }
        this.lastSmoothAt = null
    }

    /** 流式过程中热更新合成参数（数值参数会按 SMOOTH_TAU_MS 渐变到新值） */
    setOptions(partial = {}) {
        if (typeof partial.flipDirectionalFreqShift === 'boolean') {
            this.options.flipDirectionalFreqShift = partial.flipDirectionalFreqShift
        }
        // 去趋势 / 归一化窗口只影响新样本的计算，直接更新即可立即生效
        if (Number.isFinite(partial.detrendWindow)) this.options.detrendWindow = partial.detrendWindow
        if (Number.isFinite(partial.normWindow)) this.options.normWindow = partial.normWindow
        for (const key of SMOOTHED_PARAMS) {
            if (Number.isFinite(partial[key])) this.target[key] = partial[key]
        }
    }

    /**
     * 外部调制（音频同步）。
     * volume 为 null 时沿用配置音量；freqBias 为 -1~1，0 表示不影响频率。
     */
    setModulation(modulation = {}) {
        this.modulation.volume = Number.isFinite(modulation.volume)
            ? clamp(modulation.volume, 0, 1)
            : null
        this.modulation.freqBias = Number.isFinite(modulation.freqBias)
            ? clamp(modulation.freqBias, -1, 1)
            : 0
    }

    // 按当前脉冲时间推进渐变，避免参数修改造成音/力度突变
    applySmoothing(absTimeMs) {
        if (this.lastSmoothAt === null) {
            this.lastSmoothAt = absTimeMs
            return
        }

        const dt = absTimeMs - this.lastSmoothAt
        this.lastSmoothAt = absTimeMs
        if (dt <= 0) return

        const factor = 1 - Math.exp(-dt / SMOOTH_TAU_MS)
        for (const key of SMOOTHED_PARAMS) {
            this.smooth[key] += (this.target[key] - this.smooth[key]) * factor
        }
    }

    /** 追加一个光流采样（absTimeMs 为视频绝对时间毫秒，magnitude 为带符号速度） */
    addSample(absTimeMs, magnitude) {
        if (!Number.isFinite(absTimeMs) || !Number.isFinite(magnitude)) return

        if (this.t0 === null) this.t0 = absTimeMs
        const t = absTimeMs - this.t0
        if (t <= this.lastT) return // 同一帧重复回调

        if (this.samples.length > 0) {
            const dt = (t - this.lastT) / 1000
            this.acc += ((this.lastMagnitude + magnitude) / 2) * dt
        }

        this.samples.push({ t, magnitude })
        this.integral.push({ t, value: this.acc })
        this.lastT = t
        this.lastMagnitude = magnitude

        this.updatePoint()
        this.prune()
    }

    // 计算最新采样点的去趋势值、归一化位置、速度和能量
    updatePoint() {
        const integral = this.integral
        const current = integral[integral.length - 1]
        if (!current) return

        // 1. 尾随窗口去趋势：减去窗口内积分均值
        const detrendMs = Math.max(this.options.detrendWindow * 1000, 1)
        let sum = 0
        let count = 0
        for (let i = integral.length - 1; i >= 0 && current.t - integral[i].t <= detrendMs; i--) {
            sum += integral[i].value
            count++
        }
        const detrendedValue = current.value - sum / Math.max(count, 1)
        this.detrended.push({ t: current.t, value: detrendedValue })

        // 2. 尾随窗口归一化到 [0, 1]
        const normMs = Math.max(this.options.normWindow * 1000, 1)
        let min = Infinity
        let max = -Infinity
        for (let i = this.detrended.length - 1; i >= 0 && current.t - this.detrended[i].t <= normMs; i--) {
            const value = this.detrended[i].value
            if (value < min) min = value
            if (value > max) max = value
        }
        const range = max - min
        const pos = range > 1e-6 ? (detrendedValue - min) / range : FLAT_POSITION

        this.track.push({ t: current.t, pos, vel: 0, energy: 0 })

        // 3. 用回看窗口估计速度，并换算为能量
        const track = this.track
        const last = track[track.length - 1]
        let reference = last
        for (let i = track.length - 2; i >= 0; i--) {
            if (current.t - track[i].t > VELOCITY_WINDOW_MS) break
            reference = track[i]
        }
        const dt = (current.t - reference.t) / 1000
        const vel = dt > 0.02 ? (pos - reference.pos) / dt : this.lastVel

        last.vel = vel
        last.energy = Math.pow(clamp(Math.abs(vel) / MAX_SPEED, 0, 1), 2)

        this.lastPos = pos
        this.lastVel = vel
    }

    prune() {
        const keepMs = Math.max(
            this.options.detrendWindow,
            this.options.normWindow,
            this.smooth.amplitudeWindow,
            this.target.amplitudeWindow
        ) * 1000 + 5000
        const cutoff = this.lastT - keepMs
        if (cutoff <= 0) return

        while (this.samples.length > 0 && this.samples[0].t < cutoff) this.samples.shift()
        while (this.integral.length > 0 && this.integral[0].t < cutoff) this.integral.shift()
        while (this.detrended.length > 0 && this.detrended[0].t < cutoff) this.detrended.shift()
        while (this.track.length > 0 && this.track[0].t < cutoff) this.track.shift()
    }

    positionAt(t) {
        const track = this.track
        if (track.length === 0) return this.lastPos
        if (t >= track[track.length - 1].t) return track[track.length - 1].pos

        for (let i = track.length - 1; i > 0; i--) {
            if (track[i - 1].t <= t) {
                const a = track[i - 1]
                const b = track[i]
                const span = b.t - a.t
                if (span <= 0) return b.pos
                return a.pos + (b.pos - a.pos) * ((t - a.t) / span)
            }
        }
        return track[0].pos
    }

    velocityAt(t) {
        const track = this.track
        for (let i = track.length - 1; i >= 0; i--) {
            if (track[i].t <= t) return track[i].vel
        }
        return 0
    }

    // 尾随高斯窗口内的 RMS 能量（对应 calculateTotalAmplitude）
    amplitudeAt(t) {
        const track = this.track
        const width = Math.max(this.smooth.amplitudeWindow * 1000, 50)
        const sigma = Math.max(width / 2, 1)
        const center = t - width / 2

        let weightedSum = 0
        let weightSum = 0
        for (let i = track.length - 1; i >= 0; i--) {
            const age = t - track[i].t
            if (age > width) break
            const offset = track[i].t - center
            const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma))
            weightedSum += weight * track[i].energy
            weightSum += weight
        }

        const rawAmp = weightSum > 0 ? Math.sqrt(weightedSum / weightSum) : 0
        return rawAmp < AMPLITUDE_THRESHOLD ? 0 : clamp(rawAmp, 0, 1)
    }

    /** 计算指定视频时刻对应的 Pulse */
    getPulseAt(absTimeMs) {
        if (this.t0 === null || this.track.length === 0) {
            return { ampA: 0, ampB: 0, freqA: 0, freqB: 0 }
        }

        this.applySmoothing(absTimeMs)

        const t = absTimeMs - this.t0
        const position = clamp(this.positionAt(t), 0, 1)
        const velocity = this.velocityAt(t)
        const rawAmplitude = this.amplitudeAt(t)

        // 与 FunscriptPulseSource.getPulse 一致：volume 决定动态范围
        // 音频同步开启时使用外部调制的 volume，否则使用配置音量
        const volume = clamp(this.modulation.volume === null ? this.smooth.volume : this.modulation.volume, 0, 1)
        const amplitude = Math.pow(rawAmplitude, Math.max(1 - volume, 0.001))

        // 位置效应：低位置偏 A，高位置偏 B（strength=0 时两通道相同）
        const strength = clamp(this.smooth.positionalEffectStrength, 0, 1)
        const ampA = amplitude * ((1 - strength) + strength * (1 - position))
        const ampB = amplitude * ((1 - strength) + strength * position)

        // 与 calculateBaseFrequencies 一致：位置与能量的混合 + 方向偏移
        const energyProportion = clamp(this.smooth.freqEnergyProportion, 0, 1)
        const coreBase = position * (1 - energyProportion) + rawAmplitude * energyProportion

        let directionalShift = clamp(velocity / MAX_SPEED, -1, 1) *
            clamp(this.smooth.directionalFreqShift, 0, 1)
        if (this.options.flipDirectionalFreqShift) directionalShift = -directionalShift

        // 音频频谱重心带来的整体频移（未启用音频同步时为 0）
        const freqBias = clamp(this.modulation.freqBias, -1, 1)

        return {
            ampA: round4(clamp(ampA, 0, 1)),
            ampB: round4(clamp(ampB, 0, 1)),
            freqA: round4(clamp(coreBase - directionalShift + freqBias, 0, 1)),
            freqB: round4(clamp(coreBase + directionalShift + freqBias, 0, 1)),
        }
    }
}
