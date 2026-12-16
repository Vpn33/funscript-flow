import { HOWL_CONFIG_STORAGE_KEY } from './utils/streamSettings.js';
chrome.action.onClicked.addListener(() => {
    const indexUrl = chrome.runtime.getURL('index.html');

    // 先检查是否已经打开了这个页面
    chrome.tabs.query({ url: indexUrl }, (tabs) => {
        if (tabs.length > 0) {
            // 如果已经打开，直接切换过去
            chrome.tabs.update(tabs[0].id, { active: true });
            chrome.windows.update(tabs[0].windowId, { focused: true });
        } else {
            // 如果没有打开，新建一个标签页
            chrome.tabs.create({ url: indexUrl });
        }
    });
});

// 通用网络请求函数：请求任意 URL，优先按 JSON 返回，解析失败则返回文本
async function requestUrl(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const text = await response.text();
    try {
        return JSON.parse(text);
    } catch (_) {
        return text;
    }
}

// 工具栏徽标：桥接脚本注入成功后显示红色的“ON”
const ACTION_BADGE_TEXT = 'ON';
const ACTION_BADGE_COLOR = '#D93025';

// 按标签页设置徽标，避免影响其他标签页
async function setActionBadge(enabled, tabId) {
    if (enabled) {
        // 先设置红色背景，再显示文字，避免出现默认蓝色徽标的一瞬间
        const colorDetails = { color: ACTION_BADGE_COLOR };
        if (typeof tabId === 'number') colorDetails.tabId = tabId;
        await chrome.action.setBadgeBackgroundColor(colorDetails);
    }

    const textDetails = { text: enabled ? ACTION_BADGE_TEXT : '' };
    if (typeof tabId === 'number') textDetails.tabId = tabId;
    await chrome.action.setBadgeText(textDetails);
}

