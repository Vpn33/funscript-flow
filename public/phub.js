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
    const currentUrl = new URL(window.location.href);
    // 获取 Origin 
    const origin = currentUrl.origin;

    // 获取 Referer (通常防盗链需要的是当前页面的完整 URL，而不是 document.referrer)
    const referer = currentUrl.href;
    const page = {
        origin,
        referer,
        cookie: document.cookie
    };
    let mediaInfo = mediaDefinitions.map(item => ({
        videoTitle: window[flashvars].video_title,
        videoUrl: item.videoUrl,
        quality: item.quality,
        format: item.format,
    }));

    window.postMessage({
        type: 'get-xv-info',
        data: mediaInfo,
        page,
    });
})();