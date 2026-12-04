(function () {
    window.postMessage({
        type: 'get-xv-info',
        data: [
            { videoTitle: window['html5player'].video_title, videoUrl: window['html5player'].sUrlLow, quality: 'low', format: 'mp4' },
            { videoTitle: window['html5player'].video_title, videoUrl: window['html5player'].sUrlHigh, quality: 'high', format: 'mp4' },
        ]
    });
})();