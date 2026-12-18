﻿<template>
    <div class="app-container">
        <header class="app-header">
            <h1>Funscript Flow 生成器 <div class="version"> Ver. {{ pkg.version }}</div>
            </h1>

            <div class="subtitle">根据视频光流计算转化为Funscript脚本或Howl数据流</div>
        </header>

        <div class="main-grid">
            <!-- ================= 左侧：工作区 ================= -->
            <div class="left-column">
                <!-- 视频预览卡片 -->
                <div class="card">
                    <div class="video-wrapper" ref="videoWrapperRef">
                        <video ref="videoRef" class="preview"
                            :controls="phase === 'idle' || phase === 'ready' || phase === 'done'" playsinline
                            crossorigin="anonymous" @loadedmetadata="onLoadedMetadata" @ended="handleEnded"
                            @pause="handlePause" @playing="handlePlaying" @waiting="handleWaiting" @play="handlePlay"
                            @seeked="handleSeeked" @canplay="handleCanPlay" />

                        <canvas v-show="config.useRoi && phase === 'ready'" ref="canvasRef" class="roi-canvas"
                            @mousedown="startDraw" @mousemove="drawing" @mouseup="endDraw" @mouseleave="endDraw" />

                        <div v-if="phase === 'capturing' && !status" class="video-mask"></div>

                        <!-- 空状态提示 -->
                        <div v-if="!videoLoaded" class="video-placeholder">
                            请选择本地文件或从右侧网页监听器抓取视频
                        </div>
                    </div>

                    <!-- 音频频谱带 -->
                    <div v-show="streamConfig.audioSyncEnabled && streamConfig.audioSpectrumEnabled"
                        class="video-spectrum">
                        <canvas ref="spectrumCanvasRef"></canvas>
                    </div>

                    <!-- 进度区域 -->
                    <div class="progress-wrap">
                        <div class="progress-bar">
                            <div class="progress-fill" :style="{ width: progress + '%' }"></div>
                        </div>
                        <div class="progress-info">
                            <span class="phase-label">{{ phaseLabel }}</span>
                            <span class="percent">{{ progress.toFixed(1) }}%</span>
                        </div>
                        <div v-if="phase === 'capturing'" class="progress-sub">
                            已采集 {{ sampleCount }} 帧 · {{ currentTimeText }} / {{ durationText }}
                            <span v-if="status" class="warn-text">({{ status }})</span>
                        </div>
                    </div>

                    <!-- 操作按钮 -->
                    <div class="action-row">
                        <input type="file" accept="video/*,.ts"
                            :disabled="phase === 'capturing' || phase === 'processing'" @change="onFileChange"
                            class="file-input" />

                        <button v-if="phase !== 'capturing' && phase !== 'processing'" class="btn btn-primary"
                            :disabled="!videoLoaded || (config.useRoi && roi.w === 0) || isStreaming"
                            @click="handleStartClick">
                            ▶ 开始分析
                        </button>

                        <button v-if="phase === 'capturing'" class="btn btn-danger" @click="stopAndProcess">
                            ■ 停止分析并保存
                        </button>
                    </div>

                    <!-- 推送到设备后的脚本热力图 -->
                    <div v-if="videoHeatmapVisible" class="video-heatmap">
                        <div class="video-heatmap-header">
                            <span class="video-heatmap-title" :title="videoHeatmapTitle">脚本热力图 · {{ videoHeatmapTitle
                            }}</span>
                            <button class="btn btn-small" @click="videoHeatmapVisible = false">隐藏</button>
                        </div>
                        <canvas ref="videoHeatmapCanvas" class="video-heatmap-canvas" width="800" height="90"></canvas>
                    </div>
                </div>

                <!-- 日志输出卡片 -->
                <div class="card log-card">
                    <div class="card-header">运行日志</div>
                    <div ref="logContainer" class="log-content">
                        <div v-if="logs.length === 0" class="log-empty">暂无日志输出…</div>
                        <div v-for="(line, i) in logs" :key="i" :class="line.cls">
                            {{ line.msg }}
                        </div>
                    </div>
                </div>
            </div>

            <!-- ================= 右侧：配置区 ================= -->
            <div class="right-column">
                <!-- Howl 设备连接配置卡片 -->
                <div class="card">
                    <div class="card-header">
                        <span>🔗 Howl 设备连接</span>
                        <label style="font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 4px;">
                            <input type="checkbox" v-model="howlConfig.howlEnabled" /> 启用
                        </label>
                    </div>

                    <div class="setting-group" v-if="howlConfig.howlEnabled">
                        <div class="input-group">
                            <label>服务器地址 (Server URL):</label>
                            <input type="text" v-model="howlConfig.serverAddress" placeholder="http://127.0.0.1" />
                        </div>
                        <div class="input-group" style="margin-top: 8px;">
                            <label>端口 (Port):</label>
                            <input type="number" v-model.number="howlConfig.port" placeholder="4695" />
                        </div>
                        <div class="input-group" style="margin-top: 8px;">
                            <label>授权密钥 (Howl Key 可选):</label>
                            <input type="text" v-model="howlConfig.howlKey" placeholder="请输入密钥..." />
                        </div>
                        <div class="checkbox-group" style="margin-top: 10px;">
                            <label>
                                <input type="checkbox" v-model="howlConfig.syncWithVideo"
                                    @change="onSyncWithVideoChange" />
                                跟随视频同步播放
                            </label>
                        </div>
                        <div class="tip-text" v-if="howlConfig.syncWithVideo">
                            💡 需先推送脚本；播放/暂停/拖动进度/缓冲时会自动调用 start_player、stop_player、seek。
                        </div>
                        <button class="btn btn-primary btn-small" style="margin-top: 12px; width: 100%;"
                            @click="saveHowlConfig">
                            保存连接设置
                        </button>
                    </div>
                    <div v-else class="tip-text">未启用 Howl 服务。勾选“启用”以配置连接并推送脚本。</div>
                </div>


                <!-- Howl 设备状态监控 -->
                <div class="card">
                    <div class="card-header">
                        <span>📊 Howl 设备状态</span>
                        <button class="btn btn-small" @click="refreshHowlStatus" title="刷新状态">↻</button>
                    </div>

                    <div class="howl-status-container">
                        <div class="status-row">
                            <span class="status-label">设备状态:</span>
                            <span
                                :class="{ 'status-ok': howlStatus.connected, 'status-error': !howlStatus.connected }">{{
                                    howlStatus.connected ? '已连接' : '未连接' }}</span>
                        </div>

                        <div class="setting-group" v-if="howlStatus.connected">
                            <div class="setting-item">
                                <div class="setting-row">
                                    <span>A 通道强度:</span>
                                    <span><span class="slider-value">{{ formatPower(howlStatus.options.power_a)
                                    }}</span> / {{ howlStatus.options.power_a_limit }}</span>
                                </div>
                                <input type="range" min="0" :max="howlStatus.options.power_a_limit"
                                    v-model.number="howlStatus.options.power_a"
                                    @input="updateChannelPower(0, howlStatus.options.power_a)" />
                            </div>

                            <div class="setting-item">
                                <div class="setting-row">
                                    <span>B 通道强度:</span>
                                    <span><span class="slider-value">{{ formatPower(howlStatus.options.power_b)
                                    }}</span> / {{ howlStatus.options.power_b_limit }}</span>
                                </div>
                                <input type="range" min="0" :max="howlStatus.options.power_b_limit"
                                    v-model.number="howlStatus.options.power_b"
                                    @input="updateChannelPower(1, howlStatus.options.power_b)" />
                            </div>
                        </div>

                        <div class="status-row" style="margin-top: 12px;">
                            <span class="status-label">播放器:</span>
                            <span
                                :class="{ 'status-playing': howlStatus.player.playing, 'status-paused': !howlStatus.player.playing }">{{
                                    howlStatus.player.playing ? '播放中' : '已暂停' }}</span>
                            <button class="btn btn-small" @click="toggleHowlPlayer"
                                :title="howlStatus.player.playing ? '暂停' : '开始播放'">
                                {{ howlStatus.player.playing ? '⏸' : '▶' }}
                            </button>
                        </div>

                        <div class="status-row">
                            <span class="status-label">当前播放:</span>
                            <span>{{ howlStatus.player.title || '无' }}</span>
                        </div>

                        <div class="status-row" style="margin-top: 4px;">
                            <span class="status-label">进度:</span>
                            <span>{{ formatDuration(howlStatus.player.position) }} / {{
                                formatDuration(howlStatus.player.duration) }}</span>
                        </div>

                        <div class="setting-group" style="margin-top: 12px;">
                            <div class="checkbox-group">
                                <label><input type="checkbox" v-model="howlStatus.options.mute"
                                        @change="toggleMute" />静音</label>
                                <label><input type="checkbox" v-model="howlStatus.options.auto_increase_power"
                                        @change="toggleAutoIncrease" />自动增加功率</label>
                                <label><input type="checkbox" v-model="howlStatus.options.swap_channels"
                                        @change="toggleSwapChannels" />交换通道</label>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 实时流式输出卡片 -->
                <div class="card">
                    <div class="card-header">
                        <span>🌊 实时流式输出</span>
                        <button class="btn btn-small" @click="resetStreamConfig" title="恢复为当前模式保存的参数值">重置为模式默认</button>
                    </div>

                    <div class="mode-bar">
                        <select class="mode-select" v-model="activeStreamModeId" @change="onStreamModeChange"
                            title="选择参数模式">
                            <option v-for="mode in streamModes" :key="mode.id" :value="mode.id">{{ mode.name }}
                            </option>
                        </select>
                        <button class="btn btn-small" :disabled="isActiveModeBuiltin" @click="saveStreamMode"
                            title="用当前参数覆盖保存到所选模式">保存</button>
                        <button class="btn btn-small" @click="saveStreamModeAs" title="将当前参数另存为新模式">另存为</button>
                        <button class="btn btn-small" :disabled="isActiveModeBuiltin" @click="deleteStreamMode"
                            title="删除所选模式">删除</button>
                    </div>

                    <div class="setting-group">
                        <div class="input-group">
                            <label>脉冲速率 (Hz):</label>
                            <input type="number" min="1" max="60" :disabled="isStreaming"
                                v-model.number="streamConfig.pulseRateHz" />
                        </div>
                        <div class="input-group" style="margin-top: 8px;">
                            <label>缓冲大小 (2-40):</label>
                            <input type="number" min="2" max="40" :disabled="isStreaming"
                                v-model.number="streamConfig.bufferSize" />
                        </div>
                        <div class="checkbox-group" style="margin-top: 8px;">
                            <label>
                                <input type="checkbox" v-model="streamConfig.interpolate" :disabled="isStreaming" />
                                插值模式
                            </label>
                            <label>
                                <input type="checkbox" v-model="streamConfig.showAdvanced" /> 高级
                            </label>
                        </div>
                        <div class="btn-row">
                            <button class="btn btn-primary flex-1"
                                :disabled="!videoLoaded || isStreaming || isStartingStream || phase === 'capturing' || phase === 'processing'"
                                @click="startStreaming">开始流式</button>
                            <button class="btn btn-danger flex-1" :disabled="!isStreaming"
                                @click="stopStreaming('手动停止')">停止流式</button>
                        </div>
                        <div class="tip-text">
                            {{ isStreaming ? (streamingStatus || '流式输出中…') : '将光流实时合成为 Pulse' }}
                        </div>
                    </div>

                    <div class="audio-sync">
                        <div class="audio-sync-head">
                            <label class="audio-toggle">
                                🎞️ 光流同步
                            </label>
                        </div>
                        <fieldset v-if="streamConfig.showAdvanced" class="advanced-settings">
                            <div class="tip-text" style="margin-bottom: 12px;">
                                💡 以下参数可在流式过程中实时调整，约 0.3 秒渐变平滑过渡。
                            </div>
                            <div class="setting-item" v-for="slider in STREAM_SLIDERS" :key="slider.key">
                                <div class="setting-row">
                                    <label>{{ slider.label }}:</label>
                                    <span class="slider-value">{{
                                        Number(streamConfig[slider.key]).toFixed(slider.digits)
                                    }}</span>
                                </div>
                                <input type="range" :min="slider.min" :max="slider.max" :step="slider.step"
                                    v-model.number="streamConfig[slider.key]" />
                                <div class="tip-text" v-html="slider.tip"></div>
                            </div>
                            <div class="setting-item">
                                <div class="setting-row">
                                    <label><input type="checkbox" v-model="streamConfig[STREAM_FLIP.key]" />
                                        {{ STREAM_FLIP.label }}</label>
                                </div>
                            </div>
                        </fieldset>
                    </div>

                    <!-- 音频同步 -->
                    <div class="audio-sync">
                        <div class="audio-sync-head">
                            <label class="audio-toggle">
                                <input type="checkbox" v-model="streamConfig.audioSyncEnabled" />
                                🎵 音频同步
                            </label>
                            <span class="audio-sync-status" v-if="streamConfig.audioSyncEnabled">
                                {{ isStreaming ? (audioSyncStatus || '等待音频…') : '开始流式后生效' }}
                            </span>
                        </div>

                        <div v-if="streamConfig.audioSyncEnabled" class="audio-sync-body">
                            <!-- 振幅 → 音量 -->
                            <div class="audio-param">
                                <label>
                                    <input type="checkbox" v-model="streamConfig.audioVolumeEnabled" />
                                    振幅 → 音量
                                </label>
                                <template v-if="streamConfig.audioVolumeEnabled">
                                    <div class="setting-row">
                                        <span>调制深度</span>
                                        <span class="slider-value">{{ Number(streamConfig.audioVolumeDepth).toFixed(2)
                                        }}</span>
                                    </div>
                                    <input type="range" min="0" max="1" step="0.01"
                                        v-model.number="streamConfig.audioVolumeDepth" />
                                    <div class="tip-text" v-html="getSliderTip('audioVolumeDepth')"></div>
                                </template>
                            </div>

                            <!-- 振幅 → 电源强度 -->
                            <div class="audio-param">
                                <label>
                                    <input type="checkbox" v-model="streamConfig.audioPowerEnabled" />
                                    振幅 → 电源强度
                                </label>
                                <template v-if="streamConfig.audioPowerEnabled">
                                    <div class="audio-sub">
                                        <label>
                                            <input type="checkbox" v-model="streamConfig.audioPowerSplit" />
                                            A/B 分频映射（低频→A，高频→B）
                                        </label>
                                        <label>
                                            <input type="checkbox" v-model="streamConfig.audioPowerLowToB" />
                                            低频→B 通道（反向）
                                        </label>
                                        <label>
                                            <input type="checkbox" v-model="streamConfig.audioPowerFromZero" />
                                            从 0 强度开始计算
                                        </label>
                                    </div>
                                    <div class="setting-row">
                                        <span>调制深度</span>
                                        <span class="slider-value">{{ Number(streamConfig.audioPowerDepth).toFixed(2)
                                        }}</span>
                                    </div>
                                    <input type="range" min="0" max="1" step="0.01"
                                        v-model.number="streamConfig.audioPowerDepth" />
                                    <div class="tip-text" v-html="getSliderTip('audioPowerDepth')"></div>
                                </template>
                            </div>

                            <!-- 频谱 → 波形频率 -->
                            <div class="audio-param">
                                <label>
                                    <input type="checkbox" v-model="streamConfig.audioFreqEnabled" />
                                    频谱 → 波形频率
                                </label>
                                <template v-if="streamConfig.audioFreqEnabled">
                                    <div class="setting-row">
                                        <span>调制深度</span>
                                        <span class="slider-value">{{ Number(streamConfig.audioFreqDepth).toFixed(2)
                                        }}</span>
                                    </div>
                                    <input type="range" min="0" max="1" step="0.01"
                                        v-model.number="streamConfig.audioFreqDepth" />
                                    <div class="tip-text" v-html="getSliderTip('audioFreqDepth')"></div>
                                </template>
                            </div>

                            <!-- 通用参数 -->
                            <div class="audio-param">
                                <label>
                                    <input type="checkbox" v-model="streamConfig.audioGainEnabled" />
                                    输入增益（0.5-4）
                                </label>
                                <template v-if="streamConfig.audioGainEnabled">
                                    <div class="setting-row">
                                        <span>增益值</span>
                                        <span class="slider-value">{{ Number(streamConfig.audioGain).toFixed(1)
                                            }}</span>
                                    </div>
                                    <input type="range" min="0.5" max="4" step="0.1"
                                        v-model.number="streamConfig.audioGain" />
                                    <div class="tip-text" v-html="getSliderTip('audioGain')"></div>
                                </template>

                                <label>
                                    <input type="checkbox" v-model="streamConfig.audioSmoothingEnabled" />
                                    音频平滑（0-0.95）
                                </label>
                                <template v-if="streamConfig.audioSmoothingEnabled">
                                    <div class="setting-row">
                                        <span>平滑值</span>
                                        <span class="slider-value">{{ Number(streamConfig.audioSmoothing).toFixed(2)
                                            }}</span>
                                    </div>
                                    <input type="range" min="0" max="0.95" step="0.05"
                                        v-model.number="streamConfig.audioSmoothing" />
                                    <div class="tip-text" v-html="getSliderTip('audioSmoothing')"></div>
                                </template>
                            </div>

                            <div class="audio-param">
                                <label>
                                    <input type="checkbox" v-model="streamConfig.audioSpectrumEnabled" />
                                    显示频谱带
                                </label>
                            </div>

                            <div class="tip-text">
                                💡 若音频无响应，请确认视频未被静音；跨域视频需要允许 CORS 才能分析音频。
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 网页监听器卡片 -->
                <div class="card">
                    <div class="card-header">
                        <span>网页视频监听器 ({{ listeners.length }})</span>
                        <div class="btn-group-listeners">
                            <button class="btn btn-small btn-secondary" title="从 JSON 文件导入监听器配置" @click="handleImport">
                                ⬇️ 导入
                            </button>
                            <button class="btn btn-small btn-secondary" title="导出为 JSON 文件" @click="handleExport">
                                ⬆️ 导出
                            </button>
                            <button v-if="!isEditing" class="btn btn-small" @click="startAddListener">➕ 添加</button>
                        </div>

                    </div>

                    <!-- 编辑区 -->
                    <div v-if="isEditing" class="listener-config">
                        <div class="input-group">
                            <label>URL 匹配：</label>
                            <input type="text" v-model="editingListener.url" placeholder="例如: *youtube.com*" />
                        </div>
                        <div class="input-group">
                            <label>Video 选择器：</label>
                            <input type="text" v-model="editingListener.videoSelector" placeholder="video" />
                        </div>
                        <div class="input-group">
                            <label>Title 选择器：</label>
                            <input type="text" v-model="editingListener.titleSelector" placeholder="title" />
                        </div>
                        <div style="margin-top: 12px;">
                            <div class="checkbox-group" style="justify-content: flex-start;">
                                <label>
                                    <input type="checkbox" v-model="editingListener.streamWithSourcePage" />
                                    <strong>源网页流式同步</strong>
                                </label>
                            </div>
                            <div class="tip-text">
                                💡 启用后，源网页的 video 会自动按照实时流式输出的结果推送到设备；网页播放/暂停/拖动进度时，也会自动调用设备端对应接口同步控制。
                            </div>
                        </div>
                        <div class="btn-row">
                            <button class="btn btn-primary flex-1" @click="saveListener">保存</button>
                            <button class="btn btn-secondary flex-1" @click="isEditing = false">取消</button>
                        </div>
                    </div>

                    <!-- 规则列表 -->
                    <div v-if="!isEditing && listeners.length > 0" class="listener-list">
                        <div v-for="item in listeners" :key="item.id" class="listener-item"
                            :class="{ 'is-matched': matchedListenerIds.includes(item.id) }">
                            <div class="item-info">
                                <div class="item-url" :title="item.url">{{ item.url }}</div>
                                <div class="item-status">
                                    <span v-if="matchedListenerIds.includes(item.id)" class="text-success">✅ 已匹配</span>
                                    <span v-else class="text-muted">未匹配</span>
                                </div>
                            </div>
                            <div class="item-actions">
                                <button class="btn btn-small btn-primary"
                                    :disabled="phase === 'capturing' || phase === 'processing'"
                                    @click="loadNetworkVideo(null, item, true)">抓取</button>
                                <button class="btn btn-small" @click="editListener(item)">改</button>
                                <button class="btn btn-small btn-danger-outline"
                                    @click="deleteListener(item.id)">删</button>
                            </div>
                        </div>
                    </div>
                    <div v-else-if="!isEditing && listeners.length === 0" class="empty-tips">暂无规则，点击右上角添加。</div>

                    <div class="current-url-debug">
                        当前页面: {{ currentPageUrl || '无法获取' }}
                    </div>
                </div>

                <!-- 光流设置卡片 -->
                <div class="card">
                    <div class="card-header">
                        <span>分析参数设置</span>
                        <button class="btn btn-small" @click="resetAnalysisConfig">重置默认</button>
                    </div>

                    <div class="setting-group">
                        <label class="setting-label">全局运动平衡：</label>
                        <select v-model="config.balanceMode" class="select-input" :disabled="phase === 'capturing'">
                            <option value="none">不处理 (None)</option>
                            <option value="mean">均值法 (Mean)</option>
                            <option value="median">中位数法 (Median)</option>
                        </select>
                        <div class="tip-text">💡 {{ balanceTip }}</div>
                    </div>

                    <div class="setting-group checkbox-group">
                        <label>
                            <input type="checkbox" v-model="config.useRoi" @change="toggleRoiMode"
                                :disabled="phase === 'capturing'" />
                            <strong>框选特定区域 (ROI)</strong>
                        </label>
                        <button v-if="config.useRoi && roi.w > 0" @click="clearRoi" class="btn btn-small">重新框选</button>
                    </div>

                    <div class="setting-group checkbox-group">
                        <label><input type="checkbox" v-model="config.showAdvanced" /> 显示高级设置</label>
                    </div>

                    <fieldset v-if="config.showAdvanced" class="advanced-settings">
                        <div class="setting-item">
                            <div class="setting-row">
                                <label>去趋势窗口 (秒):</label>
                                <input type="number" step="0.1" v-model.number="config.detrendWindow"
                                    class="number-input" />
                            </div>
                            <div class="tip-text">💡 消除镜头平移带来的低频漂移。越长越关注慢动作 (范围 [0.5~5.0] 推荐 1.5-3.0)。</div>
                        </div>
                        <div class="setting-item">
                            <div class="setting-row">
                                <label>归一化窗口 (秒):</label>
                                <input type="number" step="0.1" v-model.number="config.normWindow"
                                    class="number-input" />
                            </div>
                            <div class="tip-text">💡 局部拉伸信号。越短越容易放大微小动作 (范围 [1.0~2.0] 推荐 3.0-5.0)。</div>
                        </div>
                        <div class="setting-item">
                            <div class="setting-row">
                                <label>峰值阈值:</label>
                                <input type="number" step="0.01" v-model.number="config.peakThreshold"
                                    class="number-input" />
                            </div>
                            <div class="tip-text">💡 过滤微小抖动。越大越平滑，越小细节越多 (推荐 0.01-0.05)。</div>
                        </div>
                        <div class="setting-item">
                            <div class="setting-row">
                                <label>最小关键帧间隔 (毫秒):</label>
                                <input type="number" step="10" v-model.number="config.minKeyframeIntervalMs"
                                    class="number-input" />
                            </div>
                            <div class="tip-text">💡 防止动作过密。越大动作越舒缓 (推荐 50-100)。</div>
                        </div>
                        <div class="setting-item">
                            <div class="setting-row">
                                <label><input type="checkbox" v-model="config.enableKeyframeReduction" /> 提取关键帧</label>
                            </div>
                            <div class="tip-text">💡 开启后只保留波峰波谷；关闭则输出所有帧（文件极大）。</div>
                        </div>
                    </fieldset>
                </div>
            </div>
        </div>

        <!-- ================= 底部：脚本库 ================= -->
        <div class="card script-library">
            <div class="card-header">
                <span>📁 本地脚本库 (共 {{ scriptLibrary.length }} 个)</span>
                <button class="btn btn-small" @click="triggerImportScripts">导入</button>
            </div>
            <input ref="importScriptsInput" type="file" class="import-scripts-input"
                accept=".funscript,.json,application/json" multiple @change="onImportScripts" />

            <!-- 脚本编辑区 -->
            <div v-if="isEditingScript" class="script-editor">
                <div class="input-group">
                    <label>脚本名称：</label>
                    <input type="text" v-model="editingScript.title" placeholder="请输入脚本名称（作为文件名）" />
                </div>
                <div class="input-group">
                    <label>脚本内容 (JSON)：</label>
                    <textarea v-model="editingScript.content" class="script-content-input"
                        spellcheck="false"></textarea>
                </div>
                <div class="btn-row">
                    <button class="btn btn-primary flex-1" @click="saveScriptEdit">保存</button>
                    <button class="btn btn-secondary flex-1" @click="cancelScriptEdit">取消</button>
                </div>
            </div>

            <table class="library-table">
                <thead>
                    <tr>
                        <th>脚本名称</th>
                        <th>生成时间</th>
                        <th style="width: 120px; text-align: center;">操作</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="s in paginatedScripts" :key="s.id">
                        <td class="title-cell" :title="s.title">{{ s.title }}</td>
                        <td class="time-cell">{{ formatDate(s.createdAt) }}</td>
                        <td class="action-cell">
                            <!-- 👇 新增一层 div 专门做 flex 排版 -->
                            <div class="action-buttons">
                                <button class="btn btn-small" style="background: #0288d1; border-color: #039be5;"
                                    @click="pushToHowl(s)">推送</button>
                                <button class="btn btn-small btn-primary" @click="downloadScript(s)">下载</button>
                                <button class="btn btn-small" @click="openHeatmap(s)">热力图</button>
                                <button class="btn btn-small" @click="startEditScript(s)">编辑</button>
                                <button class="btn btn-small btn-danger-outline" @click="deleteScript(s.id)">删除</button>
                            </div>
                        </td>
                    </tr>
                    <tr v-if="scriptLibrary.length === 0">
                        <td colspan="3" class="empty-cell">暂无保存的脚本，完成一次分析即可存入。</td>
                    </tr>
                </tbody>
            </table>

            <div class="pagination" v-if="totalPages > 1">
                <button class="btn btn-small" :disabled="currentPage === 1" @click="currentPage--">上一页</button>
                <span>{{ currentPage }} / {{ totalPages }}</span>
                <button class="btn btn-small" :disabled="currentPage === totalPages" @click="currentPage++">下一页</button>
            </div>
        </div>

        <!-- 脚本热力图弹窗 -->
        <div v-if="heatmapVisible" class="heatmap-overlay" @click.self="closeHeatmap">
            <div class="heatmap-modal">
                <div class="heatmap-header">
                    <span class="heatmap-title" :title="heatmapTitle">{{ heatmapTitle }}</span>
                    <button class="btn btn-small" @click="closeHeatmap">关闭</button>
                </div>
                <canvas ref="heatmapCanvas" class="heatmap-canvas" width="1000" height="220"></canvas>
                <div class="heatmap-meta">
                    时长 {{ heatmapInfo.durationText }} · 动作点 {{ heatmapInfo.actions }} · 平均强度 {{ heatmapInfo.averageSpeed
                    }}
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
// === 逻辑部分与原版完全保持一致 ===
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import pkg from '../../package.json'
import * as oflowPkg from 'oflow'
import Hls from 'hls.js'
import {
    DEFAULT_CONFIG,
    trapezoidalIntegrate,
    detrendAndNormalizeWindow,
    extractLocalExtrema,
    buildFunscript,
} from '../utils/funscript'
import { StreamingFunscriptProcessor } from '../utils/streamPulse'
import {
    AudioReactiveAnalyzer,
    AudioPowerController,
    computeAudioTargets,
    computePowerRatios,
    effectiveSmoothing,
} from '../utils/audioReactive'
import {
    DEFAULT_STREAM_CONFIG,
    STREAM_SLIDERS,
    STREAM_FLIP,
    STREAM_START_KEYS,
    STREAM_CONFIG_STORAGE_KEY,
    STREAM_MODES_STORAGE_KEY,
    STREAM_ACTIVE_MODE_STORAGE_KEY,
    BUILTIN_STREAM_MODES,
    mergeStreamModes,
    AUDIO_SYNC_SLIDERS,
} from '../utils/streamSettings'
import { matchListenerUrl } from '../utils/urlMatch'
import { FunConverter, FunMapper } from 'funscript-utils'

