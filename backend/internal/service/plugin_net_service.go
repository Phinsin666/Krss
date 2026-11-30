package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"krss/backend/internal/plugin"
	"krss/backend/pkg/logger"
)

// 插件网络代抓（视频评论插件的地基，规格 §3）。
//
// 为什么开这个口：评论要按站点抓第三方 API，而插件页面在沙箱里不能联网
// （opaque origin + CSP connect-src 'none'）、也不能持有用户凭证。把「代抓」收敛到宿主
// 一个受白名单约束的端点，既让插件能联网，又不把浏览器登录态和任意 URL 抓取能力暴露给
// 第三方插件页面。安全四件套缺一不可：白名单 + SSRF 私网拦截 + 超时 + 大小上限（+ 权限校验）。

const (
	// pluginNetTimeout 单次抓取整体超时（评论接口偶尔慢，给 15s）。
	pluginNetTimeout = 15 * time.Second
	// pluginNetMaxBytes 响应体读取上限 2 MiB（超出截断，不报错）。
	pluginNetMaxBytes = 2 << 20
	// pluginNetMaxRedirects 最多跟随 3 次重定向，每次重定向目标都重新校验。
	pluginNetMaxRedirects = 3
)

// defaultPluginNetHostWhitelist 首版主机白名单（评论只用这几个站点）。
// 命中规则：host == suffix 或 host 以 "."+suffix 结尾（见 hostAllowed）。
var defaultPluginNetHostWhitelist = []string{
	"bilibili.com",
	"b23.tv",
	"youtube.com",
	"youtube-nocookie.com",
	"googlevideo.com",
	"ytimg.com",
	"googleapis.com",
}

// allowedPluginNetRequestHeaders 请求头白名单：其余一律丢弃。
// 尤其是 Host —— 一律由目标 URL 决定，插件传的 Host 不在名单内，天然被丢弃。
var allowedPluginNetRequestHeaders = map[string]bool{
	"referer":         true,
	"user-agent":      true,
	"content-type":    true,
	"accept":          true,
	"accept-language": true,
	"origin":          true,
	// 不透传 cookie：插件沙箱本来也拿不到宿主 cookie，没有必要给插件一条「让宿主
	// 带着自己的 cookie 去请求第三方」的路。
}

// PluginNetRequest 插件发起的一次代抓请求（对应 POST /api/plugins/:id/net 的 body）。
type PluginNetRequest struct {
	URL     string            `json:"url"`
	Method  string            `json:"method"`
	Headers map[string]string `json:"headers"`
	Body    string            `json:"body"`
}

// PluginNetResponse 代抓结果：只有 status + content-type + 文本 body（不回其它响应头，避免泄漏）。
type PluginNetResponse struct {
	Status  int               `json:"status"`
	Headers map[string]string `json:"headers"`
	Body    string            `json:"body"`
}

// PluginNetService 插件网络代抓服务。
//
// 「是否允许私网 / loopback」做成可注入开关（默认拒绝）：生产恒为 false；
// 单测用 httptest 本地服务器时传 WithPluginNetAllowPrivate(true) 才能打到 127.0.0.1。
type PluginNetService struct {
	registry *plugin.Registry
	// allowPrivate 是否允许抓私网 / loopback —— **仅供单测**，生产恒为 false。
	allowPrivate bool
	hosts        []string
	timeout      time.Duration
	maxBytes     int64
}

// PluginNetOption 可选装配（便于单测注入白名单 / 超时 / 大小 / 允许私网）。
type PluginNetOption func(*PluginNetService)

// WithPluginNetAllowPrivate 允许抓私网 / loopback —— **仅供单测** 用 httptest 本地服务器。
func WithPluginNetAllowPrivate(allow bool) PluginNetOption {
	return func(s *PluginNetService) { s.allowPrivate = allow }
}

// WithPluginNetHosts 覆盖主机白名单（单测把本地测试服务器域名放进来）。
func WithPluginNetHosts(hosts []string) PluginNetOption {
	return func(s *PluginNetService) { s.hosts = hosts }
}

