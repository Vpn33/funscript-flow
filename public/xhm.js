(function () {
    // const mp4Urls = window.initials.xplayerSettings.sources.standard.h264;
    const videoTitle = document.querySelector('h1').textContent.trim();
    const MAX_RETRIES = 10;
    const RETRY_DELAY = 1000;
    let retries = 0;

    function postVideoInfo() {
        const hlsUrl = window.xplayer?.core?.sourceController?.chromecastSource;

        if (hlsUrl?.url) {
            window.postMessage({
                type: 'get-xv-info',
                data: [{
                    videoTitle: videoTitle, videoUrl: hlsUrl.url, quality: '', format: 'm3u8'
                }],
            });
            return;
        }

        if (retries >= MAX_RETRIES) {
            console.log('xhm: 等待 window.xplayer.core.sourceController.chromecastSource 超时');
            return;
        }

        retries += 1;
        setTimeout(postVideoInfo, RETRY_DELAY);
    }

    postVideoInfo();
})();