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
function updateActionBadge(enabled) {
    try {
        chrome.runtime.sendMessage({ type: 'set-action-badge', enabled }, () => {
            // 读取 lastError，避免扩展重载后旧页面报“消息端口已关闭”
            void chrome.runtime.lastError;
        });
    } catch (error) {
        console.warn('FunScript Flow: 更新徽标状态失败:', error);
    }
}

function getTopDomain() {
    const currentDomain = window.location.host.toLowerCase();
    const domainParts = currentDomain.split('.');
    const topLevelDomain = domainParts[domainParts.length - 2];
    const secondLevelDomain = domainParts[domainParts.length - 1];
    const topDomain = topLevelDomain + '.' + secondLevelDomain;

    return topDomain;
}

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
if (topDomain === 'xhamster.com' && pathname.match(/\/videos\/\w+/)) {
    injected = injectScript(chrome.runtime.getURL('xhm.js'), 'body') || injected;
}
if (topDomain === 'x.com' && pathname.match(/\/\w+\/status\/\w+/)) {
    injected = injectScript(chrome.runtime.getURL('xcom.js'), 'body') || injected;
}

if (injected) {
    // 注入成功后在工具栏图标上显示“ON”徽标，其余页面清除徽标
    updateActionBadge(injected);
}

// 监听桥接脚本回传的数据
const handleMessage = async (event) => {
    // 如果是注入脚本的消息
    if (event.data.type === 'get-xv-info') {
        try {
            // 消息格式 { type: 'get-xv-info', data: [ { videoTitle: '视频标题', videoUrl: window['html5player'].sUrlLow, quality: 'low', format: 'mp4' } ] }
            chrome.runtime.sendMessage({ type: 'video-info', data: event.data, pageInfo: event.data.page });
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