// 监听来自页面的消息，动态更新请求头规则
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // 共享存储：content / 扩展页面都通过后台使用 chrome.storage.sync 读写
    // 移动端 content 脚本中的 chrome.storage.local 会静默失效，后台 sync 实测可用
    if (message.type === 'shared-storage-get') {
        const keys = Array.isArray(message.keys) ? message.keys : [message.keys];
        chrome.storage.sync.get(keys, (result) => {
            if (chrome.runtime.lastError) {
                sendResponse({ success: false, error: chrome.runtime.lastError.message });
                return;
            }
            sendResponse({ success: true, data: result || {} });
        });
        return true;
    }

    if (message.type === 'shared-storage-set') {
        chrome.storage.sync.set(message.items || {}, () => {
            if (chrome.runtime.lastError) {
                sendResponse({ success: false, error: chrome.runtime.lastError.message });
                return;
            }
            sendResponse({ success: true });
        });
        return true;
    }

    // content script 通知更新当前标签页的徽标状态
    if (message.type === 'set-action-badge') {
        if (message.listenerId && message.listenerId != '') {
            // 设置当前标签页的监听器ID
            chrome.storage.session.set({
                injectListener: {
                    tabId: sender.tab?.id ?? null,
                    listenerId: message.listenerId,
                    page: message.page,
                }
            }).catch(() => { });
        }
        setActionBadge(true, sender.tab?.id)
            .then(() => sendResponse({ success: true }))
            .catch((error) => sendResponse({ success: false, error: error.message }));
        return true;
    }

    if (message.action === 'set-hls-headers') {
        // HLS 分片地址形态不固定（可能是 .ts/.m4s/.aac/无后缀，甚至带随机参数），
        // 按 URL 关键字匹配必然漏掉大量分片，因此改为按“发起请求的页面域名”匹配，
        // 这样该页面发出的分片请求（无论后缀）都会带上 Referer/Origin。
        const pageUrl = sender.tab?.url || message.info.referer || message.info.origin || '';
        let pageDomain = '';
        try {
            const hostname = new URL(pageUrl).hostname;
            const parts = hostname.split('.');
            // 取注册域（如 www.xvideos.com -> xvideos.com），DNR 会同时匹配其子域名
            pageDomain = parts.length > 2 ? parts.slice(-2).join('.') : hostname;
        } catch (_) { }

        const condition = {
            resourceTypes: ['xmlhttprequest', 'media', 'other'],
        };
        if (pageDomain) {
            condition.initiatorDomains = [pageDomain];
        } else {
            // 拿不到来源域名时，退化为按常见分片后缀匹配
            condition.regexFilter = '\\.(m3u8|ts|mp4|m4s|aac|key)(\\?|$)';
        }

        chrome.declarativeNetRequest.updateDynamicRules({
            removeRuleIds: [1], // 先移除旧的同ID规则，防止重复
            addRules: [{
                id: 1,
                priority: 1,
                action: {
                    type: 'modifyHeaders',
                    requestHeaders: [
                        { header: 'Referer', operation: 'set', value: message.info.referer },
                        { header: 'Origin', operation: 'set', value: message.info.origin },
                    ]
                },
                condition
            }]
        }).then(() => {
            sendResponse({ success: true });
        }).catch((err) => {
            sendResponse({ success: false, error: err.message });
        });
        return true; // 保持异步消息通道
    }

    // 通用请求：任意链接由后台代发，content script / xcom 通过消息调用
    if (message.type === 'fetch-url') {
        requestUrl(message.url)
            .then((data) => sendResponse({ success: true, data }))
            .catch((err) => sendResponse({ success: false, error: err.message }));
        return true; // 保持异步消息通道
    }

    // 缓存 content script 回传的网页视频信息，供后打开的扩展页面读取
    if (message.type === 'video-info') {
        if (!chrome.storage.session) return;
        chrome.storage.session.set({
            last_video_info: {
                data: message.data,
                pageInfo: message.pageInfo,
                tabId: sender.tab?.id ?? null,
                pageUrl: sender.tab?.url || '',
                savedAt: Date.now(),
            }
        }).catch(() => { });
        return;
    }

    // 扩展页面启动时读取缓存（只消费一次，5 分钟内且来源标签页仍存在）
    if (message.type === 'get-last-video-info') {
        if (!chrome.storage.session) {
            sendResponse({ success: false });
            return;
        }
        (async () => {
            try {
                const result = await chrome.storage.session.get('last_video_info');
                const info = result.last_video_info;
                if (!info || !info.data) {
                    sendResponse({ success: false });
                    return;
                }
                if (Date.now() - info.savedAt > 5 * 60 * 1000) {
                    sendResponse({ success: false });
                    return;
                }
                if (info.tabId != null) {
                    try {
                        await chrome.tabs.get(info.tabId);
                    } catch (_) {
                        sendResponse({ success: false });
                        return;
                    }
                }
                await chrome.storage.session.remove('last_video_info');
                sendResponse({ success: true, info });
            } catch (err) {
                sendResponse({ success: false, error: err.message });
            }
        })();
        return true; // 保持异步消息通道
    }

    if (message.type === 'get-inject-listener') {
        if (!chrome.storage.session) {
            sendResponse({ success: false });
            return;
        }
        (async () => {
            try {
                const result = await chrome.storage.session.get('injectListener');
                const info = result.injectListener;
                if (!info) {
                    sendResponse({ success: false });
                    return;
                }

                if (info.tabId != null) {
                    try {
                        await chrome.tabs.get(info.tabId);
                    } catch (_) {
                        sendResponse({ success: false });
                        return;
                    }
                }
                await chrome.storage.session.remove('injectListener');
                sendResponse({ success: true, info });
            } catch (err) {
                sendResponse({ success: false, error: err.message });
            }
        })();
        return true; // 保持异步消息通道
    }
});

// 默认配置
const DEFAULT_CONFIG = {
    serverAddress: 'http://127.0.0.1',
    port: 4695,
    howlKey: '',
    howlEnabled: true,
    syncWithVideo: false
};

const REMOTE_PORT = 4695;
let currentConfig = { ...DEFAULT_CONFIG };

// 从Chrome存储加载配置
async function loadConfig() {
    return new Promise((resolve) => {
        chrome.storage.sync.get([HOWL_CONFIG_STORAGE_KEY], (result) => {
            const defaultConfig = DEFAULT_CONFIG;

            if (!result.howl_config) {
                resolve({ ...defaultConfig });
                return;
            }

            let config = { ...result.howl_config };
            let serverAddress = defaultConfig.serverAddress;

            if (config.serverAddress && typeof config.serverAddress === 'string' && !config.serverAddress.includes('undefined')) {
                serverAddress = config.serverAddress;
            }

            if (!serverAddress || serverAddress.includes('undefined')) {
                serverAddress = defaultConfig.serverAddress;
            }

            const mergedConfig = {
                ...defaultConfig,
                ...config,
                serverAddress: serverAddress
            }

            resolve(mergedConfig);
        });
    });
}