const VideoFlow =
    oflowPkg.VideoFlow ||
    (oflowPkg.default && oflowPkg.default.VideoFlow) ||
    oflowPkg.default

const CONFIG_STORAGE_KEY = 'funscript_generator_config'

// 共享参数统一经 background 使用 chrome.storage.sync 读写
// （移动端 chrome.storage.local 会静默失效，background 的 sync 实测可用）
function sharedStorageGet(keys) {
    return new Promise((resolve) => {
        if (typeof chrome === 'undefined' || !chrome.runtime) { resolve({}); return }
        try {
            chrome.runtime.sendMessage(
                { type: 'shared-storage-get', keys: Array.isArray(keys) ? keys : [keys] },
                (response) => {
                    if (chrome.runtime.lastError) { resolve({}); return }
                    resolve(response && response.success ? (response.data || {}) : {})
                }
            )
        } catch (e) {
            resolve({})
        }
    })
}

function sharedStorageSet(items) {
    if (typeof chrome === 'undefined' || !chrome.runtime) return
    try {
        chrome.runtime.sendMessage({ type: 'shared-storage-set', items }, () => {
            void chrome.runtime.lastError
        })
    } catch (e) { }
}

const getInitialConfig = () => {
    const baseConfig = { ...DEFAULT_CONFIG, showAdvanced: true, balanceMode: 'mean', useRoi: false }
    try {
        const saved = localStorage.getItem(CONFIG_STORAGE_KEY)
        if (saved) return Object.assign(baseConfig, JSON.parse(saved))
    } catch (e) { }
    return baseConfig
}
const config = reactive(getInitialConfig())
watch(() => config, (newConfig) => {
    try { localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(newConfig)) } catch (e) { }
    // 去趋势/归一化窗口会传给 content 脚本的流式合成器
    syncStreamConfigToStorage()
}, { deep: true })

