(function () {
    //  https://crazyshit.com/cnt/medias/221823-4-public-acts-that-definitely-make-you-a-whore
    const videoTitle = document.querySelector('h1')?.textContent.trim();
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