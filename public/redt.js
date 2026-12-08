(function () {
    let title = document.querySelector('h1')?.textContent.trim();

    const video_player_setup = page_params.video_player_setup;
    const mediaDefinitions = video_player_setup[Object.keys(video_player_setup)[0]].playervars.mediaDefinitions;
    if (!mediaDefinitions) {
        console.log('redt mediaDefinitions is empty');
        return;
    }
    const videoUrl = mediaDefinitions[0]?.videoUrl;
    fetch(videoUrl).then(res => {
        res
            .json()
            .then(data => {
                let mediaInfo = data.map(item => ({
                    videoTitle: title,
                    videoUrl: item.videoUrl,
                    quality: item.quality,
                    format: item.format,
                }));
                window.postMessage({
                    type: 'get-xv-info',
                    data: mediaInfo
                });
            })
            .catch(() => {
                res.text().then(text => {
                    console.log('redt Fetch Response Text:', text);
                });
            });

    }).catch(e => {
        console.log('redt fetch videoUrl error', e);
    });
})();