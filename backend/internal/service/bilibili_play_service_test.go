package service_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"

	"krss/backend/internal/service"
	"krss/backend/pkg/network"
)

func TestExtractBVID(t *testing.T) {
	require.Equal(t, "BV1GJ411x7h7", service.ExtractBVID("https://www.bilibili.com/video/BV1GJ411x7h7/?spm=1"))
	require.Equal(t, "BV1Xf1xzoEiG", service.ExtractBVID("https://player.bilibili.com/player.html?bvid=BV1Xf1xzoEiG&p=1"))
	require.Equal(t, "", service.ExtractBVID("https://example.com/video/1"))
}

func TestBilibiliPlayResolve_WithSavedCookie(t *testing.T) {
	var gotCookie string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/x/web-interface/view":
			require.Equal(t, "BV1GJ411x7h7", r.URL.Query().Get("bvid"))
			require.Equal(t, "SESSDATA=abc", r.Header.Get("Cookie"))
			gotCookie = r.Header.Get("Cookie")
			_, _ = w.Write([]byte(`{"code":0,"data":{"cid":137649199}}`))
		case "/x/player/playurl":
			require.Equal(t, "137649199", r.URL.Query().Get("cid"))
			require.Equal(t, "112", r.URL.Query().Get("qn"))
			_ = json.NewEncoder(w).Encode(map[string]any{
				"code": 0,
				"data": map[string]any{
					"quality":            80,
					"accept_quality":     []int{80, 64, 32},
					"accept_description": []string{"1080P 高清", "720P 高清", "480P 清晰"},
					"durl":               []map[string]any{{"url": "https://cdn.example.com/v.mp4"}},
				},
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	settings := newSettingsRepoStub()
	require.NoError(t, settings.Set(context.Background(), "plugin.bilicomments.bili_cookie", "SESSDATA=abc"))

	svc := service.NewBilibiliPlayService(settings, network.NewClientFactoryForTest(server.Client())).WithAPIBase(server.URL)
	result, err := svc.Resolve(context.Background(), 7, "https://www.bilibili.com/video/BV1GJ411x7h7/", 112)
	require.NoError(t, err)
	require.Equal(t, "https://cdn.example.com/v.mp4", result.URL)
	require.Equal(t, 80, result.Quality)
	require.Equal(t, "1080P 高清", result.QualityLabel)
	require.Equal(t, []service.BilibiliQualityOption{{QN: 80, Label: "1080P 高清"}, {QN: 64, Label: "720P 高清"}, {QN: 32, Label: "480P 清晰"}}, result.Options)
	require.Equal(t, int64(137649199), result.CID)
	require.True(t, result.CookieUsed)
	require.Equal(t, "SESSDATA=abc", gotCookie)
}

func TestBilibiliPlayResolve_BadURL(t *testing.T) {
	svc := service.NewBilibiliPlayService(newSettingsRepoStub(), nil)
	_, err := svc.Resolve(context.Background(), 0, "https://example.com/nope", 0)
	require.ErrorIs(t, err, service.ErrBilibiliBadURL)
}