// 实时流式输出配置
const getInitialStreamConfig = () => {
    const baseConfig = { ...DEFAULT_STREAM_CONFIG, showAdvanced: false }
    try {
        const saved = localStorage.getItem(STREAM_CONFIG_STORAGE_KEY)
        if (saved) return Object.assign(baseConfig, JSON.parse(saved))
    } catch (e) { }
    return baseConfig
}
const streamConfig = reactive(getInitialStreamConfig())
watch(() => streamConfig, (newConfig) => {
    try { localStorage.setItem(STREAM_CONFIG_STORAGE_KEY, JSON.stringify(newConfig)) } catch (e) { }
    syncStreamConfigToStorage()
}, { deep: true })

// 辅助函数：从滑块定义中获取提示文案
function getSliderTip(key) {
    const slider = AUDIO_SYNC_SLIDERS.find((s) => s.key === key)
    return slider ? slider.tip : ''
}

// 流式参数模式
const getInitialStreamModes = () => {
    try {
        const saved = localStorage.getItem(STREAM_MODES_STORAGE_KEY)
        if (saved) return mergeStreamModes(JSON.parse(saved))
    } catch (e) { }
    return mergeStreamModes([])
}
const streamModes = ref(getInitialStreamModes())
const activeStreamModeId = ref(
    localStorage.getItem(STREAM_ACTIVE_MODE_STORAGE_KEY) || BUILTIN_STREAM_MODES[0].id
)
const isActiveModeBuiltin = computed(() => {
    const mode = streamModes.value.find((item) => item.id === activeStreamModeId.value)
    return !mode || !!mode.builtin
})

function snapshotStreamConfig() {
    const snapshot = {}
    for (const key of Object.keys(DEFAULT_STREAM_CONFIG)) snapshot[key] = streamConfig[key]
    return snapshot
}

function persistStreamModes() {
    const custom = streamModes.value
        .filter((mode) => !mode.builtin)
        .map((mode) => ({ id: mode.id, name: mode.name, config: { ...mode.config } }))
    try { localStorage.setItem(STREAM_MODES_STORAGE_KEY, JSON.stringify(custom)) } catch (e) { }
    sharedStorageSet({ [STREAM_MODES_STORAGE_KEY]: JSON.parse(JSON.stringify(custom)) })
}

function persistActiveStreamMode() {
    try { localStorage.setItem(STREAM_ACTIVE_MODE_STORAGE_KEY, activeStreamModeId.value) } catch (e) { }
    sharedStorageSet({ [STREAM_ACTIVE_MODE_STORAGE_KEY]: activeStreamModeId.value })
}

// 选择模式后把参数替换为模式中的值
function onStreamModeChange() {
    const mode = streamModes.value.find((item) => item.id === activeStreamModeId.value)
    if (!mode) return
    const startChanged = STREAM_START_KEYS.some((key) => streamConfig[key] !== mode.config[key])
    for (const key of Object.keys(DEFAULT_STREAM_CONFIG)) {
        if (mode.config[key] !== undefined) streamConfig[key] = mode.config[key]
    }
    if (startChanged && isStreaming.value) {
        addLog('模式中的脉冲速率/缓冲大小需要重启流式才能生效。', 'warn')
    }
    persistActiveStreamMode()
    addLog(`已切换到模式「${mode.name}」`, 'good')
}

function saveStreamMode() {
    const mode = streamModes.value.find((item) => item.id === activeStreamModeId.value)
    if (!mode) return
    if (mode.builtin) { addLog('内置模式不能覆盖保存。', 'warn'); return }
    mode.config = snapshotStreamConfig()
    persistStreamModes()
    addLog(`模式「${mode.name}」已保存。`, 'good')
}

function saveStreamModeAs() {
    const customCount = streamModes.value.filter((mode) => !mode.builtin).length
    const name = (window.prompt('请输入新模式名称', `模式 ${customCount + 1}`) || '').trim()
    if (!name) return
    const id = 'custom_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    streamModes.value.push({ id, name, builtin: false, config: snapshotStreamConfig() })
    activeStreamModeId.value = id
    persistStreamModes()
    persistActiveStreamMode()
    addLog(`已另存为新模式「${name}」`, 'good')
}

function deleteStreamMode() {
    const mode = streamModes.value.find((item) => item.id === activeStreamModeId.value)
    if (!mode) return
    if (mode.builtin) { addLog('内置模式不能删除。', 'warn'); return }
    if (!window.confirm(`确定删除模式「${mode.name}」？`)) return
    streamModes.value = streamModes.value.filter((item) => item.id !== mode.id)
    activeStreamModeId.value = BUILTIN_STREAM_MODES[0].id
    persistStreamModes()
    persistActiveStreamMode()
    addLog(`模式「${mode.name}」已删除。`, 'good')
}

function resetStreamConfig() {
    const mode = streamModes.value.find((item) => item.id === activeStreamModeId.value)
    const next = mode ? mode.config : DEFAULT_STREAM_CONFIG
    for (const key of Object.keys(DEFAULT_STREAM_CONFIG)) {
        if (next[key] !== undefined) streamConfig[key] = next[key]
    }
    addLog(`流式参数已重置为模式「${mode ? mode.name : '默认'}」的值。`, 'good')
}

function resetAnalysisConfig() {
    Object.assign(config, { ...DEFAULT_CONFIG, showAdvanced: true, balanceMode: 'mean', useRoi: false })
    clearRoi()
    addLog('分析参数已重置为默认值。', 'good')
}

const isStreaming = ref(false)
const isStartingStream = ref(false)
const streamingStatus = ref('')
let streamProcessor = null
let streamTimer = null
let streamBaseVideoTimeMs = null
let streamPulseIndex = 0
let streamLastErrorAt = 0
let streamStartedAt = 0
// 最近一次成功推送脉冲的墙钟时间，用于检测缓冲造成的长时间中断
let streamLastPulseAt = 0
let streamRestarting = false
let streamLastRestartAt = 0
const STREAM_IDLE_RESTART_MS = 4000

// 流式过程中实时应用高级参数（Processor 内部会做渐变平滑）
watch(
    () => [
        streamConfig.detrendWindow,
        streamConfig.normWindow,
        streamConfig.amplitudeWindow,
        streamConfig.volume,
        streamConfig.freqEnergyProportion,
        streamConfig.directionalFreqShift,
        streamConfig.flipDirectionalFreqShift,
        streamConfig.positionalEffectStrength,
    ],
    () => {
        if (!streamProcessor) return
        streamProcessor.setOptions({
            detrendWindow: streamConfig.detrendWindow,
            normWindow: streamConfig.normWindow,
            amplitudeWindow: streamConfig.amplitudeWindow,
            volume: streamConfig.volume,
            freqEnergyProportion: streamConfig.freqEnergyProportion,
            directionalFreqShift: streamConfig.directionalFreqShift,
            flipDirectionalFreqShift: streamConfig.flipDirectionalFreqShift,
            positionalEffectStrength: streamConfig.positionalEffectStrength,
        })
    }
)

// ================= 音频同步（实时流式） =================
const audioSyncStatus = ref('')
let audioAnalyzer = null
let audioPrevMuted = null
let audioPrevVolume = null
let audioStatusAt = 0
const audioPowerController = new AudioPowerController({
    callApi: callHowlApiFromPage,
    onLog: addLog,
})

function audioSyncActive() {
    return !!streamConfig.audioSyncEnabled && isStreaming.value
}

async function enableAudioSync() {
    if (!streamConfig.audioSyncEnabled) return
    const video = videoRef.value
    if (!video) return

    if (!audioAnalyzer) {
        try {
            const analyzer = new AudioReactiveAnalyzer()
            analyzer.attach(video, { connectSpeakers: true, canvas: spectrumCanvasRef.value }, { 'showScaleX': true })
            analyzer.setSmoothing(effectiveSmoothing(streamConfig))
            audioAnalyzer = analyzer
            addLog('音频同步已启用，开始分析视频音频。', 'good')
        } catch (error) {
            audioAnalyzer = null
            addLog(`音频同步启用失败：${error.message || error}`, 'warn')
            streamConfig.audioSyncEnabled = false
            return
        }
    } else {
        audioAnalyzer.start()
        audioAnalyzer.setSmoothing(effectiveSmoothing(streamConfig))
    }

    // 静音状态下 Web Audio 读不到数据；分析图不连扬声器，取消静音不会出声
    audioPrevMuted = video.muted
    audioPrevVolume = video.volume
    video.muted = false
    video.volume = 1

    if (streamConfig.audioPowerEnabled) {
        addLog('正在初始化音频电源调制...', 'info')
        const success = await audioPowerController.prepare(streamConfig.audioPowerFromZero)
        if (success) {
            addLog(`✅ 音频电源调制已就绪：上限 A=${audioPowerController.limits.a}/B=${audioPowerController.limits.b}, 基准 A=${audioPowerController.base.a}/B=${audioPowerController.base.b}`, 'good')
            addLog('🔊 开始监控音频能量并调制电源强度。', 'info')
        } else {
            addLog('⚠️ 无法读取设备电源状态，振幅→电源强度功能将不会生效。请确保 Howl 设备已连接并支持该功能。', 'warn')
            streamConfig.audioPowerEnabled = false
        }
    }
}

function disableAudioSync() {
    if (streamProcessor) streamProcessor.setModulation({ volume: null, freqBias: 0 })
    audioPowerController.restore()
    if (audioAnalyzer) audioAnalyzer.stop()
    const video = videoRef.value
    if (video && audioPrevMuted !== null) {
        try {
            video.muted = audioPrevMuted
            video.volume = audioPrevVolume
        } catch (_) { }
    }
    audioPrevMuted = null
    audioPrevVolume = null
    audioSyncStatus.value = ''
}

function applyAudioModulation() {
    if (!streamProcessor) return
    if (!audioSyncActive() || !audioAnalyzer) {
        streamProcessor.setModulation({ volume: null, freqBias: 0 })
        return
    }

    const data = audioAnalyzer.read()
    const targets = computeAudioTargets(data, streamConfig)

    streamProcessor.setModulation({
        volume: streamConfig.audioVolumeEnabled ? targets.volume : null,
        freqBias: targets.freqBias,
    })

    if (streamConfig.audioPowerEnabled) {
        // 使用用户在 UI 上设置的输入增益（如果没有开启增益，默认给 0.5）
        const powerGain = streamConfig.audioGainEnabled ? streamConfig.audioGain : 0.5;
        const safeTargets = {
            ...targets,
            low: Math.min(1, data.low * powerGain),
            high: Math.min(1, data.high * powerGain)
        };

        // 获取当前配置的平滑值（如果开启了平滑，否则用默认值 0.5）
        const smoothValue = streamConfig.audioSmoothingEnabled ? streamConfig.audioSmoothing : 0.5;

        // 依然使用你原版的 computePowerRatios 来计算比例，保留原有映射逻辑
        const ratios = computePowerRatios(safeTargets, streamConfig);

        // 打印新的比例，确认它在波动
        // addLog(`🔊 Power ratios: A=${ratios.a.toFixed(3)} B=${ratios.b.toFixed(3)}, depth=${streamConfig.audioPowerDepth.toFixed(2)} smoothValue=${smoothValue.toFixed(2)}`, 'info')

        audioPowerController.update(ratios, streamConfig.audioPowerDepth, smoothValue)
    }

    const now = performance.now()
    if (now - audioStatusAt < 300) return
    audioStatusAt = now
    audioSyncStatus.value =
        `振幅 ${targets.amplitude.toFixed(2)} · 低 ${targets.low.toFixed(2)} · 高 ${targets.high.toFixed(2)}`
}

// 流式过程中切换音频开关 / 参数
watch(() => streamConfig.audioSyncEnabled, (enabled) => {
    if (!isStreaming.value) return
    if (enabled) enableAudioSync()
    else disableAudioSync()
})

watch(() => streamConfig.audioPowerEnabled, (enabled) => {
    if (!streamConfig.audioSyncEnabled || !isStreaming.value) return
    if (enabled && audioPowerController.ready === false) {
        // 在流式启动后才勾选，且控制器未准备好，需要延迟初始化
        addLog('检测到电源强度开关已开启，等待设备响应...', 'info')
        const success = audioPowerController.prepare(streamConfig.audioPowerFromZero)
        if (success) {
            addLog('音频电源调制已就绪。', 'good')
        } else {
            addLog('⚠️ 无法读取设备电源状态，振幅→电源强度功能将不会生效。', 'warn')
            streamConfig.audioPowerEnabled = false
        }
    } else if (!enabled) {
        audioPowerController.restore()
    }
})

watch(() => streamConfig.audioPowerFromZero, (fromZero) => {
    if (!streamConfig.audioSyncEnabled || !streamConfig.audioPowerEnabled) return
    audioPowerController.setBase(fromZero)
})

watch(() => streamConfig.audioPowerLowToB, (enabled) => {
    if (!streamConfig.audioSyncEnabled || !streamConfig.audioPowerEnabled || !isStreaming.value) return
    // 切换映射模式时重新准备音频控制器
    audioPowerController.prepare(streamConfig.audioPowerFromZero)
})

watch(() => [streamConfig.audioSmoothing, streamConfig.audioSmoothingEnabled], () => {
    if (audioAnalyzer) audioAnalyzer.setSmoothing(effectiveSmoothing(streamConfig))
})

const listeners = ref([])
const isEditing = ref(false)
const editingListener = reactive({ id: '', url: '', videoSelector: 'video', titleSelector: 'title', streamWithSourcePage: false })
const matchedListenerIds = ref([])
const currentPageUrl = ref('')
const LISTENER_STORAGE_KEY = 'funscript_listeners_list'
let currentInjectPage = null;

function extractVideoInfoArray(payload) {
    if (Array.isArray(payload)) return payload
    if (payload && Array.isArray(payload.data)) return payload.data
    if (payload && payload.videoUrl) return [payload]
    return []
}

