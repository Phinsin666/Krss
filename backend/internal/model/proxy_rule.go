package model

import "time"

// 域名级代理规则（代理作用域 · 迁移 45）。
//
// 与「按来源（订阅/文件夹）覆盖」互补：规则不依赖某个订阅，按**请求目标域名**生效，
// 所以媒体下发、插件代抓、主题仓库、MCP 这些「没有 feedID」的出网路径也能被覆盖。
//
// pattern 两种写法：
//   - "api.example.com"  → 只匹配这个主机名（精确）
//   - "*.example.com"    → 匹配 example.com 及其所有子域（含本身）
//
// mode："direct"（直连）/ "proxy"（走代理，config 为空则用全局那套）/ "smart"（先直连不通再代理）。
type ProxyRule struct {
	ID        int64                `json:"id"`
	Pattern   string               `json:"pattern"`
	Mode      string               `json:"mode"`
	Config    *ProxyOverrideConfig `json:"config,omitempty"`
	Enabled   bool                 `json:"enabled"`
	SortOrder int64                `json:"sortOrder"`
	CreatedAt time.Time            `json:"createdAt"`
	UpdatedAt time.Time            `json:"updatedAt"`
}

const (
	ProxyRuleModeDirect = "direct"
	ProxyRuleModeProxy  = "proxy"
	ProxyRuleModeSmart  = "smart"
)
