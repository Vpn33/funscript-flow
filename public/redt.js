(function () {
    let title = document.querySelector('h1')?.textContent.trim();

    const video_player_setup = page_params.video_player_setup;
    const mediaDefinitions = video_player_setup[Object.keys(video_player_setup)[0]].playervars.mediaDefinitions;

    let mediaInfo = mediaDefinitions.map(item => ({
        videoTitle: title,
        videoUrl: window.location.origin + item.videoUrl,
        format: item.format,
    }));
    window.postMessage({
        type: 'get-xv-info',
        data: mediaInfo
    });
})();