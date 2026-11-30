package service

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/skip2/go-qrcode"

	"krss/backend/pkg/network"
)

// BilibiliLoginService 用 B 站网页端扫码登录换取 Cookie。
//
// 只做二维码（web qrcode）这一条：短信/密码登录需要极验验证码，服务端很难稳；
// 二维码登录只需用户用 B 站 App 扫一下，成功后返回 SESSDATA/bili_jct 等 Cookie，
// 由前端保存到评论插件设置（plugin.bilicomments.bili_cookie），评论与播放器共用。
type BilibiliLoginService struct {
	client       *network.ClientFactory
	passportBase string
}

func NewBilibiliLoginService(client *network.ClientFactory) *BilibiliLoginService {
	return &BilibiliLoginService{client: client, passportBase: "https://passport.bilibili.com"}
}

// WithPassportBase 只给单测用。
func (s *BilibiliLoginService) WithPassportBase(base string) *BilibiliLoginService {
	s.passportBase = strings.TrimRight(base, "/")
	return s
}

var (
	ErrBilibiliLoginFailed = errors.New("bilibili login service failed")
	ErrBilibiliQRExpired   = errors.New("bilibili qrcode expired")
)

type BilibiliLoginQRCode struct {
	URL   string `json:"url"`
	Key   string `json:"qrcodeKey"`
	Image string `json:"image"`
}

type BilibiliLoginStatus struct {
	Status  string `json:"status"` // not_scanned | scanned | success | expired
	Cookie  string `json:"cookie,omitempty"`
	Message string `json:"message,omitempty"`
}

func (s *BilibiliLoginService) clientFor(ctx context.Context) *http.Client {
	if s.client != nil {
		return s.client.NewHTTPClientForFeed(ctx, 0, 15*time.Second)
	}
	return &http.Client{Timeout: 15 * time.Second}
}

func (s *BilibiliLoginService) getJSON(ctx context.Context, endpoint string, out interface{}) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36")
	req.Header.Set("Referer", "https://www.bilibili.com/")
	req.Header.Set("Accept", "application/json, text/plain, */*")
	resp, err := s.clientFor(ctx).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("bilibili login http status %d", resp.StatusCode)
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return err
	}
	return nil
}

// CreateQRCode 生成 web 端登录二维码（PNG data URL）。
func (s *BilibiliLoginService) CreateQRCode(ctx context.Context) (*BilibiliLoginQRCode, error) {
	var payload struct {
		Code int `json:"code"`
		Data struct {
			URL       string `json:"url"`
			QRCodeKey string `json:"qrcode_key"`
		} `json:"data"`
	}
	endpoint := s.passportBase + "/x/passport-login/web/qrcode/generate?source=main-fe-header"
	if err := s.getJSON(ctx, endpoint, &payload); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrBilibiliLoginFailed, err)
	}
	if payload.Code != 0 || payload.Data.URL == "" || payload.Data.QRCodeKey == "" {
		return nil, fmt.Errorf("%w: code=%d", ErrBilibiliLoginFailed, payload.Code)
	}
	png, err := qrcode.Encode(payload.Data.URL, qrcode.Medium, 320)
	if err != nil {
		return nil, fmt.Errorf("%w: qr encode: %v", ErrBilibiliLoginFailed, err)
	}
	return &BilibiliLoginQRCode{
		URL:   payload.Data.URL,
		Key:   payload.Data.QRCodeKey,
		Image: "data:image/png;base64," + base64.StdEncoding.EncodeToString(png),
	}, nil
}

// PollQRCode 轮询扫码状态；成功时把登录 URL 里的 Cookie 拼成请求头格式返回。
func (s *BilibiliLoginService) PollQRCode(ctx context.Context, key string) (*BilibiliLoginStatus, error) {
	key = strings.TrimSpace(key)
	if key == "" {
		return nil, fmt.Errorf("%w: empty qrcode key", ErrBilibiliLoginFailed)
	}
	var payload struct {
		Code int `json:"code"`
		Data struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
			URL     string `json:"url"`
		} `json:"data"`
	}
	endpoint := s.passportBase + "/x/passport-login/web/qrcode/poll?qrcode_key=" + url.QueryEscape(key) + "&source=main-fe-header"
	if err := s.getJSON(ctx, endpoint, &payload); err != nil {
		return nil, fmt.Errorf("%w: %v", ErrBilibiliLoginFailed, err)
	}
	if payload.Code != 0 {
		return nil, fmt.Errorf("%w: code=%d", ErrBilibiliLoginFailed, payload.Code)
	}
	switch payload.Data.Code {
	case 0:
		cookie := cookieFromLoginURL(payload.Data.URL)
		if cookie == "" {
			return nil, fmt.Errorf("%w: login succeeded but no cookie", ErrBilibiliLoginFailed)
		}
		return &BilibiliLoginStatus{Status: "success", Cookie: cookie}, nil
	case 86090:
		return &BilibiliLoginStatus{Status: "scanned"}, nil
	case 86038:
		return &BilibiliLoginStatus{Status: "expired", Message: payload.Data.Message}, nil
	case 86101:
		return &BilibiliLoginStatus{Status: "not_scanned"}, nil
	default:
		return &BilibiliLoginStatus{Status: "not_scanned", Message: payload.Data.Message}, nil
	}
}

func cookieFromLoginURL(raw string) string {
	parsed, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	query := parsed.Query()
	keys := []string{"SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5", "sid"}
	parts := make([]string, 0, len(keys))
	for _, key := range keys {
		if value := query.Get(key); value != "" {
			parts = append(parts, key+"="+value)
		}
	}
	return strings.Join(parts, "; ")
}
