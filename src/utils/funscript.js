// src/utils/funscript.js

/**
 * 默认的全局配置参数
 */
export const DEFAULT_CONFIG = {
  // ================== 信号处理与特征提取 ==================
  /** 
   * 去趋势窗口大小（单位：秒）。
   * 作用：通过滑动平均消除低频信号漂移（如镜头缓慢平移）。
   * 设为 0 则使用全局线性去趋势；建议设置为一个完整动作周期的时长（如 1.5 - 3.0）。
   */
  detrendWindow: 1.5,
  
  /** 
   * 归一化窗口大小（单位：秒）。
   * 作用：将去趋势后的信号局部拉伸至 [0, 1] 范围，确保无论动作快慢，都能映射到脚本的 0-99 范围。
   * 设为 0 则使用全局 Min-Max 归一化；建议设置为 2.0 - 5.0。
   */
  normWindow: 4,
  
  /** 
   * 是否启用关键帧精简。
   * true：只保留局部极值（波峰/波谷），文件小且动作平滑。
   * false：保留所有有效帧（文件极大，动作可能卡顿，仅用于调试）。
   */
  enableKeyframeReduction: true,
  
  /** 
   * 关键帧提取阈值。
   * 作用：在归一化空间中，只有当相邻两个极值的 y 轴差值大于该值时，才会被记录为关键帧。
   * 用于过滤微小的抖动，数值越大，保留的关键帧越少（曲线越平滑）。
   */
  peakThreshold: 0.03,
  
  /** 
   * 最小关键帧间隔（单位：毫秒）。
   * 作用：防止在同一段动作内提取出过密的关键帧（如 1ms 内连续生成多个点），避免设备抽筋。
   */
  minKeyframeIntervalMs: 50,
  
  // ================== 光流计算控制 ==================
  /** 
   * 是否平衡全局运动（抵消镜头移动）。
   * true：计算局部光流时，减去画面的全局平移向量，只保留独立物体的相对运动（原版 FunscriptFlow 的默认行为）。
   * false：直接使用原始光流，画面只要有东西动就会产生脚本。
   */
  balanceGlobalMotion: true,
  
  // ================== 输出配置 ==================
  /** 
   * 生成 Funscript 的起始位置值（通常为 0）。
   */
  posMin: 0,
  
  /** 
   * 生成 Funscript 的结束位置值（通常为 99，代表设备的最大行程）。
   */
  posMax: 100,
}

/**
 * 梯形法则时间积分
 * 
 * 【算法说明】
 * 光流输出的是“速度（位移/时间）”。要得到代表最终位置的动作曲线，必须将速度在时间上进行积分。
 * 这里使用微积分中的“梯形法则”来近似计算：每两帧之间的位移 ≈ (速度1 + 速度2) / 2 * 时间差。
 * 将所有这些小块的位移累加起来，就能得到一条连续的位移曲线。
 * 
 * @param {{t:number, magnitude:number}[]} samples 包含时间戳(t)和带正负号的速度(magnitude)的采样数组
 * @returns {{t:number, value:number}[]} 积分后的位移序列
 */
export function trapezoidalIntegrate(samples) {
  const result = []
  let acc = 0 // 累积的位移量
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i]
    if (i === 0) {
      result.push({ t: cur.t, value: 0 }) // 初始位置设为 0
      continue
    }
    const prev = samples[i - 1]
    const dt = (cur.t - prev.t) / 1000 // 将毫秒转换为秒
    // 梯形面积公式计算这一小段时间内的位移
    acc += ((prev.magnitude + cur.magnitude) / 2) * dt
    result.push({ t: cur.t, value: acc })
  }
  return result
}