let lastProcessedInfoKey = ''
let lastProcessedInfoAt = 0

function handleRuntimeMessage(message, sender, sendResponse) {
    if (message.type !== 'video-info' && message.type !== 'get-xv-info') return
    const infoArray = extractVideoInfoArray(message.data)
    if (infoArray.length === 0) return
    processVideoInfo(infoArray, message.pageInfo)
}

// 打开扩展页面时，主动读取 background 缓存的最近一条视频信息
function requestCachedVideoInfo() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return
    chrome.runtime.sendMessage({ type: 'get-last-video-info' }, (response) => {
        if (chrome.runtime.lastError || !response || !response.success || !response.info) return
        const infoArray = extractVideoInfoArray(response.info.data)
        if (infoArray.length === 0) return
        addLog('已读取打开页面前的网页视频信息。', 'good')
        processVideoInfo(infoArray, response.info.pageInfo)
    })
}

function processVideoInfo(infoArray, pageInfo) {
    // 避免“实时消息”和“启动时读取缓存”同时触发两次确认框
    const infoKey = infoArray.map(info => info.videoUrl || '').join('|')
    const now = Date.now()
    if (infoKey === lastProcessedInfoKey && now - lastProcessedInfoAt < 3000) return
    lastProcessedInfoKey = infoKey
    lastProcessedInfoAt = now

    let targetInfo = infoArray[0]
    if (infoArray.length > 1) {
        let promptMsg = '检测到多个视频源，请输入要加载的序号：\n'
        infoArray.forEach((info, i) => {
            promptMsg += `${i + 1}. ${info.videoTitle || '视频'} (清晰度: ${info.quality || '未知'}, 格式: ${info.format || '未知'})\n`
        })
        const selection = prompt(promptMsg, '1')
        if (selection === null) return
        const index = parseInt(selection) - 1
        if (index >= 0 && index < infoArray.length) targetInfo = infoArray[index]
        else { alert('输入错误，已取消加载。'); return }
    } else {
        const userConfirm = confirm(`检测到网页视频：\n标题: ${targetInfo.videoTitle || '未命名'}\n清晰度: ${targetInfo.quality || '未知'}\n格式: ${targetInfo.format || '未知'}\n\n是否加载到分析器？`)
        if (!userConfirm) return
    }
    if (targetInfo && targetInfo.videoUrl) {
        const info = pageInfo;
        if (info) {
            chrome.runtime.sendMessage({
                action: 'set-hls-headers',
                info
            }, (response) => {
                if (response && response.success) {
                    addLog('防盗链请求头规则已更新', 'good')

                    applyNetworkVideo(targetInfo.videoUrl, targetInfo.videoTitle || '网页视频')
                    addLog(`接收到外部推送的视频: ${targetInfo.videoTitle}`, 'good')
                } else {
                    applyNetworkVideo(targetInfo.videoUrl, targetInfo.videoTitle || '网页视频')
                    addLog(`接收到外部推送的视频: ${targetInfo.videoTitle}`, 'good')
                }
            })
        } else {
            applyNetworkVideo(targetInfo.videoUrl, targetInfo.videoTitle || '网页视频')
            addLog(`接收到外部推送的视频: ${targetInfo.videoTitle}`, 'good')
        }
    }
}

function loadListenerConfig() {
    try {
        const saved = localStorage.getItem(LISTENER_STORAGE_KEY)
        if (saved) {
            listeners.value = JSON.parse(saved)
            if (!Array.isArray(listeners.value) && listeners.value.url) listeners.value = [listeners.value]
        } else {
            let defaultListeners = [
                {
                    "id": "1796622742407",
                    "streamWithSourcePage": true,
                    "titleSelector": ".title-container h1",
                    "url": "pornhub.com/view_video.php",
                    "videoSelector": "video.mgp_videoElement"
                },
                {
                    "id": "1796626177500",
                    "streamWithSourcePage": true,
                    "titleSelector": "[data-role=\"video-title\"] h1",
                    "url": "(xhamster.com|xhzone.life)/videos/\\w+",
                    "videoSelector": "video#xplayer__video"
                },
                {
                    "id": "1796627918957",
                    "streamWithSourcePage": true,
                    "titleSelector": ".page-title",
                    "url": "xvideos.com/video.\\w+/\\w+",
                    "videoSelector": "#html5video video"
                },
                {
                    "id": "1796628083080",
                    "streamWithSourcePage": false,
                    "titleSelector": ".title_video",
                    "url": "rule34video.com/video/\\d+/\\w+",
                    "videoSelector": ".fp-player video"
                },
                {
                    "id": "1796636098442",
                    "streamWithSourcePage": false,
                    "titleSelector": "h1",
                    "url": "spankbang.com/\\w+/video/\\w+",
                    "videoSelector": "video#main_video_player_html5_api"
                },
                {
                    "id": "1796780857118",
                    "streamWithSourcePage": true,
                    "titleSelector": ".shareBtn-title",
                    "url": "hanime1.me/watch\\?v=\\w+",
                    "videoSelector": "video"
                },
                {
                    "id": "1796786859319",
                    "streamWithSourcePage": false,
                    "titleSelector": "h1",
                    "url": "crazyshit.com/cnt/medias/\\w+",
                    "videoSelector": "video"
                }
            ];
            listeners.value = defaultListeners
            if (!Array.isArray(listeners.value) && listeners.value.url) listeners.value = [listeners.value]
        }
    } catch (e) { }
}

// 同步到共享存储，供各个网页的 content 脚本读取
function syncListenersToStorage() {
    // 必须转成纯数组：响应式数组直接写入会被序列化成 {0:..,1:..} 的普通对象
    const plainListeners = JSON.parse(JSON.stringify(listeners.value || []))
    sharedStorageSet({ [LISTENER_STORAGE_KEY]: plainListeners })
}

let streamConfigSyncTimer = null
// 防抖写入，避免拖动滑块时高频写存储
function syncStreamConfigToStorage() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return
    clearTimeout(streamConfigSyncTimer)
    streamConfigSyncTimer = setTimeout(() => {
        const snapshot = {}
        for (const key of Object.keys(DEFAULT_STREAM_CONFIG)) snapshot[key] = streamConfig[key]
        sharedStorageSet({ [STREAM_CONFIG_STORAGE_KEY]: snapshot })
    }, 600)
}

// 启动时从共享存储读取参数；共享存储为空时把本页已有的 localStorage 配置写回
async function initSharedStorage() {
    const store = await sharedStorageGet([
        STREAM_CONFIG_STORAGE_KEY,
        STREAM_MODES_STORAGE_KEY,
        STREAM_ACTIVE_MODE_STORAGE_KEY,
        LISTENER_STORAGE_KEY,
    ])

    const savedConfig = store[STREAM_CONFIG_STORAGE_KEY]
    if (savedConfig && typeof savedConfig === 'object') {
        for (const key of Object.keys(DEFAULT_STREAM_CONFIG)) {
            if (savedConfig[key] !== undefined) streamConfig[key] = savedConfig[key]
        }
        try { localStorage.setItem(STREAM_CONFIG_STORAGE_KEY, JSON.stringify(streamConfig)) } catch (e) { }
    } else {
        const snapshot = {}
        for (const key of Object.keys(DEFAULT_STREAM_CONFIG)) snapshot[key] = streamConfig[key]
        sharedStorageSet({ [STREAM_CONFIG_STORAGE_KEY]: snapshot })
    }

    const savedModes = store[STREAM_MODES_STORAGE_KEY]
    if (Array.isArray(savedModes)) {
        streamModes.value = mergeStreamModes(savedModes)
        try { localStorage.setItem(STREAM_MODES_STORAGE_KEY, JSON.stringify(savedModes)) } catch (e) { }
    } else {
        const custom = streamModes.value
            .filter((mode) => !mode.builtin)
            .map((mode) => ({ id: mode.id, name: mode.name, config: { ...mode.config } }))
        sharedStorageSet({ [STREAM_MODES_STORAGE_KEY]: JSON.parse(JSON.stringify(custom)) })
    }

    const savedActive = store[STREAM_ACTIVE_MODE_STORAGE_KEY]
    if (typeof savedActive === 'string' && savedActive) {
        activeStreamModeId.value = savedActive
        try { localStorage.setItem(STREAM_ACTIVE_MODE_STORAGE_KEY, savedActive) } catch (e) { }
    } else {
        sharedStorageSet({ [STREAM_ACTIVE_MODE_STORAGE_KEY]: activeStreamModeId.value })
    }

    const savedListeners = store[LISTENER_STORAGE_KEY]
    if (Array.isArray(savedListeners)) {
        listeners.value = savedListeners
        try { localStorage.setItem(LISTENER_STORAGE_KEY, JSON.stringify(savedListeners)) } catch (e) { }
    } else if (listeners.value && listeners.value.length) {
        syncListenersToStorage()
    }
}

function saveListenerConfig() { localStorage.setItem(LISTENER_STORAGE_KEY, JSON.stringify(listeners.value)); syncListenersToStorage() }
function startAddListener() { isEditing.value = true; editingListener.id = Date.now().toString(); editingListener.url = ''; editingListener.videoSelector = 'video'; editingListener.titleSelector = 'title'; editingListener.streamWithSourcePage = false }
function editListener(item) { isEditing.value = true; Object.assign(editingListener, item) }
function deleteListener(id) { if (confirm('确定删除该监听规则吗？')) { listeners.value = listeners.value.filter(l => l.id !== id); saveListenerConfig(); checkCurrentPage() } }

function saveListener() {
    if (!editingListener.url) { alert('URL 匹配规则不能为空'); return }
    const index = listeners.value.findIndex(l => l.id === editingListener.id)
    if (index !== -1) listeners.value[index] = { ...editingListener }
    else listeners.value.push({ ...editingListener })
    saveListenerConfig(); isEditing.value = false; checkCurrentPage(); addLog('监听规则已保存', 'good')
}

// 导出为 JSON 文件
function handleExport() {
    const data = JSON.stringify(listeners.value, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FunscriptFlow-listeners-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addLog(`已导出 ${listeners.value.length} 条监听规则`, 'good')
}

// 从 JSON 文件导入
function handleImport() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        addLog(`正在导入：${file.name}…`);
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const imported = JSON.parse(event.target.result);
                if (!Array.isArray(imported)) {
                    alert('无效的监听器配置：必须是数组格式');
                    return;
                }
                let addedCount = 0;
                let newItem = [];
                for (const item of imported) {
                    if (!item.url || !Object.keys(item).some(k => ['videoSelector', 'titleSelector'].includes(k))) continue;
                    const index = listeners.value.findIndex(l => l.id === item.id || l.url === item.url);
                    if (index !== -1) {
                        // 更新已有规则
                        listeners.value[index] = { ...item };
                    } else {
                        // 添加新规则
                        newItem = { ...item, id: Date.now().toString() + Math.random().toString(36).slice(2) };
                        listeners.value.push(newItem);
                        addedCount++;
                    }
                }
                saveListenerConfig(); checkCurrentPage();
                addLog(`导入成功：新增 ${addedCount} 条规则`, 'good');
            } catch (err) {
                alert('JSON 格式错误：' + err.message);
            }
        };
        reader.readAsText(file);
    };
    input.click();
}

async function checkCurrentPage() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;
    chrome.runtime.sendMessage({ type: 'get-inject-listener' }, (response) => {
        if (chrome.runtime.lastError || !response || !response.success || !response.info) return;
        const injectListener = response.info;
        const matchedItem = listeners.value.find(l => l.id === injectListener.listenerId)
        currentInjectPage = response;

        let matches = [];
        matches.push(matchedItem.id)
        matchedListenerIds.value = matches
        if (matchedItem) {
            if (injectListener.page) {
                chrome.runtime.sendMessage({
                    action: 'set-hls-headers',
                    info: injectListener.page
                }, (response) => {
                    if (response && response.success) {
                        addLog('防盗链请求头规则已更新', 'good')
                    }
                    addLog('检测到匹配的规则，正在自动尝试抓取视频…', 'good');
                    setTimeout(() => loadNetworkVideo(injectListener.tabId, matchedItem, false), 500)
                })
            } else {
                addLog('检测到匹配的规则，正在自动尝试抓取视频…', 'good');
                setTimeout(() => loadNetworkVideo(injectListener.tabId, matchedItem, false), 500)
            }
        }
    });
}

async function loadNetworkVideo(tabId, listenerItem, isManual = true) {
    if (!tabId) {
        if (currentInjectPage) {
            tabId = currentInjectPage.info.tabId;
        } else {
            // 使用纯 Promise 风格，去掉 callback
            const topDomain = listenerItem.url.split('/')[0];

            try {
                // 1. 直接 await 获取查询结果
                const tabs = await chrome.tabs.query({ url: `*://*.${topDomain}/*` });

                // 2. 在外部进行过滤
                const matchedTabs = tabs.filter((tab) => matchListenerUrl(listenerItem.url, tab.url));

                // 3. 判断并赋值
                if (matchedTabs.length > 0) {
                    tabId = matchedTabs[0].id;
                    let matches = [];
                    matches.push(listenerItem.id)
                    matchedListenerIds.value = matches
                } else {
                    console.warn(`未找到匹配的标签页，规则 "${listenerItem.url}" 不匹配任何页面。`);
                    tabId = null; // 或者你希望的默认值
                }
            } catch (error) {
                console.error("查询标签页失败:", error);
                tabId = null;
            }
        }

    }
    const isMatched = matchedListenerIds.value.includes(listenerItem.id)
    if (!isMatched && isManual) {
        if (!confirm(`当前网页URL未匹配规则 "${listenerItem.url}"\n\n是否仍要尝试强制抓取？`)) return;
    }
    addLog(`正在使用规则 "${listenerItem.url}" 抓取视频…`)

    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.scripting) {
        try {
            const tab = await chrome.tabs.get(tabId);
            if (!tab) throw new Error('未找到活动标签页')
            const results = await chrome.scripting.executeScript({
                target: { tabId },
                func: (videoSel, titleSel) => {
                    let videoSrc = ''; let titleText = document.title
                    const videoEl = document.querySelector(videoSel)
                    if (videoEl) {
                        videoSrc = videoEl.currentSrc || videoEl.src
                        if (!videoSrc) { const sourceEl = videoEl.querySelector('source'); if (sourceEl) videoSrc = sourceEl.src }
                    }
                    const titleEl = document.querySelector(titleSel)
                    if (titleEl) titleText = titleEl.textContent.trim()
                    return { videoSrc, titleText }
                },
                args: [listenerItem.videoSelector, listenerItem.titleSelector]
            })
            if (results && results[0] && results[0].result) {
                const { videoSrc, titleText } = results[0].result
                if (videoSrc) applyNetworkVideo(videoSrc, titleText)
                else addLog('当前页面未找到匹配的视频源，请检查选择器。', 'warn')
            }
        } catch (e) { addLog(`抓取失败: ${e.message}`, 'warn') }
    } else {
        const videoEl = document.querySelector(listenerItem.videoSelector)
        const titleEl = document.querySelector(listenerItem.titleSelector)
        const videoSrc = videoEl ? (videoEl.currentSrc || videoEl.src) : ''
        const titleText = titleEl ? titleEl.textContent.trim() : document.title
        if (videoSrc) applyNetworkVideo(videoSrc, titleText)
        else addLog('未找到视频元素', 'warn')
    }
}

