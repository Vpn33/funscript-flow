// 实时流式输出参数：扩展页面与源网页悬浮面板共用同一份定义
export const DEFAULT_STREAM_CONFIG = {
    pulseRateHz: 10,
    bufferSize: 3,
    interpolate: false,
    amplitudeWindow: 0.5,
    volume: 0.5,
    freqEnergyProportion: 0.5,
    directionalFreqShift: 0.25,
    flipDirectionalFreqShift: false,
    positionalEffectStrength: 0.5,
}

// 修改后需要重建流式连接才生效的参数
export const STREAM_START_KEYS = ['pulseRateHz', 'bufferSize', 'interpolate']

// 可在流式过程中实时调整的参数（悬浮面板据此生成控件）
export const STREAM_SLIDERS = [
    {
        key: 'amplitudeWindow',
        label: '振幅窗口 (秒)',
        min: 0.1,
        max: 2,
        step: 0.05,
        digits: 2,
        tip: '对应设备端 amplitudeWindow，越大越平滑。',
    },
    {
        key: 'volume',
        label: '音量',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '对应 volume，越大整体强度越高、动态范围越小。',
    },
    {
        key: 'freqEnergyProportion',
        label: '频率能量占比',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '对应 freqEnergyProportion，决定频率更多来自位置还是能量。',
    },
    {
        key: 'directionalFreqShift',
        label: '方向频移',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '对应 directionalFreqShift，上下行程的频差。',
    },
    {
        key: 'positionalEffectStrength',
        label: '位置效应强度',
        min: 0,
        max: 1,
        step: 0.01,
        digits: 2,
        tip: '对应 positionalEffectStrength，低位置偏 A、高位置偏 B 的程度。',
    },
]

export const STREAM_FLIP = { key: 'flipDirectionalFreqShift', label: '翻转方向频移' }