// WithPluginNetTimeout 覆盖整体超时（单测用极短超时验兜底）。
func WithPluginNetTimeout(d time.Duration) PluginNetOption {
	return func(s *PluginNetService) { s.timeout = d }
}

// WithPluginNetMaxBytes 覆盖响应体上限（单测用极小上限验截断）。
func WithPluginNetMaxBytes(n int64) PluginNetOption {
	return func(s *PluginNetService) { s.maxBytes = n }
}

// NewPluginNetService 构造代抓服务；缺省拒绝私网、用内置白名单 / 15s 超时 / 2 MiB 上限。
func NewPluginNetService(registry *plugin.Registry, opts ...PluginNetOption) *PluginNetService {
	s := &PluginNetService{
		registry: registry,
		hosts:    defaultPluginNetHostWhitelist,
		timeout:  pluginNetTimeout,
		maxBytes: pluginNetMaxBytes,
	}
	for _, opt := range opts {
		opt(s)
	}
	return s
}

// Fetch 代抓一次：插件在不在（404）→ 开没开（409）→ 有没有 network 权限（403）
// → 解析 request（method / scheme / 白名单 / SSRF）→ 发请求（跟随≤3 次重定向，每跳重校验）
// → 只回文本类、截断到上限。
func (s *PluginNetService) Fetch(ctx context.Context, pluginID string, req PluginNetRequest) (PluginNetResponse, error) {
	// 三道门：插件在不在 → 开没开 → 有没有 network 权限。
	meta, ok := s.registry.Meta(pluginID)
	if !ok {
		return PluginNetResponse{}, ErrPluginNotFound
	}
	if !s.registry.Enabled(pluginID) {
		return PluginNetResponse{}, ErrPluginDisabled
	}
	if !plugin.DeclaresPermission(meta, plugin.PermissionNetwork) {
		return PluginNetResponse{}, ErrPluginNoNetworkPermission
	}

	method := strings.ToUpper(strings.TrimSpace(req.Method))
	if method == "" {
		method = http.MethodGet
	}
	if method != http.MethodGet && method != http.MethodPost {
		return PluginNetResponse{}, ErrInvalid
	}
	parsed, err := url.Parse(strings.TrimSpace(req.URL))
	if err != nil {
		return PluginNetResponse{}, ErrInvalid
	}
	if err := s.checkTarget(ctx, parsed); err != nil {
		return PluginNetResponse{}, err
	}

	// body 只对 POST 生效（GET 的 body 按 HTTP 语义忽略）。
	var bodyReader io.Reader
	if method == http.MethodPost && req.Body != "" {
		bodyReader = strings.NewReader(req.Body)
	}
	httpReq, err := http.NewRequest(method, parsed.String(), bodyReader)
	if err != nil {
		return PluginNetResponse{}, fmt.Errorf("%w: %v", ErrPluginNetFetchFailed, err)
	}
	// 请求头白名单：只透传允许的那几个；其余（含 Host）丢弃。
	for name, value := range req.Headers {
		lower := strings.ToLower(strings.TrimSpace(name))
		if !allowedPluginNetRequestHeaders[lower] {
			continue
		}
		httpReq.Header.Set(lower, value)
	}

	callCtx, cancel := context.WithTimeout(ctx, s.timeout)
	defer cancel()
	httpReq = httpReq.WithContext(callCtx)

	start := time.Now()
	resp, err := s.newClient().Do(httpReq)
	if err != nil {
		// 重定向 / 白名单 / SSRF 的拒绝被 http.Client 包成 url.Error，这里还原成对应哨兵保住 4xx。
		switch {
		case errors.Is(err, ErrInvalid):
			return PluginNetResponse{}, ErrInvalid
		case errors.Is(err, ErrPluginNetBlocked):
			return PluginNetResponse{}, ErrPluginNetBlocked
		case errors.Is(err, context.DeadlineExceeded), errors.Is(callCtx.Err(), context.DeadlineExceeded):
			return PluginNetResponse{}, fmt.Errorf("%w: timeout", ErrPluginNetFetchFailed)
		default:
			return PluginNetResponse{}, fmt.Errorf("%w: %v", ErrPluginNetFetchFailed, err)
		}
	}
	defer resp.Body.Close()

	contentType := resp.Header.Get("Content-Type")
	if !isTextContentType(contentType) {
		return PluginNetResponse{}, ErrPluginNetUnsupportedContentType
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, s.maxBytes))
	if err != nil {
		return PluginNetResponse{}, fmt.Errorf("%w: %v", ErrPluginNetFetchFailed, err)
	}
	// 日志：action=fetch / host / status / 耗时；不打印 cookie 等敏感头。
	logger.Info("plugin net fetch",
		"module", "service", "action", "fetch", "resource", "plugin-net",
		"plugin", pluginID, "host", parsed.Hostname(), "status", resp.StatusCode,
		"elapsed_ms", time.Since(start).Milliseconds())
	return PluginNetResponse{
		Status:  resp.StatusCode,
		Headers: map[string]string{"content-type": contentType},
		Body:    string(body),
	}, nil
}