function applyNetworkVideo(src, title) {
    resetAll()
    phase.value = 'loading'

    videoTitle = title.replace(/[\\/:*?"<>|]/g, '_') + '.funscript'
    currentUrl = src

    addLog(`成功获取视频源: ${src}`, 'good')
    addLog(`标题: ${title}`, 'good')

    const videoEl = videoRef.value

    // 判断是否为 HLS 流（通常以 .m3u8 结尾，或 URL 包含 m3u8）
    const isHls = src.includes('.m3u8') || src.includes('m3u8')

    if (isHls) {
        if (Hls.isSupported()) {
            addLog('检测到 HLS 流，正在使用 hls.js 加载...', 'good')

            // 如果之前有 hls 实例，先销毁，防止内存泄漏和冲突[reference:5]
            if (hls) {
                hls.destroy()
                hls = null
            }

            hls = new Hls({
                // 可以在这里配置 hls.js 参数，例如：
                enableWorker: true, // 在 Web Worker 中运行，提升性能
            })

            hls.loadSource(src)
            hls.attachMedia(videoEl)

            // 监听错误
            hls.on(Hls.Events.ERROR, function (event, data) {
                if (data.fatal) {
                    switch (data.type) {
                        case Hls.ErrorTypes.NETWORK_ERROR:
                            addLog('HLS 网络错误，尝试恢复...', 'warn')
                            hls.startLoad()
                            break
                        case Hls.ErrorTypes.MEDIA_ERROR:
                            addLog('HLS 媒体错误，尝试恢复...', 'warn')
                            hls.recoverMediaError()
                            break
                        default:
                            addLog(`HLS 无法恢复的错误: ${data.type}`, 'warn')
                            hls.destroy()
                            break
                    }
                }
            })
        } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
            // 原生支持 HLS 的浏览器（如 Safari）[reference:6]
            addLog('浏览器原生支持 HLS 播放', 'good')
            videoEl.src = src + (src.includes('?') ? '&' : '?') + '_t=' + Date.now()
        } else {
            addLog('当前浏览器不支持 HLS 播放', 'warn')
            phase.value = 'error'
        }
    } else {
        // 普通视频文件 (mp4, webm 等)
        addLog('正在加载普通视频文件...', 'good')
        videoEl.src = src
        videoEl.load()
    }
}

const videoRef = ref(null)
const videoWrapperRef = ref(null)
const spectrumCanvasRef = ref(null)
const canvasRef = ref(null)
const logContainer = ref(null)
const status = ref('')
const logs = ref([])
const videoLoaded = ref(false)

let flow = null
let hls = null
let motionSamples = []
let currentUrl = ''
let isCapturing = false
let videoTitle = ''

const roi = reactive({ x: 0, y: 0, w: 0, h: 0 })
let isDrawing = false; let startX = 0; let startY = 0;

const phase = ref('idle')
const progress = ref(0)
const sampleCount = ref(0)
const currentTimeText = ref('0:00')
const durationText = ref('0:00')

const scriptLibrary = ref([])
const currentPage = ref(1)
const pageSize = 10

const totalPages = computed(() => Math.ceil(scriptLibrary.value.length / pageSize) || 1)
const paginatedScripts = computed(() => {
    const start = (currentPage.value - 1) * pageSize
    return scriptLibrary.value.slice(start, start + pageSize)
})

const balanceTip = computed(() => {
    const tips = {
        none: '固定机位首选：镜头完全静止时，原汁原味保留所有运动。',
        mean: '常规平移首选：适合缓慢摇镜头，但画面有巨大物体移动时，背景容易被错误地反向抵消。',
        median: '特写镜头首选：不受画面中大面积剧烈运动物体的影响，精准提取“大多数网格（通常为背景）”的运动方向。'
    }
    return tips[config.balanceMode] || ''
})

const phaseLabel = computed(() => {
    switch (phase.value) {
        case 'loading': return '加载视频…'
        case 'ready': return '请点击“开始分析”'
        case 'capturing': return status.value || '光流采集中'
        case 'processing': return '信号处理中…'
        case 'done': return '已完成并保存'
        case 'error': return '出错了'
        default: return '等待选择视频'
    }
})

function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00'
    const m = Math.floor(sec / 60); const s = Math.floor(sec % 60)
    return `${m}:${String(s).padStart(2, '0')}`
}