/**
 * 滑动窗口去趋势 + 滑动窗口归一化
 * 
 * 【算法说明】
 * 1. 去趋势（Detrend）：
 *    积分后的信号会存在低频漂移（比如一路往上走，或者由于镜头运动导致基准线偏移）。
 *    为了保留相对的动作幅度，我们计算窗口内的局部平均值，然后用当前值减去这个平均值。
 *    （如果是全局去趋势，则是减去首尾连线的线性差值）。
 * 
 * 2. 归一化（Normalize）：
 *    去趋势后的数值范围是不固定的。为了映射到 Funscript 的 0-99 范围，需要将其拉伸到 [0, 1]。
 *    这里使用滑动窗口内的最大/最小值进行缩放：(当前值 - 窗口最小值) / (窗口最大值 - 窗口最小值)。
 *    这样不仅能抵抗全局漂移，还能确保每一段动作都能满幅输出。
 * 
 * @param {{t:number, value:number}[]} integral 积分后的序列
 * @param {number} detrendWindowSec 去趋势窗口（秒），0 表示全局处理
 * @param {number} normWindowSec 归一化窗口（秒），0 表示全局处理
 * @returns {{t:number, value:number}[]} 处理并归一化至 [0,1] 的序列
 */
export function detrendAndNormalizeWindow(integral, detrendWindowSec, normWindowSec) {
  if (integral.length === 0) return []
  const n = integral.length
  const detrendMs = detrendWindowSec * 1000
  const normMs = normWindowSec * 1000
  
  let detrended = []
  
  // ===== 1. 去趋势处理 =====
  if (detrendMs <= 0) {
    // 【全局线性去趋势】寻找首尾点，计算斜率，减去连线
    const t0 = integral[0].t, t1 = integral[n - 1].t
    const v0 = integral[0].value, v1 = integral[n - 1].value
    const slope = t1 - t0 !== 0 ? (v1 - v0) / (t1 - t0) : 0
    detrended = integral.map(p => ({
      t: p.t,
      // 减去基准线
      value: p.value - (v0 + slope * (p.t - t0))
    }))
  } else {
    // 【滑动窗口去趋势】使用双指针维护一个滑动窗口，减去窗口内的平均值
    let sum = 0
    let left = 0
    for (let right = 0; right < n; right++) {
      const currentT = integral[right].t
      const currentV = integral[right].value
      sum += currentV
      
      // 如果当前时间 - 左边时间 > 窗口大小，说明左边的点过期了，移出窗口
      while (currentT - integral[left].t > detrendMs) {
        sum -= integral[left].value
        left++
      }
      
      const mean = sum / (right - left + 1) // 计算当前窗口内的局部平均值
      detrended.push({ t: currentT, value: currentV - mean }) // 信号减去局部均值
    }
  }

  // ===== 2. 归一化处理 =====
  const normalized = []
  if (normMs <= 0) {
    // 【全局 Min-Max 归一化】找出整个视频的极值
    let min = Infinity, max = -Infinity
    for (const p of detrended) {
      if (p.value < min) min = p.value
      if (p.value > max) max = p.value
    }
    const range = max - min || 1
    for (const p of detrended) {
      normalized.push({ t: p.t, value: (p.value - min) / range })
    }
  } else {
    // 【滑动窗口 Min-Max 归一化】每个点只使用其时间窗口内的极值来拉伸
    let left = 0
    for (let right = 0; right < n; right++) {
      const currentT = detrended[right].t
      
      // 维护窗口左边界
      while (currentT - detrended[left].t > normMs) {
        left++
      }
      
      // 暴力寻找当前窗口内的最大/最小值（数据量小，性能可接受）
      let min = Infinity, max = -Infinity
      for (let i = left; i <= right; i++) {
        if (detrended[i].value < min) min = detrended[i].value
        if (detrended[i].value > max) max = detrended[i].value
      }
      
      const range = max - min
      if (range < 1e-6) {
        // 如果窗口内信号几乎是平的，输出中间值 0.5，避免除零
        normalized.push({ t: currentT, value: 0.5 })
      } else {
        normalized.push({ t: currentT, value: (detrended[right].value - min) / range })
      }
    }
  }
  
  return normalized
}