// checkTarget 校验目标 URL：scheme 仅 http/https、host 过白名单、解析 IP 不是私网 / loopback 等。
// allowPrivate=true（仅单测）时跳过 IP 检查（但仍校验 scheme + 白名单）。
func (s *PluginNetService) checkTarget(ctx context.Context, u *url.URL) error {
	if u.Scheme != "http" && u.Scheme != "https" {
		return ErrInvalid
	}
	host := u.Hostname()
	if host == "" {
		return ErrInvalid
	}
	if !hostAllowed(host, s.hosts) {
		return ErrInvalid
	}
	if s.allowPrivate {
		return nil
	}
	// 解析目标 IP，拒绝 loopback / private / link-local / ULA / unspecified / multicast。
	if ip := net.ParseIP(host); ip != nil {
		if isBlockedIP(ip) {
			return ErrPluginNetBlocked
		}
		return nil
	}
	ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
	if err != nil {
		return fmt.Errorf("%w: resolve %s failed", ErrPluginNetFetchFailed, host)
	}
	for _, ipAddr := range ips {
		if isBlockedIP(ipAddr.IP) {
			return ErrPluginNetBlocked
		}
	}
	return nil
}

// newClient 造一个只在本次抓取用的 http.Client：最多跟 3 次重定向，每次目标重新过 checkTarget。
func (s *PluginNetService) newClient() *http.Client {
	dialer := &net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}
	return &http.Client{
		Transport: &http.Transport{
			DialContext:           dialer.DialContext,
			TLSHandshakeTimeout:   10 * time.Second,
			ResponseHeaderTimeout: s.timeout,
			ExpectContinueTimeout: time.Second,
		},
		CheckRedirect: func(next *http.Request, via []*http.Request) error {
			if len(via) >= pluginNetMaxRedirects {
				return fmt.Errorf("stopped after %d redirects", pluginNetMaxRedirects)
			}
			// 每次重定向目标重新做白名单 + SSRF 校验（防「先给公网、再 302 到内网」）。
			return s.checkTarget(next.Context(), next.URL)
		},
	}
}

// hostAllowed 主机后缀白名单：host == suffix 或 host 以 "."+suffix 结尾。
// 大小写不敏感；末尾的点先剥掉（FQDN 写法）。
func hostAllowed(host string, suffixes []string) bool {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	for _, suffix := range suffixes {
		suffix = strings.ToLower(strings.TrimSuffix(suffix, "."))
		if suffix == "" {
			continue
		}
		if host == suffix || strings.HasSuffix(host, "."+suffix) {
			return true
		}
	}
	return false
}

// isBlockedIP SSRF 判定：loopback / private（含 ULA）/ link-local / unspecified / multicast 全部拒。
func isBlockedIP(ip net.IP) bool {
	return ip.IsLoopback() ||
		ip.IsPrivate() ||
		ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() ||
		ip.IsUnspecified() ||
		ip.IsMulticast()
}

// isTextContentType 只回文本类（content-type 含 json / text / javascript）的 body。
func isTextContentType(contentType string) bool {
	ct := strings.ToLower(contentType)
	return strings.Contains(ct, "json") ||
		strings.Contains(ct, "text") ||
		strings.Contains(ct, "javascript")
}