function formatDate(timestamp) {
    if (!timestamp) return ''
    const d = new Date(timestamp)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function addLog(msg, cls = '') {
    logs.value.push({ msg, cls })
    if (logs.value.length > 500) logs.value.shift()
    nextTick(() => { if (logContainer.value) logContainer.value.scrollTop = logContainer.value.scrollHeight })
}

// ================= 辅助函数 =================
function formatPower(value) {
    if (value === undefined || value === null) return '0';
    return Math.round(value * 100) / 100;
}

function formatDuration(seconds) {
    if (seconds === undefined || seconds === null || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function cleanupFlow() {
    if (flow) { try { flow.stopCapture() } catch (_) { } flow = null }
    isCapturing = false
}

function resetAll() {
    howlSyncStop()
    videoHeatmapVisible.value = false
    cleanupFlow()

    // 销毁 hls 实例
    if (hls) {
        hls.destroy()
        hls = null
    }

    if (currentUrl && currentUrl.startsWith('blob:')) URL.revokeObjectURL(currentUrl)
    currentUrl = ''; videoLoaded.value = false; motionSamples = []; status.value = ''; logs.value = []; progress.value = 0
    sampleCount.value = 0; currentTimeText.value = '0:00'; durationText.value = '0:00'; videoTitle = ''
    roi.x = 0; roi.y = 0; roi.w = 0; roi.h = 0
    if (canvasRef.value) {
        const ctx = canvasRef.value.getContext('2d')
        ctx.clearRect(0, 0, canvasRef.value.width, canvasRef.value.height)
    }
}

function loadLibrary() {
    try {
        const raw = localStorage.getItem('funscript_library')
        if (raw) { scriptLibrary.value = JSON.parse(raw); scriptLibrary.value.sort((a, b) => b.createdAt - a.createdAt) }
    } catch (e) { }
}

function saveLibrary() {
    localStorage.setItem('funscript_library', JSON.stringify(scriptLibrary.value))
    if (currentPage.value > totalPages.value) currentPage.value = totalPages.value
}

function deleteScript(id) {
    if (confirm('确定要删除该脚本吗？此操作不可恢复。')) {
        scriptLibrary.value = scriptLibrary.value.filter(s => s.id !== id)
        saveLibrary(); addLog('已从本地脚本库删除。')
    }
}

function downloadScript(script) {
    const blob = new Blob([script.content], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = script.title; a.click(); URL.revokeObjectURL(url)
}

// 导入本地 Funscript 文件
const importScriptsInput = ref(null)

function triggerImportScripts() {
    importScriptsInput.value?.click()
}

async function onImportScripts(event) {
    const input = event.target
    const files = Array.from(input.files || [])
    input.value = '' // 允许再次选择同一个文件
    if (files.length === 0) return

    let imported = 0
    const failed = []

    for (const file of files) {
        try {
            const text = (await file.text()).replace(/^\uFEFF/, '')
            const raw = JSON.parse(text)
            if (!raw || !Array.isArray(raw.actions) || raw.actions.length < 2) {
                throw new Error('缺少有效的 actions')
            }

            const validActions = raw.actions.filter(action =>
                action && Number.isFinite(Number(action.at)) && Number.isFinite(Number(action.pos))
            )
            if (validActions.length < 2) throw new Error('有效动作点不足')

            const baseName = file.name.replace(/\.[^/.]+$/, '') || 'imported'
            const title = `${baseName}.funscript`
            const existingIndex = scriptLibrary.value.findIndex(s => s.title === title)
            if (existingIndex !== -1 && !confirm(`已存在同名脚本 "${title}"，是否覆盖？`)) continue

            if (existingIndex !== -1) {
                scriptLibrary.value[existingIndex].content = text
                scriptLibrary.value[existingIndex].createdAt = Date.now()
                const item = scriptLibrary.value.splice(existingIndex, 1)[0]
                scriptLibrary.value.unshift(item)
            } else {
                scriptLibrary.value.unshift({
                    id: Date.now().toString() + Math.random().toString(36).substring(2),
                    title,
                    content: text,
                    createdAt: Date.now(),
                })
            }
            imported++
        } catch (e) {
            failed.push(`${file.name}: ${e.message}`)
        }
    }

    if (imported > 0) {
        saveLibrary()
        currentPage.value = 1
        addLog(`已导入 ${imported} 个脚本。`, 'good')
    }
    if (failed.length > 0) {
        alert(`以下文件导入失败：\n${failed.join('\n')}`)
        addLog(`导入失败 ${failed.length} 个文件。`, 'warn')
    }
}

// 脚本热力图
const heatmapVisible = ref(false)
const heatmapCanvas = ref(null)
const heatmapTitle = ref('')
const heatmapInfo = reactive({ durationText: '0:00', actions: 0, averageSpeed: '0.0' })

function parseFunscriptForHeatmap(content) {
    const raw = JSON.parse(content)
    if (!raw || !Array.isArray(raw.actions) || raw.actions.length < 2) {
        throw new Error('动作点少于 2 个')
    }
    const lastAt = raw.actions.reduce((max, action) => Math.max(max, Number(action.at) || 0), 0)
    if (lastAt <= 0) throw new Error('动作时间均为 0')
    return FunConverter.getFunscriptFromString(content)
}

function drawHeatmap(canvas, funscript, height) {
    if (!canvas) return

    const displayWidth = canvas.clientWidth || 1000
    canvas.width = Math.max(320, Math.round(displayWidth))
    canvas.height = height
    FunMapper.renderHeatmap(canvas, funscript, {
        showStrokeLength: true,
        background: '#111',
        gapThreshold: 5000,
    })
}

function openHeatmap(script) {
    let funscript
    try {
        funscript = parseFunscriptForHeatmap(script.content)
    } catch (e) {
        alert(`无法生成热力图：${e.message}`)
        return
    }

    heatmapTitle.value = script.title
    heatmapInfo.actions = funscript.actions.length
    heatmapInfo.durationText = fmtTime((funscript.metadata?.duration || 0) / 1000)
    heatmapInfo.averageSpeed = (funscript.metadata?.average_speed || 0).toFixed(1)
    heatmapVisible.value = true

    nextTick(() => drawHeatmap(heatmapCanvas.value, funscript, 220))
}

// 推送到设备后，在视频下方显示热力图
const videoHeatmapVisible = ref(false)
const videoHeatmapCanvas = ref(null)
const videoHeatmapTitle = ref('')

function showVideoHeatmap(script) {
    let funscript
    try {
        funscript = parseFunscriptForHeatmap(script.content)
    } catch (e) {
        addLog(`脚本热力图生成失败: ${e.message}`, 'warn')
        return
    }

    videoHeatmapTitle.value = script.title
    videoHeatmapVisible.value = true
    nextTick(() => drawHeatmap(videoHeatmapCanvas.value, funscript, 90))
}

function closeHeatmap() {
    heatmapVisible.value = false
}

// 脚本编辑
const isEditingScript = ref(false)
const editingScript = reactive({ id: '', title: '', content: '' })

function startEditScript(script) {
    isEditingScript.value = true
    editingScript.id = script.id
    editingScript.title = script.title
    editingScript.content = script.content
}

function cancelScriptEdit() {
    isEditingScript.value = false
    editingScript.id = ''; editingScript.title = ''; editingScript.content = ''
}

function saveScriptEdit() {
    const title = editingScript.title.trim()
    if (!title) { alert('脚本名称不能为空'); return }
    if (!editingScript.content.trim()) { alert('脚本内容不能为空'); return }

    try {
        JSON.parse(editingScript.content)
    } catch (e) {
        alert(`脚本内容不是合法的 JSON：${e.message}`)
        return
    }

    const target = scriptLibrary.value.find(s => s.id === editingScript.id)
    if (!target) { alert('脚本不存在，可能已被删除'); cancelScriptEdit(); return }

    const duplicated = scriptLibrary.value.some(s => s.id !== editingScript.id && s.title === title)
    if (duplicated && !confirm(`已存在同名脚本 "${title}"，是否继续保存？`)) return

    target.title = title
    target.content = editingScript.content
    saveLibrary()
    addLog(`已更新脚本 "${title}"。`, 'good')
    cancelScriptEdit()
}

function toggleRoiMode() {
    if (config.useRoi) { if (videoRef.value && !videoRef.value.paused) videoRef.value.pause(); nextTick(initCanvas) }
    else clearRoi()
}

function initCanvas() {
    const canvas = canvasRef.value; const video = videoRef.value
    if (!canvas || !video) return
    const rect = video.getBoundingClientRect()
    canvas.width = rect.width; canvas.height = rect.height
    canvas.style.width = `${rect.width}px`; canvas.style.height = `${rect.height}px`
    drawRect()
}

function getMousePos(evt) {
    const rect = canvasRef.value.getBoundingClientRect()
    return { x: evt.clientX - rect.left, y: evt.clientY - rect.top }
}

function startDraw(e) {
    if (phase.value !== 'ready') return
    isDrawing = true
    const pos = getMousePos(e); startX = pos.x; startY = pos.y
}

function drawing(e) {
    if (!isDrawing) return
    const pos = getMousePos(e); const currentX = pos.x; const currentY = pos.y
    const canvas = canvasRef.value; const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(79, 195, 247, 0.3)'; ctx.strokeStyle = '#4fc3f7'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.rect(Math.min(startX, currentX), Math.min(startY, currentY), Math.abs(currentX - startX), Math.abs(currentY - startY))
    ctx.fill(); ctx.stroke()
}

function endDraw(e) {
    if (!isDrawing) return
    isDrawing = false
    const pos = getMousePos(e); const endX = pos.x; const endY = pos.y
    const domW = Math.abs(endX - startX); const domH = Math.abs(endY - startY)
    if (domW < 10 || domH < 10) { clearRoi(); return }
    const video = videoRef.value
    const scaleX = video.videoWidth / video.getBoundingClientRect().width
    const scaleY = video.videoHeight / video.getBoundingClientRect().height
    roi.x = Math.min(startX, endX) * scaleX; roi.y = Math.min(startY, endY) * scaleY
    roi.w = domW * scaleX; roi.h = domH * scaleY
    addLog(`已框选区域: 宽高 ${Math.round(roi.w)}x${Math.round(roi.h)}，可以点击“开始分析”`, 'good')
}

function drawRect() {
    const canvas = canvasRef.value; const video = videoRef.value
    if (!canvas || !video || roi.w <= 0 || roi.h <= 0) return
    const domRect = video.getBoundingClientRect()
    const scaleX = domRect.width / video.videoWidth; const scaleY = domRect.height / video.videoHeight
    const domX = roi.x * scaleX; const domY = roi.y * scaleY
    const domW = roi.w * scaleX; const domH = roi.h * scaleY
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'rgba(79, 195, 247, 0.3)'; ctx.strokeStyle = '#4fc3f7'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.rect(domX, domY, domW, domH); ctx.fill(); ctx.stroke()
}

function clearRoi() {
    roi.x = 0; roi.y = 0; roi.w = 0; roi.h = 0
    if (canvasRef.value) {
        const ctx = canvasRef.value.getContext('2d')
        ctx.clearRect(0, 0, canvasRef.value.width, canvasRef.value.height)
    }
}

function onFileChange(e) {
    const file = e.target.files && e.target.files[0]
    if (!file) return

    resetAll(); phase.value = 'loading'
    videoTitle = file.name.replace(/\.[^/.]+$/, "") + '.funscript'

    // 支持 .ts 文件使用 HLS.js 加载
    const isTsFile = file.name.toLowerCase().endsWith('.ts') || file.type === 'video/mp2t'
    if (isTsFile) {
        addLog(`检测到 TS 文件，正在使用 HLS.js 加载...`)
        // 1. 为 TS 文件生成本地 Blob URL
        const videoUrl = URL.createObjectURL(file)
        // 2. 动态构造一个极简的 m3u8 文本
        const m3u8Content = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:10
#EXTINF:10.0,
${videoUrl}
#EXT-X-ENDLIST`;

        // 3. 为 m3u8 文本创建 Blob URL
        const m3u8Blob = new Blob([m3u8Content], { type: 'application/vnd.apple.mpegurl' });
        const m3u8BlobUrl = URL.createObjectURL(m3u8Blob);

        // HLS.js 初始化
        if (Hls.isSupported()) {
            // 如果之前有 hls 实例，先销毁，防止内存泄漏和冲突[reference:5]
            if (hls) {
                hls.destroy()
                hls = null
            }

            hls = new Hls({
                // 可以在这里配置 hls.js 参数，例如：
                enableWorker: true, // 在 Web Worker 中运行，提升性能
            })

            hls.loadSource(m3u8BlobUrl)
            hls.attachMedia(videoRef.value)

            // 监听错误
            hls.on(Hls.Events.ERROR, function (event, data) {
                if (data.fatal) {
                    switch (data.type) {
                        case Hls.ErrorTypes.NETWORK_ERROR:
                            addLog('HLS 网络错误，尝试恢复...', 'warn')
                            hls.startLoad()
                            break
                        case Hls.ErrorTypes.MEDIA_ERROR:
                            addLog('HLS 媒体错误，尝试恢复...', 'warn')
                            hls.recoverMediaError()
                            break
                        default:
                            addLog(`HLS 无法恢复的错误: ${data.type}`, 'warn')
                            hls.destroy()
                            break
                    }
                }
            })
            return
        } else {
            addLog('浏览器不支持 HLS.js，回退到原生加载')
        }
    }

    // 普通视频文件
    currentUrl = URL.createObjectURL(file)
    currentUrl = URL.createObjectURL(file)
    videoRef.value.src = currentUrl;
    videoRef.value.load()
}

function onLoadedMetadata() {
    const v = videoRef.value
    videoLoaded.value = true; durationText.value = fmtTime(v.duration)
    addLog(`视频加载完成，时长 ${v.duration.toFixed(2)}s，分辨率 ${v.videoWidth}×${v.videoHeight}`)
    phase.value = 'ready'
    if (config.useRoi) nextTick(initCanvas)
}

function handleStartClick() {
    if (!videoLoaded.value) return
    if (config.useRoi && roi.w === 0) { addLog('请先在视频上框选要检测的区域。', 'warn'); return }
    startFlow()
}

function startFlow() {
    if (!VideoFlow) { addLog('oflow 模块加载失败', 'warn'); phase.value = 'error'; return }
    phase.value = 'capturing'; isCapturing = true; progress.value = 0; status.value = ''
    addLog('开始分析光流…')
    if (config.useRoi) addLog(`仅检测 ROI 区域: X:${Math.round(roi.x)} Y:${Math.round(roi.y)} W:${Math.round(roi.w)} H:${Math.round(roi.h)}`, 'good')
    addLog(`全局运动平衡模式: ${config.balanceMode}`, 'good')

    flow = new VideoFlow(videoRef.value)
    flow.onCalculated(handleCalculated)
    flow.startCapture()
    videoRef.value.play().catch(() => { status.value = '请手动点击播放'; addLog('自动播放被浏览器阻止，请手动点击视频播放。', 'warn') })
}

function handleEnded() {
    howlSyncStop()
    if (isStreaming.value) { stopStreaming('视频播放结束'); return }
    if (!isCapturing) return
    addLog('视频正常播放结束', 'good'); finishAndSave()
}
function handlePause() {
    howlSyncStop()
    if (isStreaming.value) { stopStreaming('视频已暂停'); return }
    if (!isCapturing) return
    status.value = '视频已暂停'; addLog('视频已暂停，等待恢复…', 'warn')
}
function handleWaiting() {
    howlSyncStop()
    if (isStreaming.value) {
        streamingStatus.value = '视频缓冲中，流式输出暂停…'
        addLog('视频缓冲中，流式输出暂时暂停…', 'warn')
        return
    }
    if (!isCapturing) return
    status.value = '视频缓冲中…'
}
function handlePlaying() {
    if (isStreaming.value) {
        streamingStatus.value = '流式输出中'
        return
    }
    if (!isCapturing) return
    status.value = ''; addLog('视频恢复播放，继续采集…', 'good')
}
function stopAndProcess() {
    if (!isCapturing) return
    addLog('已手动停止采集，将使用已采集的数据生成脚本。')
    if (videoRef.value) { try { videoRef.value.pause() } catch (_) { } }
    finishAndSave()
    videoRef.value.stop()
}

function handleCalculated(direction) {
    const v = videoRef.value
    if (!v || v.paused || v.ended || v.readyState < 3) return
    const tMs = v.currentTime * 1000
    let velocity = 0

    if (direction.zones && direction.zones.length > 0) {
        let maxAbsSpeed = 0; let validZonesCount = 0
        let bgU = 0; let bgV = 0
        if (config.balanceMode === 'mean') { bgU = direction.u; bgV = direction.v }
        else if (config.balanceMode === 'median') {
            const uArr = direction.zones.map(z => z.u).sort((a, b) => a - b)
            const vArr = direction.zones.map(z => z.v).sort((a, b) => a - b)
            bgU = uArr[Math.floor(uArr.length / 2)]; bgV = vArr[Math.floor(vArr.length / 2)]
        }

        for (const z of direction.zones) {
            if (config.useRoi && roi.w > 0 && roi.h > 0) {
                if (z.x < roi.x || z.x > roi.x + roi.w || z.y < roi.y || z.y > roi.y + roi.h) continue
            }
            validZonesCount++
            const du = z.u - bgU; const dv = z.v - bgV
            const absU = Math.abs(du); const absV = Math.abs(dv)
            const speed = absV > absU ? dv : du; const absSpeed = Math.max(absU, absV)
            if (absSpeed > maxAbsSpeed) { maxAbsSpeed = absSpeed; velocity = speed }
        }
        if (config.useRoi && validZonesCount === 0) velocity = 0
    } else {
        velocity = Math.abs(direction.v) > Math.abs(direction.u) ? direction.v : direction.u
    }

    if (isStreaming.value) {
        if (streamProcessor) {
            streamProcessor.addSample(tMs, velocity)
            if (streamBaseVideoTimeMs === null) {
                streamBaseVideoTimeMs = tMs
                streamPulseIndex = 0
                streamingStatus.value = '流式输出中'
                addLog('已捕获首帧，流式时间轴从 0 开始。', 'good')
            }
        }
    } else {
        const last = motionSamples[motionSamples.length - 1]
        if (!last || tMs > last.t + 1) motionSamples.push({ t: tMs, magnitude: velocity })
    }

    const dur = v.duration
    if (isFinite(dur) && dur > 0) progress.value = Math.min(99.9, (v.currentTime / dur) * 100)
    currentTimeText.value = fmtTime(v.currentTime)
    sampleCount.value = motionSamples.length
}

function finishAndSave() {
    if (!isCapturing) return
    cleanupFlow()
    phase.value = 'processing'; progress.value = 100; status.value = ''
    addLog(`采集完成，采样帧数 ${motionSamples.length}`)
    if (motionSamples.length < 3) { addLog('采样帧数不足，无法生成脚本。', 'warn'); phase.value = 'error'; return }

    motionSamples.sort((a, b) => a.t - b.t)
    const integral = trapezoidalIntegrate(motionSamples)
    const normalized = detrendAndNormalizeWindow(integral, config.detrendWindow, config.normWindow)

    let keyframes = []
    if (config.enableKeyframeReduction) keyframes = extractLocalExtrema(normalized, config.peakThreshold, config.minKeyframeIntervalMs)
    else keyframes = normalized

    addLog(`提取到 ${keyframes.length} 个关键帧`, keyframes.length > 0 ? 'good' : 'warn')
    if (keyframes.length === 0) { phase.value = 'error'; return }

    const funscript = buildFunscript(keyframes, videoRef.value.duration, config.posMin, config.posMax, videoTitle)
    const jsonStr = JSON.stringify(funscript, null, 2)

    const existingIndex = scriptLibrary.value.findIndex(s => s.title === videoTitle)
    if (existingIndex !== -1) {
        if (confirm(`已存在同名脚本 "${videoTitle}"，是否覆盖？\n点击“确定”覆盖旧文件，点击“取消”放弃保存本次结果。`)) {
            scriptLibrary.value[existingIndex].content = jsonStr
            scriptLibrary.value[existingIndex].createdAt = Date.now()
            const item = scriptLibrary.value.splice(existingIndex, 1)[0]
            scriptLibrary.value.unshift(item)
            addLog(`已覆盖同名脚本 "${videoTitle}"。`, 'good')
        } else {
            addLog('已取消保存。', 'warn'); phase.value = 'done'; return
        }
    } else {
        scriptLibrary.value.unshift({ id: Date.now().toString() + Math.random().toString(36).substring(2), title: videoTitle, content: jsonStr, createdAt: Date.now() })
        addLog(`已成功存入本地库 "${videoTitle}"。`, 'good')
    }

    saveLibrary(); currentPage.value = 1; phase.value = 'done'
}

onMounted(() => {
    loadLibrary(); loadListenerConfig(); fetchHowlConfig();
    // 启动时读取共享存储（不做实时监听同步，刷新后与源网页读到同一份参数）
    initSharedStorage().then(() => checkCurrentPage());
    if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.onMessage.addListener(handleRuntimeMessage)
        // 先注册监听，再读取缓存，处理“页面已打开但插件后打开”的场景
        requestCachedVideoInfo()
    }
})

onBeforeUnmount(() => {
    howlSyncStop()
    stopStreaming('页面关闭')
    cleanupFlow()
    if (currentUrl && currentUrl.startsWith('blob:')) URL.revokeObjectURL(currentUrl)
    if (typeof chrome !== 'undefined' && chrome.runtime) chrome.runtime.onMessage.removeListener(handleRuntimeMessage)
})

// Howl 连接配置
const howlConfig = reactive({
    serverAddress: 'http://127.0.0.1',
    port: 4695,
    howlKey: '',
    howlEnabled: true,
    syncWithVideo: false
});

// 获取配置 (在 onMounted 中调用)
function fetchHowlConfig() {
    if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.sendMessage({ action: 'get_config' }, (response) => {
            if (response && response.success && response.data) {
                Object.assign(howlConfig, response.data);
                if (howlConfig.howlEnabled === true && howlConfig.serverAddress && howlConfig.howlKey) {
                    refreshHowlStatus();
                }
            }
        });
    }
}

// 保存配置
function saveHowlConfig() {
    if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.sendMessage({ action: 'update_config', ...howlConfig }, (response) => {
            if (response && response.success) {
                addLog('Howl 配置已保存', 'good');
            } else {
                addLog('Howl 配置保存失败', 'warn');
            }
        });
    } else {
        addLog('请在扩展环境中使用', 'warn');
    }
}

// ================= Howl 状态监控函数 =================
function refreshHowlStatus() {
    if (typeof chrome === 'undefined' || !chrome.runtime) {
        addLog('请在扩展环境中刷新 Howl 状态', 'warn');
        return;
    }

    callHowlApiFromPage('/status', {}).then(status => {
        if (status) {
            // 更新状态
            howlStatus.connected = true;
            Object.assign(howlStatus, status);
        } else {
            howlStatus.connected = false;
            addLog('刷新 Howl 状态失败：' + (response?.error || '未知错误'), 'warn');
        }
    }).catch(error => {
        howlStatus.connected = false;
        addLog('刷新 Howl 状态失败：' + error.message, 'warn');
    });
}

function toggleHowlPlayer() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    let api = '/start_player';
    if (howlStatus.player.playing) {
        api = '/stop_player';
    }
    callHowlApiFromPage(api, {}).then(status => {
        if (status) {
            Object.assign(howlStatus, status);
            addLog(howlStatus.player.playing ? 'Howl 已暂停' : 'Howl 已播放');
        }
    }).catch(error => {
        addLog('设置Howl 播放状态失败：' + error.message, 'warn');
    });
}

function updateChannelPower(channel, value) {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    const payload = {};
    if (channel === 0) payload.power_a = value;
    else payload.power_b = value;

    callHowlApiFromPage('/set_power', payload).then(status => {
        if (status) {
            Object.assign(howlStatus, status);
            // addLog(`已设置 ${channel === 0 ? 'A' : 'B'} 通道强度：${value}`);
        }
    }).catch(error => {
        addLog('设置通道强度失败：' + error.message, 'warn');
    });
}

function toggleMute() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    callHowlApiFromPage('/set_mute', { value: howlStatus.options.mute }).then(status => {
        if (status) {
            Object.assign(howlStatus, status);
            addLog(howlStatus.options.mute ? '已静音设备' : '已取消静音');
        }
    }).catch(error => {
        addLog('设置静音失败：' + error.message, 'warn');
    });
}

