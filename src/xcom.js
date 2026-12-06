(function () {
    // 解析x.com视频信息 格式 https://x.com/Hugo88049441/status/2128351773073047833
    // 将地址替换为 https://api.fxtwitter.com/${username}/status/{id} GET请求返回值如下
    //     {
    //     "code": 200,
    //     "message": "OK",
    //     "tweet": {
    //         "url": "https://x.com/Hugo88049441/status/2128351773073047833",
    //         "id": "2128351773073047833",
    //         "text": "好心小哥救助被困的鲨鱼宝宝，转头鲨鱼妈妈送来大鱼报恩 #救助动物 #万物皆有灵 #奇妙的动物",
    //         "raw_text": {
    //             "text": "好心小哥救助被困的鲨鱼宝宝，转头鲨鱼妈妈送来大鱼报恩 #救助动物 #万物皆有灵 #奇妙的动物 https://t.co/LQ9VvE0DDA",
    //             "display_text_range": [
    //                 0,
    //                 46
    //             ],
    //             "facets": [
    //                 {
    //                     "type": "hashtag",
    //                     "indices": [
    //                         27,
    //                         32
    //                     ],
    //                     "original": "救助动物"
    //                 },
    //                 {
    //                     "type": "hashtag",
    //                     "indices": [
    //                         33,
    //                         39
    //                     ],
    //                     "original": "万物皆有灵"
    //                 },
    //                 {
    //                     "type": "hashtag",
    //                     "indices": [
    //                         40,
    //                         46
    //                     ],
    //                     "original": "奇妙的动物"
    //                 },
    //                 {
    //                     "type": "media",
    //                     "indices": [
    //                         47,
    //                         70
    //                     ],
    //                     "id": "2128157753768349696",
    //                     "display": "pic.x.com/LQ9VvE0DDA",
    //                     "original": "https://t.co/LQ9VvE0DDA",
    //                     "replacement": "https://x.com/Hugo88049441/status/2128351773073047833/video/1"
    //                 }
    //             ]
    //         },
    //         "author": {
    //             "screen_name": "Hugo88049441",
    //             "url": "https://x.com/Hugo88049441",
    //             "id": "1510395038479441924",
    //             "followers": 20874,
    //             "following": 9866,
    //             "likes": 74374,
    //             "media_count": 5153,
    //             "name": "LoveLanxi🌈",
    //             "description": "兰溪市位于浙江省中西部，地处钱塘江中游，金衢盆地北缘，常住人口为57万余人，总面积1313平方千米。兰溪自古有“三江之汇”，“六水之腰”，“七省通衢”之称。市树市是樟树，市花是兰花。",
    //             "raw_description": {
    //                 "text": "兰溪市位于浙江省中西部，地处钱塘江中游，金衢盆地北缘，常住人口为57万余人，总面积1313平方千米。兰溪自古有“三江之汇”，“六水之腰”，“七省通衢”之称。市树市是樟树，市花是兰花。",
    //                 "facets": []
    //             },
    //             "location": "中国浙江兰溪",
    //             "banner_url": "https://pbs.twimg.com/profile_banners/1510395038479441924/1695444270",
    //             "avatar_url": "https://pbs.twimg.com/profile_images/1526397346619092992/wAG7hELK_200x200.jpg",
    //             "joined": "Sat Apr 02 23:13:59 +0000 2022",
    //             "protected": false,
    //             "website": null,
    //             "verification": {
    //                 "verified": true,
    //                 "verified_at": null,
    //                 "type": "individual"
    //             },
    //             "avatar_color": null
    //         },
    //         "replies": 28,
    //         "retweets": 28,
    //         "likes": 960,
    //         "bookmarks": 124,
    //         "quotes": 1,
    //         "created_at": "Thu Dec 03 04:53:00 +0000 2026",
    //         "created_timestamp": 1796273580,
    //         "possibly_sensitive": false,
    //         "views": 190539,
    //         "is_note_tweet": false,
    //         "community_note": null,
    //         "lang": "zh",
    //         "replying_to": null,
    //         "replying_to_status": null,
    //         "media": {
    //             "all": [
    //                 {
    //                     "id": "2128157753768349696",
    //                     "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/576x768/z1yobPLKqB-ROXP1.mp4?tag=29",
    //                     "thumbnail_url": "https://pbs.twimg.com/amplify_video_thumb/2128157753768349696/img/vxwW7p8DBzH-7-JN.jpg",
    //                     "duration": 71.708,
    //                     "width": 576,
    //                     "height": 768,
    //                     "format": "video/mp4",
    //                     "type": "video",
    //                     "formats": [
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/pl/AzJ3vZZceYOmE9Xi.m3u8?tag=29",
    //                             "container": "m3u8"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/320x426/or01bZ_bKDs2hU97.mp4?tag=29",
    //                             "bitrate": 632000,
    //                             "container": "mp4",
    //                             "codec": "h264"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/480x640/6JQ-E_EsN72CeqVE.mp4?tag=29",
    //                             "bitrate": 950000,
    //                             "container": "mp4",
    //                             "codec": "h264"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/576x768/z1yobPLKqB-ROXP1.mp4?tag=29",
    //                             "bitrate": 2176000,
    //                             "container": "mp4",
    //                             "codec": "h264"
    //                         }
    //                     ],
    //                     "publisher": null,
    //                     "variants": [
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/pl/AzJ3vZZceYOmE9Xi.m3u8?tag=29",
    //                             "bitrate": 0,
    //                             "content_type": "application/x-mpegURL"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/320x426/or01bZ_bKDs2hU97.mp4?tag=29",
    //                             "bitrate": 632000,
    //                             "content_type": "video/mp4"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/480x640/6JQ-E_EsN72CeqVE.mp4?tag=29",
    //                             "bitrate": 950000,
    //                             "content_type": "video/mp4"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/576x768/z1yobPLKqB-ROXP1.mp4?tag=29",
    //                             "bitrate": 2176000,
    //                             "content_type": "video/mp4"
    //                         }
    //                     ]
    //                 }
    //             ],
    //             "videos": [
    //                 {
    //                     "id": "2128157753768349696",
    //                     "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/576x768/z1yobPLKqB-ROXP1.mp4?tag=29",
    //                     "thumbnail_url": "https://pbs.twimg.com/amplify_video_thumb/2128157753768349696/img/vxwW7p8DBzH-7-JN.jpg",
    //                     "duration": 71.708,
    //                     "width": 576,
    //                     "height": 768,
    //                     "format": "video/mp4",
    //                     "type": "video",
    //                     "formats": [
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/pl/AzJ3vZZceYOmE9Xi.m3u8?tag=29",
    //                             "container": "m3u8"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/320x426/or01bZ_bKDs2hU97.mp4?tag=29",
    //                             "bitrate": 632000,
    //                             "container": "mp4",
    //                             "codec": "h264"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/480x640/6JQ-E_EsN72CeqVE.mp4?tag=29",
    //                             "bitrate": 950000,
    //                             "container": "mp4",
    //                             "codec": "h264"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/576x768/z1yobPLKqB-ROXP1.mp4?tag=29",
    //                             "bitrate": 2176000,
    //                             "container": "mp4",
    //                             "codec": "h264"
    //                         }
    //                     ],
    //                     "publisher": null,
    //                     "variants": [
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/pl/AzJ3vZZceYOmE9Xi.m3u8?tag=29",
    //                             "bitrate": 0,
    //                             "content_type": "application/x-mpegURL"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/320x426/or01bZ_bKDs2hU97.mp4?tag=29",
    //                             "bitrate": 632000,
    //                             "content_type": "video/mp4"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/480x640/6JQ-E_EsN72CeqVE.mp4?tag=29",
    //                             "bitrate": 950000,
    //                             "content_type": "video/mp4"
    //                         },
    //                         {
    //                             "url": "https://video.twimg.com/amplify_video/2128157753768349696/vid/avc1/576x768/z1yobPLKqB-ROXP1.mp4?tag=29",
    //                             "bitrate": 2176000,
    //                             "content_type": "video/mp4"
    //                         }
    //                     ]
    //                 }
    //             ]
    //         },
    //         "twitter_card": "player",
    //         "color": null,
    //         "provider": "twitter",
    //         "reposted_by": null
    //     }
    // }

    const API_BASE = 'https://api.fxtwitter.com';

    // 从当前地址解析用户名和推文 ID，支持：
    //   https://x.com/<username>/status/<id>
    //   https://twitter.com/<username>/status/<id>/video/1
    //   https://x.com/i/web/status/<id>
    function parseTweetLocation() {
        const url = new URL(window.location.href);
        const match = url.pathname.match(/\/status\/(\d+)/);
        if (!match) return null;

        const firstSegment = url.pathname.split('/').filter(Boolean)[0] || '';
        const username = firstSegment && firstSegment !== 'i' && firstSegment !== 'web' ? firstSegment : 'i';

        return { username, id: match[1] };
    }

    // 根据 formats 里的 mp4 地址解析出清晰度，如 "576x768 (2176kbps)"
    function getQualityLabel(format) {
        const resolution = format.url.match(/\/vid\/[^/]+\/(\d+)x(\d+)\//);
        const bitrate = format.bitrate ? `${Math.round(format.bitrate / 1000)}kbps` : '';

        if (resolution) {
            const size = `${resolution[1]}x${resolution[2]}`;
            return bitrate ? `${size} (${bitrate})` : size;
        }
        return bitrate || 'unknown';
    }

    // 把接口返回的 tweet 数据转换为播放器需要的视频源列表
    function buildMediaInfo(tweet, fallback) {
        const title =
            tweet.text ||
            (tweet.raw_text && tweet.raw_text.text) ||
            `${(tweet.author && tweet.author.screen_name) || fallback.username}_${tweet.id || fallback.id}`;
        const mediaList = (tweet.media && (tweet.media.all || tweet.media.videos)) || [];
        const mediaInfo = [];

        mediaList.forEach((media) => {
            // 只处理视频，过滤图片和 GIF
            if (!media || media.type !== 'video') return;

            const formats = media.formats || media.variants || [];
            const mp4Formats = [];
            let hlsUrl = '';

            formats.forEach((format) => {
                if (!format || !format.url) return;

                const container = (format.container || '').toLowerCase();
                const contentType = (format.content_type || '').toLowerCase();
                const isHls = container === 'm3u8' ||
                    contentType === 'application/x-mpegurl' ||
                    /\.m3u8(\?|$)/i.test(format.url);
                const isMp4 = container === 'mp4' ||
                    contentType === 'video/mp4' ||
                    /\.mp4(\?|$)/i.test(format.url);

                if (isHls) {
                    if (!hlsUrl) hlsUrl = format.url;
                    return;
                }

                if (isMp4) {
                    mp4Formats.push({
                        bitrate: format.bitrate || 0,
                        item: {
                            videoTitle: title,
                            videoUrl: format.url,
                            quality: getQualityLabel(format),
                            format: 'mp4',
                        },
                    });
                }
            });

            // mp4 按码率从高到低排列，默认第一个即最高清晰度
            mp4Formats
                .sort((a, b) => b.bitrate - a.bitrate)
                .forEach(({ item }) => mediaInfo.push(item));

            // m3u8 为自适应码流，放在最后作为备选
            if (hlsUrl) {
                mediaInfo.push({
                    videoTitle: title,
                    videoUrl: hlsUrl,
                    quality: 'auto',
                    format: 'm3u8',
                });
            }
        });

        // 同一地址只保留一条（formats 与 variants 中可能有重复项）
        const seen = new Set();
        return mediaInfo.filter((item) => {
            if (seen.has(item.videoUrl)) return false;
            seen.add(item.videoUrl);
            return true;
        });
    }

    // 请求后台的通用网络请求函数，拿到接口返回值
    function requestTweetInfo(url) {
        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage({ type: 'fetch-url', url }, (response) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                    return;
                }
                if (!response || !response.success) {
                    reject(new Error((response && response.error) || '请求失败'));
                    return;
                }
                resolve(response.data);
            });
        });
    }

    async function fetchMediaInfo() {
        const locationInfo = parseTweetLocation();
        if (!locationInfo) return;

        const apiUrl = `${API_BASE}/${locationInfo.username}/status/${locationInfo.id}`;

        try {
            const json = await requestTweetInfo(apiUrl);
            if (json.code !== 200 || !json.tweet) {
                throw new Error(json.message || `接口返回异常: ${json.code}`);
            }

            const mediaInfo = buildMediaInfo(json.tweet, locationInfo);
            if (mediaInfo.length === 0) {
                console.warn('[xcom] 当前推文没有可用的视频源');
                return;
            }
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

            window.postMessage({
                type: 'get-xv-info',
                page,
                data: mediaInfo,
            });
        } catch (error) {
            console.error('[xcom] 获取视频信息失败:', error);
        }
    }

	// 通知后台更新当前标签页的工具栏徽标
	// enabled：已成功注入桥接脚本时显示“ON”，其余页面清除
	function updateActionBadge(enabled) {
		try {
			chrome.runtime.sendMessage({ type: 'set-action-badge', enabled }, () => {
				// 读取 lastError，避免扩展重载后旧页面报“消息端口已关闭”
				void chrome.runtime.lastError;
			});
		} catch (error) {
			console.warn('FunScript Flow: 更新徽标状态失败:', error);
		}
	}
    fetchMediaInfo();
	updateActionBadge(true);

})();
