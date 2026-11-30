package service_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"

	"krss/backend/internal/service"
)

func TestBilibiliLoginQRCodeAndPoll(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("/x/passport-login/web/qrcode/generate", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"code": 0,
			"data": map[string]any{
				"url":        "https://account.bilibili.com/h5/account-h5/auth/scan-web?qrcode_key=key-1",
				"qrcode_key": "key-1",
			},
		})
	})
	mux.HandleFunc("/x/passport-login/web/qrcode/poll", func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "key-1", r.URL.Query().Get("qrcode_key"))
		_ = json.NewEncoder(w).Encode(map[string]any{
			"code": 0,
			"data": map[string]any{
				"code": 0,
				"url":  "https://www.bilibili.com/?SESSDATA=sess%2C1%2Cabc&bili_jct=jct123&DedeUserID=42&DedeUserID__ckMd5=md5&sid=sid1",
			},
		})
	})
	server := httptest.NewServer(mux)
	defer server.Close()

	svc := service.NewBilibiliLoginService(nil).WithPassportBase(server.URL)
	qr, err := svc.CreateQRCode(context.Background())
	require.NoError(t, err)
	require.Equal(t, "key-1", qr.Key)
	require.Contains(t, qr.Image, "data:image/png;base64,")

	status, err := svc.PollQRCode(context.Background(), "key-1")
	require.NoError(t, err)
	require.Equal(t, "success", status.Status)
	require.Equal(t, "SESSDATA=sess,1,abc; bili_jct=jct123; DedeUserID=42; DedeUserID__ckMd5=md5; sid=sid1", status.Cookie)
}

func TestBilibiliLoginPollExpired(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"code": 0,
			"data": map[string]any{"code": 86038, "message": "二维码已过期"},
		})
	}))
	defer server.Close()

	svc := service.NewBilibiliLoginService(nil).WithPassportBase(server.URL)
	status, err := svc.PollQRCode(context.Background(), "key-1")
	require.NoError(t, err)
	require.Equal(t, "expired", status.Status)
}
