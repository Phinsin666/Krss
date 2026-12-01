# 代理作用域（不依赖订阅的出网规则）设计稿

> 状态：待拍板 · 未实现 · 与「视频视图四项」批次无关，单独排期。

## 1. 要解决什么

现在代理只按「订阅 → 文件夹父级链 → 全局」解析。没有订阅上下文的调用（主题仓库、插件市场、VS Code、视频分片/图片）只能吃全局档，无法单独指定直连/代理。

## 2. 解析优先级（统一一套）

1. 调用方显式指定（插件 manifest 声明 / 单次请求参数）
2. 域名规则（新增 `proxy_rules`）
3. 订阅 → 文件夹父级链
4. 全局

显式 `direct` / `proxy` 直接决定，不再进入智能档；`smart` 才使用「先直连、不通代理 + 域记忆」。

## 3. 数据模型

```sql
CREATE TABLE proxy_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pattern TEXT NOT NULL,        -- 精确主机或后缀，例如 api.example.com / .example.com
  mode TEXT NOT NULL,           -- 'direct' | 'proxy' | 'smart'
  proxy_config TEXT,            -- 可选，指定节点；空 = 用全局节点
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0, -- 同域多条时先匹配者优先
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_proxy_rules_pattern ON proxy_rules(pattern);
```

匹配规则：先精确主机，再按 pattern 长度降序做后缀匹配（`.example.com` 不含自身，`example.com` 含子域的设计需在实现时钉死并写测试）。

## 4. 网络层

- 新增 `pkg/network` 的「按请求路由」RoundTripper：`RouteTransport`，每次 `RoundTrip` 用 `req.URL.Hostname()` 调 `RouteResolver.Resolve(ctx, host, feedID)`，再按结果取/复用对应 transport（direct / proxy / smart）。
- `ClientFactory` 新增 `NewHTTPClientForRoute(ctx, feedID, timeout)`；媒体档 `NewMediaHTTPClientForRoute`（长连接 + 首字节超时 + Range 透传保持不变）。
- `ProxyService.FetchMedia*` 改用媒体路由客户端；`PluginNetService.clientFor` 改用路由客户端；`BilibiliPlayService` 可保持按订阅（或也改用路由，规则优先级更高）。
- 现有 `NewHTTPClientForFeed` / `NewHTTPClientGlobal` 保留，作为无路由需求时的兼容入口。

## 5. 插件声明

插件 manifest 增加可选：

```json
{ "network": { "proxy": "inherit" } }   // inherit | direct | proxy | smart
```

`inherit`（默认）→ 域名规则 → 全局。服务端忽略未知值并按 `inherit` 处理；插件不能指定节点地址，只能选模式。

## 6. 接口

- `GET/POST/PUT/DELETE /api/settings/proxy-rules`（登录态，与设置同权限）
- 规则变更后无需重启：解析器每请求现读（与现有代理解析一致），并清理 transport 缓存。

## 7. 前端

网络设置页新增「代理规则」区块：列表（域名 / 模式 / 是否启用 / 排序）、新增编辑弹窗、删除、启用开关；i18n 中英同步。

## 8. 分阶段

- A：后端表 + 解析器 + RouteTransport + 媒体/插件接入（先 API/curl 实测）
- B：设置页 UI + 导入导出
- C：插件 manifest 声明 + 文档

## 9. 风险

- 改动所有出网链路，回归面大：需要覆盖 feed 抓取、playurl、插件代抓、媒体 Range/206、重定向、SSRF 白名单。
- 域名匹配边界（是否含子域、端口、IPv6）必须先用测试钉死。
- transport 缓存 key 需包含 mode + 代理地址，避免换规则后复用旧连接。

## 10. 待拍板

- 域名规则与订阅设置冲突时，谁优先？（本稿：域名规则优先）
- 是否允许规则指定独立代理节点（本稿：允许，复用现有 ProxyOverrideConfig）。
- 规则数量上限与匹配复杂度（建议 ≤200 条、后缀匹配）。