function toggleAutoIncrease() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    callHowlApiFromPage('/set_auto_increase', { value: howlStatus.options.auto_increase_power }).then(status => {
        if (status) {
            Object.assign(howlStatus, status);
            addLog(howlStatus.options.auto_increase_power ? '已启用自动增加功率' : '已禁用自动增加功率');
        }
    }).catch(error => {
        addLog('设置自动增加功率失败：' + error.message, 'warn');
    });
}

function toggleSwapChannels() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    callHowlApiFromPage('/set_swap_channels', { value: howlStatus.options.swap_channels }).then(status => {
        if (status) {
            Object.assign(howlStatus, status);
            addLog(howlStatus.options.swap_channels ? '已交换通道' : '已取消交换通道');
        }
    }).catch(error => {
        addLog('设置交换通道失败：' + error.message, 'warn');
    });
}

// ================= 视频事件 → Howl 同步 =================
const howlScriptPushed = ref(false)
let howlSyncStarted = false
let howlSyncErrorAt = 0

// Howl 状态监控相关响应式数据
const howlStatus = reactive({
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
})

function howlSyncReady() {
    return !!(
        !isStreaming.value &&
        howlConfig.howlEnabled &&
        howlConfig.syncWithVideo &&
        howlScriptPushed.value &&
        typeof chrome !== 'undefined' && chrome.runtime
    )
}

function sendHowlEventAction(action, payload = {}) {
    if (typeof chrome === 'undefined' || !chrome.runtime) return
    chrome.runtime.sendMessage({ action, ...payload }, (response) => {
        if (!chrome.runtime.lastError && response && response.success) return

        const now = Date.now()
        if (now - howlSyncErrorAt < 2000) return
        howlSyncErrorAt = now
        const reason = (chrome.runtime.lastError && chrome.runtime.lastError.message) ||
            (response && response.error) || '未知错误'
        addLog(`Howl 同步失败 (${action}): ${reason}`, 'warn')
    })
}

function howlSyncStart(force = false) {
    if (!howlSyncReady()) return
    const video = videoRef.value
    if (!video) return
    if (howlSyncStarted && !force) return

    howlSyncStarted = true
    sendHowlEventAction('start_player', { fromTime: video.currentTime })
}

function howlSyncStop() {
    if (!howlSyncStarted) return
    howlSyncStarted = false
    sendHowlEventAction('stop_player')
}

function onSyncWithVideoChange() {
    saveHowlConfig()
    if (howlConfig.syncWithVideo) {
        if (videoRef.value && !videoRef.value.paused) howlSyncStart(true)
    } else {
        howlSyncStop()
    }
}

function handlePlay() {
    howlSyncStart()
}

function handleCanPlay() {
    const video = videoRef.value
    // 缓冲结束恢复可播放时，如果视频仍处于播放状态，从当前位置恢复 Howl
    if (video && !video.paused) howlSyncStart()
}

function handleSeeked() {
    if (!howlSyncReady()) return
    const video = videoRef.value
    if (!video) return

    if (video.paused) {
        sendHowlEventAction('seek', { position: video.currentTime })
    } else {
        howlSyncStart(true)
    }
}

// 推送脚本到设备
function pushToHowl(script) {
    if (typeof chrome !== 'undefined' && chrome.runtime) {
        addLog(`正在推送脚本 "${script.title}" 到设备...`);
        chrome.runtime.sendMessage({
            action: 'load_funscript',
            title: script.title,
            funscriptContent: script.content
        }, (response) => {
            if (chrome.runtime.lastError) {
                addLog(`推送失败: 无法连接到后台服务 (${chrome.runtime.lastError.message})`, 'warn');
                return;
            }
            if (response && response.success) {
                howlScriptPushed.value = true;
                addLog(`✅ 成功推送 "${script.title}" 到设备`, 'good');
                showVideoHeatmap(script);
                if (howlSyncReady() && videoRef.value && !videoRef.value.paused) howlSyncStart(true);
            } else {
                addLog(`❌ 推送失败: ${response?.error || '未知错误'}`, 'warn');
            }
        });
    } else {
        addLog('请将页面作为 Chrome 扩展运行以推送脚本', 'warn');
    }
}

// ================= 实时流式输出 =================

function callHowlApiFromPage(endpoint, data = {}) {
    return new Promise((resolve, reject) => {
        if (typeof chrome === 'undefined' || !chrome.runtime) {
            reject(new Error('请在扩展环境中使用'))
            return
        }
        chrome.runtime.sendMessage({ action: 'howl_api', endpoint, data }, (response) => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message))
                return
            }
            if (!response || !response.success) {
                reject(new Error((response && response.error) || '请求失败'))
                return
            }
            // 如果是设置状态接口或者状态接口 都要刷新状态
            if (endpoint === '/set_power' || endpoint === '/status') {
                Object.assign(howlStatus, response.data)
            }
            resolve(response.data)
        })
    })
}

async function startStreaming() {
    if (isStreaming.value || isStartingStream.value) return
    if (!videoLoaded.value || !videoRef.value) { addLog('请先加载视频。', 'warn'); return }
    if (!VideoFlow) { addLog('oflow 模块加载失败', 'warn'); return }
    if (phase.value === 'capturing' || phase.value === 'processing') {
        addLog('请先停止当前分析，再开始流式输出。', 'warn')
        return
    }

    const pulseRate = Math.round(streamConfig.pulseRateHz)
    if (!(pulseRate >= 1 && pulseRate <= 60)) { addLog('脉冲速率需在 1~60 Hz 之间。', 'warn'); return }

    const bufferSize = Math.round(streamConfig.bufferSize)
    if (!(bufferSize >= 2 && bufferSize <= 40)) { addLog('缓冲大小需在 2~40 之间。', 'warn'); return }

    // 在用户点击手势内初始化音频分析（AudioContext 需要手势解锁）
    if (streamConfig.audioSyncEnabled) {
        await enableAudioSync()
    }

    isStartingStream.value = true
    try {
        addLog(`正在启动流式输出 (${pulseRate}Hz, buffer=${bufferSize})...`)
        await callHowlApiFromPage('/start_stream', {
            pulse_rate_hz: pulseRate,
            buffer_size: bufferSize,
            interpolate: !!streamConfig.interpolate,
            title: videoTitle || 'Streaming',
        })
    } catch (e) {
        addLog(`启动流式输出失败: ${e.message}`, 'warn')
        // 启动失败时回滚音频同步（恢复视频静音与设备电源）
        disableAudioSync()
        return
    } finally {
        isStartingStream.value = false
    }

    const video = videoRef.value
    if (video.ended) video.currentTime = 0

    streamProcessor = new StreamingFunscriptProcessor({
        detrendWindow: streamConfig.detrendWindow,
        normWindow: streamConfig.normWindow,
        amplitudeWindow: streamConfig.amplitudeWindow,
        volume: streamConfig.volume,
        freqEnergyProportion: streamConfig.freqEnergyProportion,
        directionalFreqShift: streamConfig.directionalFreqShift,
        flipDirectionalFreqShift: streamConfig.flipDirectionalFreqShift,
        positionalEffectStrength: streamConfig.positionalEffectStrength,
    })
    streamBaseVideoTimeMs = null
    streamPulseIndex = 0
    streamLastErrorAt = 0
    streamStartedAt = Date.now()
    streamLastPulseAt = 0
    streamRestarting = false
    streamLastRestartAt = 0
    isStreaming.value = true
    streamingStatus.value = '等待首帧光流…'

    addLog('流式输出已启动，开始采集光流…', 'good')
    flow = new VideoFlow(video)
    flow.onCalculated(handleCalculated)
    flow.startCapture()
    video.play().catch(() => {
        streamingStatus.value = '请手动点击播放'
        addLog('自动播放被浏览器阻止，请手动点击视频播放。', 'warn')
    })

    if (streamTimer) clearInterval(streamTimer)
    streamTimer = setInterval(streamTick, 10)
}

function streamTick() {
    if (!isStreaming.value || !streamProcessor) return

    // 设备端 5 秒收不到脉冲就会断开，这里同步超时退出
    if (streamBaseVideoTimeMs === null && Date.now() - streamStartedAt > 5000) {
        stopStreaming('等待首帧光流超时')
        return
    }
    if (streamBaseVideoTimeMs === null) return
    // 正在重建连接时暂停推送，避免打到已关闭的旧连接
    if (streamRestarting) return

    // 音频同步：每帧更新音量 / 频率 / 电源调制
    applyAudioModulation()

    const video = videoRef.value
    if (!video) return

    const pulseRate = Math.max(1, Math.round(streamConfig.pulseRateHz))
    const intervalMs = 1000 / pulseRate
    const nowMs = video.currentTime * 1000
    const pulses = []

    let guard = 0
    while (nowMs - streamBaseVideoTimeMs >= streamPulseIndex * intervalMs && guard < 120) {
        const pulseTime = streamBaseVideoTimeMs + streamPulseIndex * intervalMs
        pulses.push(streamProcessor.getPulseAt(pulseTime))
        streamPulseIndex++
        guard++
    }

    if (pulses.length === 0) return

    // 视频缓冲时时间轴冻结，长时间无脉冲后设备会主动断开流；
    // 恢复播放时先重建连接，否则后续脉冲都会失败
    if (streamLastPulseAt > 0 && Date.now() - streamLastPulseAt > STREAM_IDLE_RESTART_MS) {
        streamLastPulseAt = Date.now()
        restartDeviceStream('视频缓冲导致长时间无脉冲')
        return
    }

    streamLastPulseAt = Date.now()
    sendStreamPulses(pulses)
}

// 设备端长时间收不到脉冲会断开流，这里重新建立流式连接
async function restartDeviceStream(reason) {
    if (!isStreaming.value || streamRestarting) return
    const now = Date.now()
    if (now - streamLastRestartAt < 2000) return
    streamRestarting = true
    streamLastRestartAt = now
    addLog(`流式连接可能已断开（${reason}），正在重建…`, 'warn')
    try {
        await callHowlApiFromPage('/start_stream', {
            pulse_rate_hz: Math.max(1, Math.round(streamConfig.pulseRateHz)),
            buffer_size: Math.max(2, Math.round(streamConfig.bufferSize)),
            interpolate: !!streamConfig.interpolate,
            title: videoTitle || 'Streaming',
        })
        if (isStreaming.value) {
            streamingStatus.value = '流式输出中'
            addLog('流式连接已重建，继续输出。', 'good')
        }
    } catch (e) {
        addLog(`重建流式连接失败: ${e.message}`, 'warn')
    } finally {
        streamRestarting = false
    }
}

function sendStreamPulses(pulses) {
    if (typeof chrome === 'undefined' || !chrome.runtime) return
    chrome.runtime.sendMessage({ action: 'howl_api', endpoint: '/stream_pulse', data: { pulses } }, (response) => {
        const failed = chrome.runtime.lastError || !response || !response.success
        if (!failed) return

        const now = Date.now()
        if (now - streamLastErrorAt < 2000) return // 避免刷屏
        streamLastErrorAt = now
        const reason = (chrome.runtime.lastError && chrome.runtime.lastError.message) ||
            (response && response.error) || '未知错误'
        addLog(`推送脉冲失败: ${reason}`, 'warn')
        // 推送失败通常意味着设备端已断开流，尝试自动重建
        restartDeviceStream('推送脉冲失败')
    })
}

function stopStreaming(reason = '手动停止') {
    if (!isStreaming.value) return

    isStreaming.value = false
    streamingStatus.value = ''
    if (streamTimer) { clearInterval(streamTimer); streamTimer = null }
    cleanupFlow()

    // 音频同步：恢复视频静音状态与设备原电源强度
    disableAudioSync()

    streamProcessor = null
    streamBaseVideoTimeMs = null
    streamPulseIndex = 0
    streamLastPulseAt = 0
    streamRestarting = false

    try {
        if (videoRef.value && !videoRef.value.paused) videoRef.value.pause()
    } catch (_) { }

    if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.sendMessage({ action: 'howl_api', endpoint: '/stop_stream', data: {} }, () => {
            if (chrome.runtime.lastError) { /* 忽略，停止时连接可能已断开 */ }
        })
    }

    addLog(`流式输出已停止（${reason}）。`, 'good')
}
</script>
<style>
/* 确保 body 没有默认外边距 */
body {
    margin: 0;
    padding: 0;
}

#app {
    background: #121212;
    width: 100%;
    height: 100vh;
    /* 或者 100%，取决于您的布局需求 */
    overflow-x: hidden;
    /* 防止横向滚动条出现 */
}

.version {
    display: inline-block;
    font-size: small;
    color: #00c147;
    ;
}
</style>

<style scoped>
/* ================= 全局与布局 ================= */
* {
    box-sizing: border-box;
}

.app-container {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #e0e0e0;
    min-height: 100vh;
    padding: 24px;
    max-width: 1400px;
    margin: 0 auto;
    box-sizing: border-box;
}

/* 👇 修复 app-container 防止小屏幕溢出 */
.app-container {
    max-width: 100%;
    width: 100%;
}

.app-header {
    margin-bottom: 24px;
    border-bottom: 1px solid #333;
    padding-bottom: 16px;
}

.app-header h1 {
    margin: 0 0 8px 0;
    font-size: 24px;
    color: #4fc3f7;
    font-weight: 600;
}

.app-header .subtitle {
    font-size: 13px;
    color: #888;
}

/* 网格布局：宽屏左右分栏 */
/* 网格布局：宽屏左右分栏 */
.main-grid {
    display: grid;
    /* 👇 将右侧从 380px 加宽到 460px（或者 480px），左侧保留自适应 */
    grid-template-columns: minmax(0, 1fr) 460px;
    gap: 24px;
    margin-bottom: 24px;
}

@media (max-width: 1024px) {
    .main-grid {
        grid-template-columns: 1fr;
    }
}

/* 👇 新增小屏幕响应式（≤768px） */
@media (max-width: 768px) {
    .app-container {
        /* 在小屏幕上限制最大宽度，防止内容溢出 */
        max-width: 100%;
        padding: 8px;
        box-sizing: border-box;
        overflow-x: hidden;
    }

    .main-grid {
        gap: 12px;
        padding: 0;
        width: 100%;
        /* 确保网格列不会超出容器 */
        min-width: 0;
    }

    .left-column,
    .right-column {
        gap: 12px;
        width: 100%;
        /* 允许 flex 子项收缩到内容宽度以下 */
        min-width: 0;
    }

    /* 卡片在小屏幕上的样式 */
    .card {
        padding: 12px;
        max-width: 100%;
        overflow-x: hidden;
        box-sizing: border-box;
    }

    .card-header {
        font-size: 13px;
        padding-bottom: 8px;
    }

    /* 按钮在小屏幕上的样式 */
    .btn {
        font-size: 12px;
        padding: 6px 12px;
    }

    /* 输入框和选择框在小屏幕上的样式 */
    input[type="text"],
    select,
    input[type="number"] {
        font-size: 12px;
        padding: 6px 8px;
    }

    /* 热图弹窗在小屏幕上的样式 */
    .heatmap-modal {
        width: 95vw;
        padding: 12px;
    }

    /* 表格在小屏幕上的样式 */
    .library-table {
        font-size: 11px;
    }

    .library-table th,
    .library-table td {
        padding: 8px 6px;
    }

    /* 分页器在小屏幕上的样式 */
    .pagination {
        flex-wrap: wrap;
        gap: 8px;
    }
}

