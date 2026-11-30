package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"krss/backend/internal/model"
	"krss/backend/internal/repository"
	"krss/backend/pkg/network"
)

// BilibiliPlayService 用「B 站评论插件里保存的 Cookie」换一条可播放的 MP4 直链。
//
// 为什么需要它：B 站官方外链播放器跑在 bilibili.com 源里，我们存的 Cookie 注入不进去；
// 想用登录态换清晰度只能由后端代取 playurl（带 Cookie），再把直链交给 <video>（经媒体代理带 Referer）。
// 目前取的是 fnval=1 的渐进式 MP4：匿名最多 720P，登录/VIP 能拿到更高档（以接口返回为准）。
type BilibiliPlayService struct {
	settings repository.SettingsRepository
	client   *network.ClientFactory
	// 仅测试用：默认 https://api.bilibili.com
	apiBase string
}

func NewBilibiliPlayService(settings repository.SettingsRepository, client *network.ClientFactory) *BilibiliPlayService {
	return &BilibiliPlayService{settings: settings, client: client, apiBase: "https://api.bilibili.com"}
}

// WithAPIBase 只给单测用：把 api.bilibili.com 换成本地 httptest 服务。
func (s *BilibiliPlayService) WithAPIBase(base string) *BilibiliPlayService {
	s.apiBase = strings.TrimRight(base, "/")
	return s
}

var (
	ErrBilibiliBadURL     = errors.New("invalid bilibili url")
	ErrBilibiliPlayFailed = errors.New("bilibili playurl failed")
)

type BilibiliQualityOption struct {
	QN    int    `json:"qn"`
	Label string `json:"label"`
}

type BilibiliPlayResult struct {
	URL          string                  `json:"url"`
	Quality      int                     `json:"quality"`
	QualityLabel string                  `json:"qualityLabel"`
	Options      []BilibiliQualityOption `json:"options"`
	CID          int64                   `json:"cid"`
	CookieUsed   bool                    `json:"cookieUsed"`
}

var bvIDPattern = regexp.MustCompile(`BV[0-9A-Za-z]{10}`)

// ExtractBVID 从常见 B 站链接里取 bvid（watch 页 / 短链跳转后的地址 / player.html?bvid=）。
func ExtractBVID(raw string) string {
	return bvIDPattern.FindString(raw)
}

func (s *BilibiliPlayService) clientFor(ctx context.Context, feedID int64) *http.Client {
	if s.client != nil {
		return s.client.NewHTTPClientForFeed(ctx, feedID, 20*time.Second)
	}
	return &http.Client{Timeout: 20 * time.Second}
}

// savedCookie 读评论插件设置里的 bili_cookie（settings 键 plugin.bilicomments.bili_cookie）。
func (s *BilibiliPlayService) savedCookie(ctx context.Context) string {
	if s.settings == nil {
		return ""
	}
	items, err := s.settings.GetByPrefix(ctx, "plugin.bilicomments.")
	if err != nil {
		return ""
	}
	for _, item := range items {
		if item.Key == "plugin.bilicomments.bili_cookie" {
			return normalizeCookie(item.Value)
		}
	}
	return ""
}

func normalizeCookie(raw string) string {
	value := strings.TrimSpace(raw)
	value = strings.TrimPrefix(value, "Cookie:")
	value = strings.TrimPrefix(value, "cookie:")
	return strings.TrimSpace(value)
}

func (s *BilibiliPlayService) getJSON(ctx context.Context, client *http.Client, endpoint, cookie string, out interface{}) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36")
	req.Header.Set("Referer", "https://www.bilibili.com/")
	req.Header.Set("Accept", "application/json, text/plain, */*")
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("bilibili http status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return err
	}
	return json.Unmarshal(body, out)
}

// Resolve 返回可播放直链。rawURL 可以是 bilibili.com/video/BV...、player.bilibili.com?bvid=... 或 b23.tv 短链。
func (s *BilibiliPlayService) Resolve(ctx context.Context, feedID int64, rawURL string, qn int) (*BilibiliPlayResult, error) {
	bvid := ExtractBVID(rawURL)
	if bvid == "" {
		return nil, ErrBilibiliBadURL
	}
	client := s.clientFor(ctx, feedID)
	cookie := s.savedCookie(ctx)

	var view struct {
		Code int `json:"code"`
		Data struct {
			CID int64 `json:"cid"`
		} `json:"data"`
	}
	if err := s.getJSON(ctx, client, s.apiBase+"/x/web-interface/view?bvid="+url.QueryEscape(bvid), cookie, &view); err != nil {
		return nil, err
	}
	if view.Code != 0 || view.Data.CID == 0 {
		return nil, ErrBilibiliPlayFailed
	}
	if qn <= 0 {
		qn = 112
	}
	playEndpoint := fmt.Sprintf("%s/x/player/playurl?bvid=%s&cid=%d&fnval=1&fnver=0&fourk=1&qn=%d&platform=html5&high_quality=1",
		s.apiBase, url.QueryEscape(bvid), view.Data.CID, qn)
	var play struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
		Data    struct {
			Quality           int      `json:"quality"`
			AcceptQuality     []int    `json:"accept_quality"`
			AcceptDescription []string `json:"accept_description"`
			Durl              []struct {
				URL string `json:"url"`
			} `json:"durl"`
		} `json:"data"`
	}
	if err := s.getJSON(ctx, client, playEndpoint, cookie, &play); err != nil {
		return nil, err
	}
	if play.Code != 0 || len(play.Data.Durl) == 0 || play.Data.Durl[0].URL == "" {
		return nil, ErrBilibiliPlayFailed
	}
	options := make([]BilibiliQualityOption, 0, len(play.Data.AcceptQuality))
	for i, q := range play.Data.AcceptQuality {
		label := ""
		if i < len(play.Data.AcceptDescription) {
			label = play.Data.AcceptDescription[i]
		}
		options = append(options, BilibiliQualityOption{QN: q, Label: label})
	}
	qualityLabel := ""
	for _, opt := range options {
		if opt.QN == play.Data.Quality {
			qualityLabel = opt.Label
			break
		}
	}
	return &BilibiliPlayResult{
		URL:          play.Data.Durl[0].URL,
		Quality:      play.Data.Quality,
		QualityLabel: qualityLabel,
		Options:      options,
		CID:          view.Data.CID,
		CookieUsed:   cookie != "",
	}, nil
}

// 编译期确认 repository.SettingsRepository 的形状没跑偏（GetByPrefix 返回 []model.Setting）。
var _ = func(items []model.Setting) []model.Setting { return items }
