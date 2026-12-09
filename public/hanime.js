(function () {
    //    https://hanime1.me/watch?v=25155
    const videoTitle = document.querySelector('h3')?.textContent.trim();
    const videoSources = document.querySelector('video').querySelectorAll('source');

    let mediaInfo = []
    for (const item of videoSources) {
        mediaInfo.push({
            videoTitle: videoTitle,
            videoUrl: item.src,
            quality: item.getAttribute('size'),
            format: item.type.indexOf('/') > -1 ? item.type.split('/')[1] : item.type,
        });
    }
    window.postMessage({
        type: 'get-xv-info',
        data: mediaInfo
    });
})();