async function saveConfig(config) {
    return new Promise((resolve) => {
        // 验证并修正serverAddress
        let serverAddress = 'http://127.0.0.1';
        if (config.serverAddress && typeof config.serverAddress === 'string' && !config.serverAddress.includes('undefined')) {
            serverAddress = config.serverAddress;
        }

        // 创建 howl_config 对象，包含所有 Howl 配置
        const howlConfig = {
            ...config,
            serverAddress: serverAddress
        };

        // 保存到 local storage
        chrome.storage.sync.set({ [HOWL_CONFIG_STORAGE_KEY]: howlConfig }, () => {
            resolve(true);
        });
    });
}

// 调用Howl服务的API
async function callHowlApi(endpoint, data = {}, port = 4695, method = 'POST') {
    try {
        const config = await loadConfig();

        // 检查Howl服务是否启用
        if (!config.howlEnabled) {
            console.log('Funscript Flow: Howl服务已禁用，跳过API调用');
            return {
                success: false,
                error: 'Howl服务已禁用'
            };
        }

        // 确保serverAddress存在且有效，如果无效则使用默认值
        let serverAddress = 'http://127.0.0.1';

        if (config.serverAddress && typeof config.serverAddress === 'string' && !config.serverAddress.includes('undefined')) {
            // 去除可能存在的端口号，避免重复添加
            const urlParts = config.serverAddress.split(':');
            if (urlParts.length >= 2) {
                // 检查是否是协议后的冒号
                if (urlParts[0].includes('http')) {
                    if (urlParts.length === 3) {
                        // 格式为 http://host:port，需要移除端口
                        serverAddress = `${urlParts[0]}:${urlParts[1]}`;
                    } else {
                        serverAddress = config.serverAddress;
                    }
                }
            } else {
                serverAddress = config.serverAddress;
            }
        }

        const url = `${serverAddress}:${port}${endpoint}`;
        // stream_pulse和set_power接口数据太频繁了，不打印
        if (url.indexOf('stream_pulse') == -1 && method === url.indexOf('set_power') == -1) {
            console.log('Funscript Flow: 调用Howl API:', url, '方法:', method, '数据:', data);
        }


        const headers = {
            'Content-Type': 'application/json',
            // 添加CORS相关头部
            'Accept': '*/*',
            'Accept-Encoding': 'gzip, deflate, br',
            'Connection': 'keep-alive'
        };

        // 添加Authorization头
        if (config.howlKey) {
            headers['Authorization'] = `Bearer ${config.howlKey}`;
        }

        const response = await fetch(url, {
            method,
            headers,
            body: method === 'POST' ? JSON.stringify(data) : undefined,
            credentials: 'include', // 包含凭证信息
            mode: 'cors' // 设置为cors模式
        });

        // 检查响应状态
        if (!response.ok) {
            const errorMessage = `Funscript Flow: HTTP错误状态码: ${response.status}`;
            console.log(errorMessage);
            return {
                success: false,
                error: errorMessage
            };
        }

        // 先读取响应内容
        const text = await response.text();

        // 尝试解析JSON响应
        try {
            const result = JSON.parse(text);
            return {
                success: true,
                data: result
            };
        } catch (jsonError) {
            // 处理非JSON响应
            console.log('Funscript Flow: Howl API返回text文本响应:', text.substring(0, 100) + '...');
            return {
                success: true,
                data: text
            };
        }
    } catch (error) {
        console.log('Funscript Flow: 调用Howl API失败:', error);
        return {
            success: false,
            error: error.message || '未知错误'
        };
    }
}


// 加载funscript文件
async function loadFunscript(title, funscriptContent) {
    try {
        // 兼容不同格式的参数传递
        // 如果title是一个对象，说明参数是通过单个对象传入的（来自sendMessage）
        let finalTitle = title;
        let finalFunscriptContent = funscriptContent;

        if (typeof title === 'object') {
            finalTitle = title.title || '未知标题';
            // 检查是否是新格式(funscriptContent)还是旧格式(funscript)
            if (title.funscriptContent) {
                finalFunscriptContent = title.funscriptContent;
            } else if (title.funscript) {
                // 如果是旧格式且funscript是对象，则转换为JSON字符串
                finalFunscriptContent = typeof title.funscript === 'string' ?
                    title.funscript : JSON.stringify(title.funscript);
            }
        }

        // 验证funscriptContent是否有效
        if (!finalFunscriptContent || typeof finalFunscriptContent !== 'string') {
            console.log('Funscript Flow: 无效的funscript内容');
            return {
                success: false,
                error: '无效的funscript内容'
            };
        }

        return await callHowlApi('/load_funscript', {
            title: finalTitle,
            funscript: finalFunscriptContent
        });
    } catch (error) {
        console.log('Funscript Flow: 加载funscript失败:', error);
        return {
            success: false,
            error: error.message || '未知错误'
        };
    }
}

