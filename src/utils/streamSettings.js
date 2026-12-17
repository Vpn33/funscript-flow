// 实时流式输出参数：扩展页面与源网页悬浮面板共用同一份定义
// 注意：detrendWindow / normWindow 与分析参数设置同名但相互独立，这里属于流式自己的配置
export const DEFAULT_STREAM_CONFIG = {
    pulseRateHz: 10,
    bufferSize: 3,
    interpolate: false,
    detrendWindow: 1.5,
    normWindow: 4,
    amplitudeWindow: 0.5,
    volume: 0.5,
    freqEnergyProportion: 0.5,
    directionalFreqShift: 0.25,
    flipDirectionalFreqShift: false,
    positionalEffectStrength: 0.5,
    // ===== 音频同步（默认关闭，关闭时不会影响任何原有逻辑） =====
    audioSyncEnabled: false,
    // 视频下方显示频谱带
    audioSpectrumEnabled: true,
    audioVolumeEnabled: true,
    audioGainEnabled: true,
    audioSmoothingEnabled: true,
    audioVolumeDepth: 0.5,
    audioPowerEnabled: false,
    audioPowerSplit: false,
    audioPowerLowToB: false,
    audioPowerFromZero: false,
    audioPowerDepth: 0.5,
    audioFreqEnabled: false,
    audioFreqDepth: 0.25,
    audioGain: 0.5,
    audioSmoothing: 0.6,
    // 悬浮面板透明度 (0.1-1)
    opacity: 0.80,
}

// 修改后需要重建流式连接才生效的参数
export const STREAM_START_KEYS = ['pulseRateHz', 'bufferSize', 'interpolate']

// 流式配置的持久化键（扩展页面与源网页共用）
export const STREAM_CONFIG_STORAGE_KEY = 'funscript_stream_config'
// 自定义模式列表（内置模式不写入存储）
export const STREAM_MODES_STORAGE_KEY = 'funscript_stream_modes'
// 当前选中的模式 id
export const STREAM_ACTIVE_MODE_STORAGE_KEY = 'funscript_stream_active_mode'
// Howl配置信息
export const HOWL_CONFIG_STORAGE_KEY = 'howl_config'

// 流式配置包含的全部参数键
export const STREAM_CONFIG_KEYS = Object.keys(DEFAULT_STREAM_CONFIG)

// 内置模式：不可覆盖、不可删除
export const BUILTIN_STREAM_MODES = [
    {
        id: 'builtin-balanced',
        name: '平衡（内置）',
        config: { ...DEFAULT_STREAM_CONFIG },
    },
    {
        id: 'builtin-steady',
        name: '静帧稳定（内置）',
        config: {
            ...DEFAULT_STREAM_CONFIG,
            detrendWindow: 2.5,
            normWindow: 12,
            amplitudeWindow: 1.5,
            volume: 0.35,
            positionalEffectStrength: 0,
        },
    },
    {
        id: 'builtin-reactive',
        name: '灵敏响应（内置）',
        config: {
            ...DEFAULT_STREAM_CONFIG,
            detrendWindow: 1,
            normWindow: 2,
            amplitudeWindow: 0.25,
            volume: 0.7,
            freqEnergyProportion: 0.6,
            directionalFreqShift: 0.4,
            positionalEffectStrength: 0.6,
        },
    },
]

// 将存储中的自定义模式与内置模式合并成完整列表
export function mergeStreamModes(saved) {
    const builtin = BUILTIN_STREAM_MODES.map((mode) => ({
        id: mode.id,
        name: mode.name,
        builtin: true,
        config: { ...mode.config },
    }))
    const custom = (Array.isArray(saved) ? saved : [])
        .filter((mode) => mode && typeof mode.id === 'string' && !mode.builtin)
        .map((mode) => ({
            id: mode.id,
            name: mode.name || '未命名模式',
            builtin: false,
            config: { ...DEFAULT_STREAM_CONFIG, ...(mode.config || {}) },
        }))
    return [...builtin, ...custom]
}

