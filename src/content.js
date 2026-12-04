const injectScript = (filePath, tag) => {
    const node = document.getElementsByTagName(tag)[0];
    const script = document.createElement('script');
    script.setAttribute('type', 'text/javascript');
    script.setAttribute('src', filePath);
    script.setAttribute('id', 'flow-bridge-js');
    node?.appendChild(script);
    return script;
};

function getTopDomain() {
    const currentDomain = window.location.host.toLowerCase();
    const domainParts = currentDomain.split('.');
    const topLevelDomain = domainParts[domainParts.length - 2];
    const secondLevelDomain = domainParts[domainParts.length - 1];
    const topDomain = topLevelDomain + '.' + secondLevelDomain;

    return topDomain;
}

const topDomain = getTopDomain();
// 只处理 xvideos.com域名
if (topDomain === 'xvideos.com') {
    injectScript(chrome.runtime.getURL('xvdos.js'), 'body');
}
if (topDomain === 'pornhub.com') {
    injectScript(chrome.runtime.getURL('phub.js'), 'body');
}
if (topDomain === 'xhamster.com') {
    injectScript(chrome.runtime.getURL('xhm.js'), 'body');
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