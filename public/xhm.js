(function () {
    // const mp4Urls = window.initials.xplayerSettings.sources.standard.h264;
    const videoTitle = document.querySelector('h1').textContent.trim();
    const hlsUrl = window.xplayer.core.sourceController.chromecastSource;
    window.postMessage({
        type: 'get-xv-info',
        data: [{
            videoTitle: videoTitle, videoUrl: hlsUrl.url, quality: '', format: 'm3u8'
        }],
    });
})();