(function () {
    function getFlashvarsNameFromScripts() {
        var knownScript = (
            document.querySelector('#mobileContainer >script:nth-child(1)') ||
            document.querySelector('#player >script:nth-child(1)')
        )?.innerHTML;
        var knownMatch = knownScript && knownScript.match(/flashvars_[0-9]{1,}/);
        if (knownMatch && knownMatch[0]) return knownMatch[0];

        var scripts = document.querySelectorAll('script');
        for (var i = 0; i < scripts.length; i++) {
            var html = scripts[i].innerHTML || scripts[i].textContent || '';
            var match = html.match(/flashvars_[0-9]{1,}/);
            if (match && match[0]) return match[0];
        }

        return '';
    }

    function getFlashvarsNameFromWindow() {
        for (var prop in window) {
            if (/^flashvars_[0-9]{1,}$/.test(prop)) return prop;
        }
        return '';
    }

    var flashvars = getFlashvarsNameFromScripts() || getFlashvarsNameFromWindow();
    if (!flashvars) return;
    var mediaDefinitions = window[flashvars].mediaDefinitions;

    let mediaInfo = mediaDefinitions.map(item => ({
        videoTitle: window[flashvars].video_title,
        videoUrl: item.videoUrl,
        quality: item.quality,
        format: item.format,
    }));

    window.postMessage({
        type: 'get-xv-info',
        data: mediaInfo
    });
})();