// URL 匹配规则：兼容普通包含、通配符（*）与正则表达式
// 约定：
//   - /pattern/flags  显式正则
//   - 含正则元字符（\ ^ $ | ( ) [ ] { } + *）视为正则，* 同时兼容旧的通配写法
//   - 其余按不区分大小写的包含匹配

const SLASH_REGEX = /^\/(.*)\/([a-z]*)$/i;
const REGEX_HINT = /[\\^$|()[\]{}+*]/;

// 是否为需要按正则处理的规则
export function isRegexPattern(pattern) {
    if (!pattern) return false;
    if (SLASH_REGEX.test(pattern)) return true;
    return REGEX_HINT.test(pattern);
}

// 编译为 RegExp；非法时返回 null，由调用方退回包含匹配
export function compileUrlPattern(pattern) {
    if (!pattern) return null;
    const slash = pattern.match(SLASH_REGEX);
    try {
        if (slash) return new RegExp(slash[1], slash[2] || 'i');
        // 保留旧的通配写法：* → .*
        return new RegExp(pattern.replace(/\*/g, '.*'), 'i');
    } catch (error) {
        return null;
    }
}

// 判断页面 URL 是否命中规则
export function matchListenerUrl(pattern, pageUrl) {
    if (!pattern || !pageUrl) return false;
    if (isRegexPattern(pattern)) {
        const regex = compileUrlPattern(pattern);
        if (regex) return regex.test(pageUrl);
        // 正则非法时退回包含匹配
    }
    return pageUrl.toLowerCase().includes(pattern.toLowerCase());
}