/**
 * 提取局部极值（极大值和极小值）
 * 
 * 【算法说明】
 * 遍历归一化后的序列。如果一个点的值比它前面和后面的点都要大（或都要小），它就是一个波峰（或波谷）。
 * 只有满足以下条件的极值才会被保留：
 * 1. 与上一个关键帧的数值差，大于 peakThreshold（过滤微小抖动）。
 * 2. 距离上一个关键帧的时间差，大于 minIntervalMs（防止抽筋）。
 * 
 * @param {{t:number, value:number}[]} normalized 归一化后的序列
 * @param {number} threshold 极值差阈值（0-1之间）
 * @param {number} minIntervalMs 最小时间间隔（毫秒）
 * @returns {{t:number, value:number}[]} 精简后的关键帧数组
 */
export function extractLocalExtrema(normalized, threshold, minIntervalMs) {
  const keyframes = []
  const n = normalized.length
  if (n < 3) return keyframes

  // 检查当前时间是否距离上一个关键帧太近
  const farEnough = (t) => {
    if (keyframes.length === 0) return true
    return t - keyframes[keyframes.length - 1].t >= minIntervalMs
  }

  // 遍历寻找波峰波谷 (从索引 1 到 n-2，因为首尾没有双边对比)
  for (let i = 1; i < n - 1; i++) {
    const prev = normalized[i - 1].value
    const cur = normalized[i].value
    const next = normalized[i + 1].value

    // 判断是否为局部极大值或局部极小值
    const isLocalMax = cur > prev && cur >= next
    const isLocalMin = cur < prev && cur <= next
    if (!isLocalMax && !isLocalMin) continue

    // 检查幅度变化是否足够大（大于阈值）
    if (keyframes.length > 0) {
      const lastVal = keyframes[keyframes.length - 1].value
      if (Math.abs(cur - lastVal) < threshold) continue
    }
    
    // 检查时间间隔
    if (!farEnough(normalized[i].t)) continue

    keyframes.push({ t: normalized[i].t, value: cur })
  }

  // 极端情况处理：如果视频从头到尾都在单调递增或递减，没有任何极值
  if (keyframes.length === 0) {
    return [
      { t: normalized[0].t, value: normalized[0].value },
      { t: normalized[n - 1].t, value: normalized[n - 1].value },
    ]
  }

  // 首尾补点：确保动作从视频开头和结尾开始延伸
  if (keyframes[0].t > normalized[0].t + 200) {
    keyframes.unshift({ t: normalized[0].t, value: normalized[0].value })
  }
  if (keyframes[keyframes.length - 1].t < normalized[n - 1].t - 200) {
    keyframes.push({ t: normalized[n - 1].t, value: normalized[n - 1].value })
  }

  return keyframes
}

/**
 * 构建 Funscript 的 JSON 对象结构
 * 
 * @param {{t:number, value:number}[]} keyframes 关键帧序列（value 在 0-1 之间）
 * @param {number} durationSec 视频总时长（秒）
 * @param {number} posMin 最小位置映射（通常 0）
 * @param {number} posMax 最大位置映射（通常 99）
 * @returns {Object} 符合 Funscript 1.0 标准的对象
 */
export function buildFunscript(keyframes, durationSec, posMin = 0, posMax = 99, title = 'output') {
  // 把 0-1 的归一化信号映射到 0-99，并确保时间是有序的
  const actions = keyframes
    .map((kf) => ({
      at: Math.round(kf.t),
      pos: Math.round(kf.value * (posMax - posMin) + posMin),
    }))
    .sort((a, b) => a.at - b.at)

  return {
    version: '1.0',
    actions,
    metadata: {
      title: title, // 👈 新增在这里
      duration: Math.round(durationSec),
      generatedBy: 'oflow-vue3-advanced',
    },
  }
}