/* 👇 新增超小屏幕响应式（≤480px） */
@media (max-width: 480px) {
    .app-container {
        padding: 4px;
    }

    .main-grid,
    .left-column,
    .right-column {
        gap: 8px;
    }

    .card {
        padding: 10px;
        border-radius: 6px;
    }

    .card-header {
        font-size: 12px;
        gap: 8px;
    }

    .btn {
        font-size: 11px;
        padding: 5px 10px;
    }

    input[type="text"],
    select,
    input[type="number"] {
        font-size: 11px;
        padding: 5px 6px;
    }

    .heatmap-modal {
        width: 98vw;
        padding: 10px;
        gap: 8px;
    }

    .library-table th,
    .library-table td {
        padding: 6px 4px;
    }

    .script-content-input {
        min-height: 150px;
        font-size: 11px;
    }
}

.left-column {
    display: flex;
    flex-direction: column;
    gap: 24px;
    width: 100%;
    box-sizing: border-box;
}

.right-column {
    display: flex;
    flex-direction: column;
    gap: 24px;
    width: 100%;
    box-sizing: border-box;
}

/* ================= 通用卡片样式 ================= */
.card {
    background: #1e1e1e;
    border: 1px solid #333;
    border-radius: 8px;
    padding: 20px;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.2);
    width: 100%;
    overflow: hidden;
}

.card-header {
    font-size: 15px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid #2a2a2a;
    padding-bottom: 12px;
}

/* ================= 按钮与输入框通用 ================= */
.btn {
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 14px;
    padding: 8px 16px;
    transition: all 0.2s;
    font-family: inherit;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    /* 👇 新增这两行，强制按钮内部文字不换行，且不被 flex 容器挤压 */
    white-space: nowrap;
    flex-shrink: 0;
}

.btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.btn-primary {
    background: #2e7d32;
    color: #fff;
}

.btn-primary:hover:not(:disabled) {
    background: #388e3c;
}

.btn-danger {
    background: #c62828;
    color: #fff;
}

.btn-danger:hover:not(:disabled) {
    background: #d32f2f;
}

/* 原有按钮基础样式保持不变，在这之后添加以下代码 */

/* 👇 强制覆盖红色边框与文字 */
.btn-small.btn-danger-outline {
    background: #c62828;
    border: 1px solid #c62828;
    color: #fff !important;
}

/* 👇 强制覆盖 Hover 状态（加入 !important 防止被 .btn-small 的 hover 覆盖） */
.btn-small.btn-danger-outline:hover:not(:disabled) {
    background: #e97575 !important;
    border-color: #c62828 !important;
    color: #fff !important;
}

.btn-secondary {
    background: #424242;
    color: #fff;
}

.btn-secondary:hover {
    background: #505050;
}

.btn-small {
    padding: 4px 10px;
    font-size: 12px;
    background: #333;
    color: #ddd;
    border: 1px solid #444;
}

.btn-small:hover:not(:disabled) {
    background: #444;
    border-color: #555;
}

.btn-group-listeners {
    display: flex;
    justify-content: right;
    flex-wrap: wrap;
    gap: 5px;
}

.flex-1 {
    flex: 1;
}

input[type="text"],
select,
input[type="number"] {
    background: #2a2a2a;
    border: 1px solid #444;
    color: #fff;
    padding: 8px 10px;
    border-radius: 4px;
    font-family: inherit;
    font-size: 13px;
    outline: none;
}

input[type="text"]:focus,
select:focus,
input[type="number"]:focus {
    border-color: #4fc3f7;
}

/* 实时参数滑块 */
.slider-value {
    color: #4fc3f7;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
}

input[type="range"] {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 4px;
    margin: 8px 0 4px;
    border-radius: 2px;
    background: #444;
    outline: none;
    cursor: pointer;
}

input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #4fc3f7;
    border: none;
    cursor: pointer;
}

input[type="range"]::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #4fc3f7;
    border: none;
    cursor: pointer;
}

.file-input {
    color: #aaa;
    font-size: 13px;
}

/* ================= 左侧：视频与进度 ================= */
.video-wrapper {
    position: relative;
    width: 100%;
    background: #000;
    border-radius: 6px;
    overflow: hidden;
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 300px;
    border: 1px solid #333;
}

.preview {
    width: 100%;
    max-height: 600px;
    object-fit: contain;
    display: block;
}

.video-spectrum {
    width: 100%;
    height: 80px;
    margin-top: 8px;
    background: #000;
    border: 1px solid #333;
    border-radius: 6px;
    overflow: hidden;
}

.video-spectrum canvas {
    display: block;
    width: 100%;
    height: 100%;
}

.video-placeholder {
    position: absolute;
    color: #555;
    font-size: 14px;
}

.roi-canvas {
    position: absolute;
    top: 0;
    left: 0;
    cursor: crosshair;
    z-index: 20;
}

.video-mask {
    position: absolute;
    inset: 0;
    background: transparent;
    z-index: 10;
    cursor: not-allowed;
}

.progress-wrap {
    margin-top: 16px;
}

.progress-bar {
    width: 100%;
    height: 8px;
    background: #2a2a2a;
    border-radius: 4px;
    overflow: hidden;
}

.progress-fill {
    height: 100%;
    background: linear-gradient(90deg, #4fc3f7, #81c784);
    transition: width 0.15s linear;
}

.progress-info {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    margin-top: 8px;
    font-weight: bold;
}

.phase-label {
    color: #4fc3f7;
}

.percent {
    color: #81c784;
}

.progress-sub {
    font-size: 12px;
    color: #888;
    margin-top: 4px;
}

.warn-text {
    color: #ffb74d;
    margin-left: 6px;
}

.action-row {
    display: flex;
    gap: 12px;
    margin-top: 16px;
    align-items: center;
    background: #252525;
    padding: 12px;
    border-radius: 6px;
    flex-wrap: wrap;
}

.action-row input[type="file"] {
    flex: 1;
}

.action-row .btn {
    flex: 0 0 auto;
    width: auto;
}

/* 日志区 */
.log-card {
    flex: 1;
    display: flex;
    flex-direction: column;
}

.log-content {
    height: 200px;
    overflow-y: auto;
    background: #111;
    border-radius: 4px;
    padding: 12px;
    font-family: monospace;
    font-size: 12px;
    line-height: 1.6;
    border: 1px solid #2a2a2a;
}

.log-empty {
    color: #555;
    font-style: italic;
}

.log-content .good {
    color: #81c784;
}

.log-content .warn {
    color: #ffb74d;
}

/* ================= 右侧：配置与监听器 ================= */
.right-column {
    max-width: 100%;
    width: 100%;
    box-sizing: border-box;
}

.right-column .card {
    max-width: 100%;
    width: 100%;
    overflow: hidden;
    box-sizing: border-box;
}

.listener-config {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.input-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.input-group label {
    font-size: 12px;
    color: #aaa;
}

.input-group input {
    width: 100%;
}

.btn-row {
    display: flex;
    gap: 8px;
    margin-top: 8px;
    width: 100%;
}

/* 👇 修复按钮在小屏幕上的宽度问题 */
.btn-row .btn {
    flex: 0 1 auto;
    min-width: 0;
}

.listener-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.listener-item {
    background: #252525;
    border: 1px solid #333;
    border-radius: 6px;
    padding: 10px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    flex-wrap: wrap;
    gap: 8px;
}

.listener-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
    width: 100%;
}

.item-info {
    flex: 1 1 auto;
    overflow: hidden;
    min-width: 0;
}

.listener-count {
    color: #777;
    font-size: 12px;
    margin-left: auto;
}

.listener-item.is-matched {
    border-color: #81c784;
    background: rgba(129, 199, 132, 0.05);
}

.item-info {
    flex: 1 1 auto;
    overflow: hidden;
    min-width: 0;
}

.item-url {
    font-size: 13px;
    color: #ddd;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-bottom: 4px;
    font-weight: 500;
    width: 100%;
}

.item-actions {
    flex-shrink: 0;
}

.item-status {
    font-size: 11px;
}

.text-success {
    color: #81c784;
    font-weight: bold;
}

.text-muted {
    color: #666;
}

.item-actions {
    display: flex;
    gap: 6px;
}

.item-actions button {
    flex-shrink: 0;
}

.empty-tips {
    text-align: center;
    font-size: 13px;
    color: #666;
    padding: 16px 0;
}

.current-url-debug {
    margin-top: 16px;
    font-size: 11px;
    color: #555;
    word-break: break-all;
    border-top: 1px dashed #333;
    padding-top: 12px;
}

/* 参数设置 */
.setting-group {
    margin-bottom: 16px;
}

.setting-label {
    display: block;
    font-size: 13px;
    margin-bottom: 6px;
    color: #ccc;
}

.select-input {
    width: 100%;
}

.checkbox-group {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
}

.checkbox-group label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    cursor: pointer;
    flex: 0 1 auto;
}

.tip-text {
    font-size: 12px;
    color: #777;
    margin-top: 6px;
    line-height: 1.4;
    white-space: pre-wrap;
}

.mode-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 10px;
    width: 100%;
    flex-wrap: wrap;
}

.mode-select {
    flex: 1 1 120px;
    min-width: 0;
    padding: 5px 8px;
    background: #1a1a1a;
    color: #e0e0e0;
    border: 1px solid #3a3a3a;
    border-radius: 4px;
    font-size: 12px;
    font-family: inherit;
}

.mode-select option {
    background: #1a1a1a;
    color: #e0e0e0;
}

.advanced-settings {
    border: 1px solid #333;
    padding: 16px;
    border-radius: 6px;
    background: #1a1a1a;
    margin-top: 8px;
    width: 100%;
}

/* ================= 音频同步 ================= */
.audio-sync {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid #2a2a2a;
}

.audio-sync-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
}

.audio-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: #e0e0e0;
    cursor: pointer;
}

.audio-sync-status {
    font-size: 11px;
    color: #4fc3f7;
    font-variant-numeric: tabular-nums;
}

.audio-sync-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 10px;
}

.audio-param {
    background: #1a1a1a;
    border: 1px solid #2f2f2f;
    border-radius: 6px;
    padding: 10px;
    width: 100%;
    box-sizing: border-box;
}

.audio-param>label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: #ddd;
    cursor: pointer;
    margin-bottom: 6px;
}

.audio-param .setting-row {
    font-size: 12px;
    color: #bbb;
}

.audio-sub {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin-bottom: 8px;
}

.audio-sub label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: #bbb;
    cursor: pointer;
}

.setting-item {
    margin-bottom: 16px;
    width: 100%;
}

.setting-item:last-child {
    margin-bottom: 0;
}

.setting-group {
    margin-bottom: 16px;
    width: 100%;
}

.setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
    font-size: 13px;
    width: 100%;
}

.setting-row label {
    flex: 0 1 auto;
}

.number-input {
    width: 80px;
    flex-shrink: 0;
}

/* ================= 底部：脚本库 ================= */
.script-library {
    margin-top: 0;
}

.import-scripts-input {
    display: none;
}

.script-editor {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-bottom: 1px solid #333;
    background: #202020;
    width: 100%;
}

.script-editor .input-group {
    width: 100%;
}

.script-content-input {
    width: 100%;
    min-height: 180px;
    resize: vertical;
    background: #2a2a2a;
    border: 1px solid #444;
    border-radius: 4px;
    color: #fff;
    padding: 8px 10px;
    font-family: Consolas, Monaco, monospace;
    font-size: 12px;
    line-height: 1.5;
    outline: none;
}

.script-content-input:focus {
    border-color: #4fc3f7;
}

/* 确保卡片有圆角且内部内容不会溢出 */
.card.script-library {
    overflow: hidden;
}

.library-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    table-layout: fixed;
    /* 固定布局，防止被内容撑破 */
}

.library-table th,
.library-table td {
    padding: 12px 16px;
    text-align: left;
    border-bottom: 1px solid #333;
    vertical-align: middle;
}

.library-table th {
    color: #aaa;
    font-weight: 600;
    background: #222;
    font-size: 12px;
    letter-spacing: 0.5px;
}

.library-table tr:hover td {
    background: #2a2a2a;
    transition: background 0.2s;
}

/* 定义三列的具体宽度 */
.library-table th:nth-child(1) {
    width: 50%;
}

.library-table th:nth-child(2) {
    width: 25%;
}

.library-table th:nth-child(3) {
    width: 25%;
    text-align: center;
}

.title-cell {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #fff;
}

.time-cell {
    color: #888;
    font-size: 12px;
}

/* 👇 操作列及内部按钮容器 */
.action-cell {
    text-align: center;
}

.action-buttons {
    display: flex;
    gap: 8px;
    justify-content: center;
    align-items: center;
    flex-wrap: nowrap;
    /* 禁止按钮换行 */
}

/* 单独微调表格内按钮的内边距 */
.action-buttons .btn {
    padding: 6px 10px;
    font-size: 12px;
}

/* 热力图弹窗 */
.heatmap-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.68);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
}

.heatmap-modal {
    width: min(1100px, 92vw);
    background: #1e1e1e;
    border: 1px solid #333;
    border-radius: 8px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
}

.heatmap-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.heatmap-title {
    color: #fff;
    font-size: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.heatmap-canvas {
    display: block;
    width: 100%;
    height: 220px;
    border-radius: 4px;
    background: #111;
}

.heatmap-meta {
    color: #888;
    font-size: 12px;
}

/* 视频下方热力图 */
.video-heatmap {
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.video-heatmap-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.video-heatmap-title {
    color: #aaa;
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.video-heatmap-canvas {
    display: block;
    width: 100%;
    height: 90px;
    border-radius: 4px;
    background: #111;
}

.empty-cell {
    text-align: center;
    color: #666;
    padding: 30px 0;
}

.pagination {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 16px;
    font-size: 13px;
    color: #aaa;
    margin-top: 16px;
    padding-bottom: 16px;
}

/* ================= Howl 状态监控样式 ================= */
.howl-status-container {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.status-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    padding: 6px 0;
}

.status-ok {
    color: #4caf50;
    font-weight: 600;
}

.status-error {
    color: #f44336;
    font-weight: 600;
}
</style>