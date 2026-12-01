package plugin

import (
	"context"
	"net/url"
)

// ReadabilityExtractor 是可选扩展点：为特定站点提供比 go-readability 更准的正文抽取。
//
// 它不是 Plugin 接口的一部分——插件按需实现它，宿主通过 *Registry.ReadabilityExtractors()
// 收集所有「已启用且实现了该接口」的插件。宿主先问插件：MatchReadability 命中且 ExtractReadable
// 返回非空片段时直接采用；不命中 / 返回空串 / 报错都回退到 go-readability，阅读体验不受影响。
type ReadabilityExtractor interface {
	ID() string
	// MatchReadability 判断这份原文 URL 是否由本插件接手（例如只看 mp.weixin.qq.com）。
	MatchReadability(u *url.URL) bool
	// ExtractReadable 从已抓取的网页 body 抽出正文 HTML 片段。
	// 返回空串 = 不认这页（交给下一家/回退通用抽取）；error = 本次抽取失败（宿主记日志并回退）。
	ExtractReadable(ctx context.Context, u *url.URL, body []byte) (string, error)
}

// NamedReadabilityExtractor 把扩展点与所属插件 id 绑在一起，便于宿主记录日志/排障。
type NamedReadabilityExtractor struct {
	PluginID  string
	Extractor ReadabilityExtractor
}