// 可在流式过程中实时调整的参数（悬浮面板据此生成控件）
export const STREAM_SLIDERS = [
    {
        key: 'detrendWindow',
        label: '去趋势窗口 (秒)',
        min: 0.5,
        max: 5,
        step: 0.1,
        digits: 1,
        tip: '作用：过滤镜头平移/缓慢移动的背景漂移<br>' +
            '小值（0.5-1s）：保留更多真实运动细节，适合手持抖动场景<br>' +
            '大值（2-5s）：能更好消除背景移动，适合三脚架拍摄<br>' +
            '推荐：1.5-3.0 秒',
    },
    {
        key: 'normWindow',
        label: '归一化窗口 (秒)',
        min: 1,
        max: 20,
        step: 0.5,
        digits: 1,
        tip: '作用：决定"几乎无变化时是否归零"的灵敏度<br>' +
            '小值（1-2s）：响应快，但微小波动容易被误认为运动<br>' +
            '大值（10-20s）：微小波动完全被平滑掉，静帧时容易归零<br>' +
            '推荐：3.0-8.0 秒（根据画面动态程度调整）',
    },
    {
        key: 'amplitudeWindow',
        label: '振幅窗口 (秒)',
        min: 0.1,
        max: 2,
        step: 0.05,
        digits: 2,
        tip: '作用：RMS 能量计算的时间窗口，控制能量平滑程度<br>' +
            '小值（0.1-0.3s）：对瞬间动作敏感，但可能有跳变和噪声<br>' +
            '大值（0.8-2s）：能量曲线非常平滑稳定，适合慢速场景<br>' +
            '推荐：0.5-1.5 秒',
    },
    {
        key: 'volume',
        label: '音量 (0-1)',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '作用：压缩整体动态范围，类似压缩器的阈值<br>' +
            '小值（0.3-0.5）：弱信号也能听到，强信号不会爆，适合长时间视频<br>' +
            '大值（0.7-1.0）：对比度更强，瞬间爆发更明显，但容易有爆音<br>' +
            '推荐：0.3-0.6',
    },
    {
        key: 'freqEnergyProportion',
        label: '频率能量占比 (0-1)',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '作用：决定频率更多来自位置变化还是原始速度<br>' +
            '小值（0-0.3）：频率更稳定，但缺少爆发感和细节<br>' +
            '大值（0.7-1.0）：瞬间速度对频率影响更大，响应更快<br>' +
            '推荐：0.4-0.6',
    },
    {
        key: 'directionalFreqShift',
        label: '方向频移 (0-1)',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '作用：上下行程的频率差异强度（类似多普勒效应）<br>' +
            '小值（0-0.3）：上/下行音调几乎一致，适合平稳场景<br>' +
            '大值（0.7-1.0）：上行和下行频率区分明显，增加层次感<br>' +
            '推荐：0.25-0.5',
    },
    {
        key: 'positionalEffectStrength',
        label: '位置效应 (0-1)',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '作用：控制 A/B 通道的左右分离程度<br>' +
            '关闭（0）：A 和 B 通道完全相同，适合单声道设备<br>' +
            '开启（0.5-1）：低频集中在 B 通道，高频在 A 通道，增强立体声效果<br>' +
            '推荐：0-0.5（根据设备声道数调整）',
    },
]

export const STREAM_FLIP = { key: 'flipDirectionalFreqShift', label: '翻转方向频移' }

// ======================= 音频同步 =======================
// 音频相关滑块（扩展页面与源网页悬浮面板共用）
export const AUDIO_SYNC_SLIDERS = [
    {
        key: 'audioVolumeDepth',
        label: '音量调制深度 (0-1)',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '音频振幅推动「音量」参数向上的幅度<br>' +
            '0：不调制，1：安静时保持基础音量，最大声时接近满音量<br>' +
            '推荐：0.4-0.7',
    },
    {
        key: 'audioPowerDepth',
        label: '电源调制深度 (0-1)',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '音频振幅映射到 Howl 电源强度的幅度，最终不会超过设备 status 返回的 power_a_limit / power_b_limit<br>' +
            '推荐：0.4-0.8',
    },
    {
        key: 'audioFreqDepth',
        label: '频率调制深度 (0-1)',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '用音频频谱重心（20-2400Hz 对应波形 1-200Hz）推动脉冲频率 freqA/freqB 的偏移量<br>' +
            '低频段偏慢、高频段偏快；安静时自动不生效<br>' +
            '推荐：0.15-0.4',
    },
    {
        key: 'audioGain',
        label: '输入增益 (0.5-4)',
        min: 0.5,
        max: 4,
        step: 0.1,
        digits: 1,
        tip: '音频能量进入调制前的放大倍数，声音偏小时可调大',
    },
    {
        key: 'audioSmoothing',
        label: '音频采样平滑 (0-0.95)',
        min: 0,
        max: 0.95,
        step: 0.05,
        digits: 2,
        tip: '越大越平滑、跟随越慢；越小越灵敏、变化越突兀<br>' +
            '推荐：0.5-0.75',
    },
]

// 直接修改即生效的音频参数键（无需重建流式连接）
export const AUDIO_SYNC_LIVE_KEYS = [
    'audioSyncEnabled',
    'audioSpectrumEnabled',
    'audioVolumeEnabled',
    'audioGainEnabled',
    'audioSmoothingEnabled',
    'audioPowerEnabled',
    'audioPowerSplit',
    'audioPowerFromZero',
    'audioFreqEnabled',
    ...AUDIO_SYNC_SLIDERS.map((slider) => slider.key),
    'audioPowerLowToB',
]