// 启动播放器
async function startPlayer(fromTime = 0) {
    return await callHowlApi('/start_player', { from: fromTime });
}

// 停止播放器
async function stopPlayer() {
    return await callHowlApi('/stop_player', {});
}

// 跳转到指定位置
async function seekPlayer(position) {
    // 验证position是否为有效数字
    if (isNaN(position) || position < 0) {
        console.log('Funscript Flow: 无效的跳转位置:', position);
        return {
            success: false,
            error: '无效的跳转位置'
        };
    }
    return await callHowlApi('/seek', { position });
}

// 处理来自content.js的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const { action } = message;
    // 只处理带 action 的控制类消息，其他消息（如 type: 'fetch-json'）交给其他监听器
    if (!action) return;

    if (action !== 'howl_api') {
        console.log('Funscript Flow: 收到来自content.js的消息:', action);
    }

    // 使用异步处理所有消息
    (async () => {
        try {
            const config = await loadConfig();
            let calTime = config.syncDelay > 0 ? config.syncDelay / 1000 : 0;
            switch (action) {
                case 'get_config':
                    sendResponse({
                        success: true,
                        data: config
                    });
                    break;

                case 'update_config':
                    const updateResult = await saveConfig(message);
                    sendResponse({
                        success: updateResult
                    });
                    break;

                case 'load_funscript':
                    // 直接传递整个message对象，让loadFunscript函数内部处理兼容性
                    const loadResult = await loadFunscript(message);
                    sendResponse(loadResult);
                    break;

                case 'update_funscript_selection':
                    // 保存选中的funscript信息到storage
                    await chrome.storage.local.set({
                        selected_funscript_title: message.funscriptTitle
                    });

                    // 尝试向popup发送消息更新选中状态
                    chrome.runtime.sendMessage({
                        action: 'update_funscript_selection_forpop',
                        funscriptTitle: message.funscriptTitle
                    }, (response) => {
                        // 忽略连接错误，因为popup可能没有打开
                        if (chrome.runtime.lastError) {
                            console.log('FunScript Flow: 没有找到接收消息的popup窗口:', chrome.runtime.lastError.message);
                        }
                    });

                    sendResponse({ success: true });
                    break;

                case 'start_player':
                    const startResult = await startPlayer(calTime + message.fromTime);
                    sendResponse(startResult);
                    break;

                case 'stop_player':
                    const stopResult = await stopPlayer();
                    sendResponse(stopResult);
                    break;

                case 'seek':
                    const seekResult = await seekPlayer(calTime + message.position);
                    sendResponse(seekResult);
                    break;

                case 'howl_api':
                    sendResponse(await callHowlApi(
                        message.endpoint,
                        message.data || {},
                        message.port || 4695,
                        message.method || 'POST'
                    ));
                    break;

                case 'retry_listening':
                    // 向当前活动标签页发送重试监听消息
                    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                        if (tabs && tabs[0]) {
                            chrome.tabs.sendMessage(tabs[0].id, { action: 'retry_listening' }, (response) => {
                                if (chrome.runtime.lastError) {
                                    console.log('FunScript Flow: 发送重试消息到content失败:', chrome.runtime.lastError.message);
                                    sendResponse({ success: false, error: '当前页面没有可用的content脚本' });
                                } else {
                                    sendResponse(response || { success: false, error: '未收到响应' });
                                }
                            });
                        } else {
                            sendResponse({ success: false, error: '未找到活动标签页' });
                        }
                    });
                    break;

                default:
                    console.log('FunScript Flow: 未知的消息动作:', action);
                    sendResponse({
                        success: false,
                        error: '未知的消息动作'
                    });
            }
        } catch (error) {
            console.log('FunScript Flow: 处理消息时出错:', error);
            // 确保总是发送响应
            sendResponse({
                success: false,
                error: error.message || '处理消息时发生未知错误'
            });
        }
    })();

    // 告诉Chrome我们将异步发送响应
    return true;
});

// 初始化配置
loadConfig().then(config => {
    console.log('FunScript Flow: 插件已启动，当前配置:', config);
});