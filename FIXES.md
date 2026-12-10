# 故障排查与修复记录

排查时间：2026-11-23
排查对象：本机 HGhub（`%APPDATA%\com.hghub.player\hpp`）已安装的 43 个插件
排查方式：用 HPP 1.0 宿主 API 的本地复刻（`hg.http` / `hg.html` / `hg.crypto` / `hg.storage` + 系统代理 127.0.0.1:7890）
逐个真实调用 `home` / `catalog` / `search` / `media.getDetail` / `media.resolvePlayback`，
再对返回的封面与播放地址做实际取流探测。下表结论全部来自复测，不是推测。

---

## 0. 两个全局性主因

### 0.1 本地插件版本落后，自动更新被跳过

`updates.json` 里 43 个插件的检查状态全部是 `status: "skipped"`，而本地副本比上游旧 6 个：

| 插件 | 本地 | 上游 | 上游修掉的问题 |
| --- | --- | --- | --- |
| appmovie.source | 1.0.0 | 1.0.2 | 封面取不到（缩略图全空） |
| bfzy.source | 1.0.0 | 1.0.4 | 取流失败不换分发域名 |
| chengguo.source | 1.0.0 | 1.0.2 | 封面加密图床不切明文镜像 |
| jisu.source | 1.0.0 | 1.0.1 | 频道与短剧入口 |
| juzong.source | 1.0.0 | 1.0.1 | 无封面条目未过滤 |
| netflixgc.source | 1.0.0 | 1.0.1 | 封面走百度图片代理 |

本仓库已直接收录上游最新版本，并用自家订阅地址取代原来的 3 个上游订阅即可解决这一类问题。

### 0.2 站点域名迁移 / WAF 升级

`4kmp.com → 4k-av.com`、`avtoday.io/ → /catalog`、`hdmoli.pro → hdmoli.com` 等；
hanime、hkdoll、saohuo、xiaohys、anfuns、jdys、jpyy 等站点上了 Cloudflare / JS 挑战 / 地区限制，
这些不是插件代码能绕过的（HPP 协议不提供页面脚本执行）。

---

## 1. 已在插件内修复

| 插件 | 版本 | 症状 | 根因 | 修复 |
| --- | --- | --- | --- | --- |
| 4kav | 1.0.1 → 1.0.2 | 缩略图全空；搜索报错 | 站点已 301 到 `4k-av.com`，但插件 Referer 仍是 `4kmp.com`，图片域名校验 Referer 返回 403；搜索入口已从 `/s?q=` 改为 `/en/s?u=` | `SITE`、`defaultHeaders.Referer` 改为 `4k-av.com`，搜索改 `/en/s?u=`，`linkDomains` 补充新域名 |
| apple | 1.0.1 → 1.0.2 | 首页/分类/搜索全报错（HTTP 400） | 上游 `c.xpgtv.net` 已强制 HTTPS，插件仍用 `http://`，返回 `400 The plain HTTP request was sent to HTTPS port` | `SITE` 改为 `https://c.xpgtv.net` |
| hdmoli | 1.0.1 → 1.0.2 | 缩略图全空（120/120 无封面） | 站点改版：封面从 `<a data-original>` 移到子节点 `<img class="vod-poster" src>`，插件只读 `<a>` 属性 | 封面回退链增加子节点 `img` 的 `data-original/data-src/src`；域名改 `www.hdmoli.com`。站点已改为网盘资源站，在线分集本身已不存在 |
| avtoday | 1.0.1 → 1.0.2 | 首页 404 | 站点根路径已 404，首页内容在 `/catalog` | `home.getSections` 改请求 `/catalog` |

### 复测结果（同一套探测）

| 插件 | 修复前 | 修复后 |
| --- | --- | --- |
| 4kav | 封面 4/4 全 403；搜索 403 | 106/106 封面 206；搜索 10 条 |
| apple | 首页/分类/搜索全 400 | 首页 60 条、分类 20、搜索 20 |
| hdmoli | 120 条 0 封面 | 40/40 封面 206；分类 20/20 |
| avtoday | 首页 0 条 | 首页 16 条 / 15 封面 |
| appmovie.source | 119 条 0 封面（本地 1.0.0） | 119/119 封面（上游 1.0.2） |

---

## 2. 站点侧故障（插件内改不动的）

复测证据（HTTP 状态与响应特征）：

| 插件 | 证据 | 结论 |
| --- | --- | --- |
| hanime | `hanime1.me` → Cloudflare `Attention Required` 403 | 站点风控，需人机验证 |
| hkdoll | `hongkongdollvideo.com` → `Edge IP Restricted` 403 | 地区/IP 限制 |
| saohuo | `shdy2.com` → 522 | Cloudflare 源站离线 |
| tiantian | `op.ysdqjs.cn` → 502 | 上游接口挂了 |
| kxyy.source | `www.kxyy1.cc` 及镜像 → 404（宝塔 404 页） | 域名已停用 |
| local.kxyy | 同上 | 域名已停用 |
| zhuiying.source | 6 个镜像全部 404 | 域名已停用 |
| anfuns | `/map.html` → 484 字节 JS `Loading...` 挑战页 | 站侧风控 |
| jdys | 首页 → 484 字节 JS 挑战页 | 站侧风控 |
| xiaohys | `/index.php/api/vod` → JS 挑战页；搜索 401 | 站侧风控 |
| jpyy | API → `/GE/CC/VALIDATOR?key=...` 403 | JS 验证器 |
| aowu | `www.aowu.tv/index.php/ds_api/vod` → ECONNRESET | TLS 被重置 |
| wwgz | `api.nmvod.me:520/player/` → ECONNRESET | 解析接口不可用 |
| hjkk | `hanjukankan.com` 请求超时（混淆路径） | 站点不可达 |
| duanjutt | 首页 200 但响应体 0 字节 | 站点空响应 |
| dhvideo.source | `dhvideo.cc` → 429 人机校验 | WAF 限速（插件已带 `attack_key` 重试） |
| xhamster | 页面正常，取流连接失败（0） | 播放地址需要站点侧会话 |
| local.dapian | 详情正常，播放页解析出「播放地址无效」 | 播放页加密变量已变 |
| local.kanmovie | 15/48 条有封面 | 上游部分条目本身无图 |
| appmovie.source | 1/4 封面所在 `shandianpic.vip` 连不通 | 死图床 |
| tangxin.vlog | `catalog.list` 收到父分类 `authors` | 非缺陷：宿主只会用子分类调用 |

---

## 3. 复测脚本

排查与复测使用 HPP 宿主 API 的最小复刻（Node 24 + cheerio + undici，走系统代理），
对每个插件依次执行：`import` → `factory` → `home` → `catalog` → `search` → `getDetail` →
`resolvePlayback`，再对封面与播放地址做 `Range: bytes=0-1023` 实际取流。
判定规则：

- `HOME_ERROR` / `CATALOG_ERROR` / `SEARCH_ERROR` / `DETAIL_ERROR` / `PLAYBACK_ERROR`：该入口抛错
- `NO_COVERS_AT_ALL`：条目有封面字段但全为空
- `COVER_UNREACHABLE`：封面 URL 实际取不到图（4xx/5xx/连接失败）
- `STREAM_UNREACHABLE`：播放地址实际取不到流

---

## 4. 维护方式

```bash
# 改完插件后（必须同时提升 meta.version）
node scripts/gen-manifest.mjs   # 从 plugins/*.js 的 meta 重新生成 manifest.json
git add -A && git commit -m "fix(插件ID): 说明" && git push
```

HGhub 里刷新订阅即可看到新版本。

---

## 5. 第二轮：按规范继续修复（含域名溯源）

依据 HPP 规范 [04 §9](https://github.com/Minireel/HGhub/blob/main/docs/plugin-protocol/04-host-api.md)
「需要执行页面脚本才能取得的数据，由插件自行还原其算法」，对每个报错站点逐个逆向。

### 5.1 新增修复

| 插件 | 版本 | 根因 | 修复与复测 |
| --- | --- | --- | --- |
| local.dapian（大片网） | 0.1.0 → 0.1.1 | `player_aaaa.encrypt=2` 的地址是 **base64(URL 编码)** 一层：`JTY4JTc0…` → base64 → `%68%74%74%70…` → URL 解码 → `https://vv.jisuzyv.com/play/e5yAKrxe/index.m3u8`。旧实现解完 base64 又把结果当 base64 解，拿到乱码后报「播放地址无效」 | `decodeUrl` 改为「base64 一次 + 校验前缀 + 逐层 decodeURIComponent」，复测插件全流程 ok |
| dhvideo.source（豆花电影网） | 1.0.0 → 1.0.1 | PoW 页要求 `sha1(hash+i)===target`，实测 i=24414 / 34799 均可解；但服务端在**首次成功**后才下发 `sion_id` Cookie，之后每个频道页都要带它。插件只重试 3 次，赶不上这个 cookie 往返 | 重试次数 3 → 5，并保留每次用最新挑战页求解；实测 `dianying.html?attack_key=<i>` 返回 200（109 KB 真实列表） |

### 5.2 域名溯源结论（实测证据）

对「站点不存在」逐个溯源，结论是有两类，不能一概当域名失效：

**A 类：域名被停放/劫持（插件无法修复）**

这些站点的人机校验页最终跳转是 `http://ww<随机>.域名/?tkn=…` 形式，属于域名停放页：

| 站点 | 证据 |
| --- | --- |
| anfuns（anfuns.org） | `/map.html` 返回 MacCMS `ch=1&js=<JWT>&sid=…` 二次跳转页；带 token 与 sid Cookie 重放后 **302 → `http://ww547.anfuns.org/?tkn=…`**（停放页），根路径 401 `Forbidden` |
| jdys（jdys.art） | 同上流程 → **302 → `http://ww19.jdys.art`**，落地页为 GDPR/广告停放模板 |
| xiaohys（xiaohys.com） | 同上流程 → **302 → `http://ww547.xiaohys.com/?tkn=…`**；直连时 400。`anfunsapp.cn` 只是 App 下载页（夸克网盘），不是站点 |

**B 类：域名仍然有效，是出口线路被站点拒绝**

| 站点 | 证据 |
| --- | --- |
| kxyy.source / local.kxyy（开心影院） | 官方发布页 `kxyy.app`（标题「开心影院 - 官方最新网址发布页」）当前仍指向 `kxyy1.cc`；`www.kxyy1.cc` 全路径返回 726 字节宝塔 404 页 |
| zhuiying.source（追影） | 6 个镜像（zhuiying1/2/3.cc 与 .com）全部同一张 726 字节宝塔 404 页 |

判定：这类国内站点对境外出口 IP 会直接吐 404/401（宝塔默认页）。HGhub 走系统代理时同样受 Clash 规则影响，
所以「换节点」比「换域名」更可能是解药：

```
# FlClash / Clash 规则里为这些域名指定直连（或国内节点）
DOMAIN-SUFFIX,kxyy1.cc,DIRECT
DOMAIN-SUFFIX,zhuiying1.cc,DIRECT
DOMAIN-SUFFIX,zhuiying2.cc,DIRECT
DOMAIN-SUFFIX,zhuiying3.cc,DIRECT
DOMAIN-SUFFIX,zhuiying1.com,DIRECT
DOMAIN-SUFFIX,zhuiying2.com,DIRECT
DOMAIN-SUFFIX,zhuiying3.com,DIRECT
```

**C 类：服务端自身故障或强风控（时间敏感，非代码问题）**

- `shdy2.com` → 522（Cloudflare 回源失败，源站离线）
- `op.ysdqjs.cn` → 502（接口挂了）
- `hanjukankan.com` → 请求超时
- `aowu.tv` → TLS ECONNRESET
- `hongkongdollvideo.com` → Cloudflare `Edge IP Restricted`（地区限制）
- `duanjutt.tv` → 200 但响应体 0 字节
- `dhvideo.cc` → 短时间大量请求后整站 429（需冷却，插件已带 40 秒 retryAfterSec）

### 5.3 复测方式

探测用的是按 HPP 规范自行实现的宿主模拟器（Node 24 + cheerio + undici，走系统代理）：
对每个插件依次调用 `home` → `catalog` → `search` → `getDetail` → `resolvePlayback`，
再对封面与播放地址发 `Range: bytes=0-1023` 实际取流。该工具仅本地使用，未随仓库发布。

---

## 6. 新增插件：香蕉短剧（`xj8`）

用户提供 `xj8.ai`，按 `huangguo`（黄果短剧）的写法实现，版本 `0.1.0`。

### 6.1 站点结构（实测）

| 层 | 地址 | 说明 |
| --- | --- | --- |
| 回家页 | `https://xj8.ai/` → `https://jn34.com/` | 落地页读 `/assets/home-config.js`，其中 `window.XJ_HOME.domains` 是当前可用应用域 |
| 应用域 | `xjai6.com` / `xjai7.com` / `xjai8.com` / `xjai9.com` / `26nj2.com` … | Next.js 前端，详情路由 `/dramas/<uuid>`，分集 `/dramas/<uuid>/episodes/<n>` |
| 接口 | `https://aimedia-api.1ybox.com` | 前端 JS 里硬编码，不随镜像变化 |
| 图床 | `https://mediacms.frqfwn.cn` | 封面直出，无防盗链（带 Referer 即可） |

### 6.2 用到的接口

| 接口 | 用途 |
| --- | --- |
| `GET /api/home/hot` | 首页热播（32 条） |
| `GET /api/discover` | `ranks.hot` / `ranks.fresh` 榜单 |
| `GET /api/categories` | 26 个分类 + drama_count |
| `GET /api/theater?category=&cursor=` | 分类列表，`next_cursor` 游标分页，总数 6626 |
| `GET /api/search?q=&cursor=` | 搜索，游标分页 |
| `GET /api/dramas/<id>` | 详情（标题、简介、封面、标签、集数、计费类型） |
| `GET /api/dramas/<id>/episodes` | 分集（`id`、`episode_number`、`duration_seconds`、`commerce.can_play`） |
| `POST /api/guest-sessions {device_id}` | 游客会话 → `access_token`（Bearer） |
| `POST /api/playback/sessions {episode_id}` | 播放会话 → `media.manifest_url`（direct_hls）+ `expires_at` |
| `POST /api/v1/playback/trial/sessions {episode_id}` | 试看会话；金币集返回 403 `PAYMENT_REQUIRED` |

### 6.3 实现要点

- **线路能力**：`endpoints.list` 先读回家页 `home-config.js` 解析 `domains`，结果缓存 6 小时；抓不到就用内置兜底线路。
- **游客会话**：`hg.storage` 存 `device:id`（随机 UUID）与 `guest:token`；`resolvePlayback` 遇 `AUTH_REQUIRED` 会换新令牌重试一次，符合「插件自行管理令牌」的约定。
- **错误映射**：404/410/`CONTENT_UNAVAILABLE` → `NOT_FOUND`；403/`PAYMENT_REQUIRED` → `CONTENT_LOCKED`；429 → `RATE_LIMITED`（`retryAfterSec: 30`）。
- **播放信息**：`format: hls`、`expiresAt` 取 `media.expires_at`、`resumeSec` 取 `progress_seconds`，流带 `Referer`/`User-Agent` 头。
- **匹配粘贴链接**：`/dramas/<uuid>` → `mediaId`。

### 6.4 复测结果（宿主模拟器）

```
✓ endpoints.list      4 条线路（xjai6/7/8/9），2.1s
✓ home.getSections    热播 32、热播榜 10、新上线 10，封面 52/52
✓ catalog.categories  27 项（含“全部”）
✓ catalog.list        全部 50 条 / 分类 50 条，封面 50/50，游标有效
✓ search“妈妈”        20 条，游标有效
✓ getDetail           标题/封面/6 个标签/2 集（episode_number 7、8，时长 135s）
✓ resolvePlayback     两集均返回 HLS，取流 206，#EXTM3U（EXTVERSION:6）
✓ 封面取流            200 image/jpeg
```

金币集（`commerce.can_play=false`）按设计抛 `CONTENT_LOCKED`，提示需要解锁。
### 6.5 计费机制（v0.2.0 修正）

黄果短剧为什么能直接播：huangguo.js 里没有任何 charge / commerce / coin 字样，站点本身没有计费层，
播放地址由页面或接口直接给出，插件只是搬运。

xj8 的计费在服务端，逐集判定（实测）：

1. 分集字段：commerce{charge_type:"coin", price_coins:10/20, can_play:false, preview_seconds:30}
2. POST /api/playback/sessions（收费集）→ 403 PAYMENT_REQUIRED「该集需要会员或购买」
3. POST /api/v1/playback/trial/sessions → 201，play_mode:"trial"，trial_seconds:30
4. 试看 manifest：路径 media-delivery/direct/v1/platform-trial/…，15 个分片、总长 30.0s、含 #EXT-X-ENDLIST
5. 重开会话仍是同一段 30 秒；正式地址为 platform/<数字id>/<签名hash>/720p.m3u8?ml_sign=…&t=…

结论：试看不是「前端截断完整片源」，服务端签发的就是物理 30 秒切片；签名与过期时间由服务端下发，
entitlement 也在服务端，插件层不存在绕过路径。

v0.2.0 因此改为把能用的做到最好：

1. catalog.getFilters 新增「计费：全部 / 只看免费」，list 内部按 charge_type 排序（免费优先）并支持只保留免费。
2. 收费集播放返回 CONTENT_LOCKED 时，自动降级到官方试看流，streams[0].label = "试看 30 秒"。
3. 新增设置项 trialPreview（默认开），关掉后收费集直接报 CONTENT_LOCKED。
4. 全库抽样 150 条里 129 条免费（86%）；首页热播与榜单推的多是金币剧，才让人误以为全站收费。

完整观看收费集只有服务端给的途径：站内充值金币或会员，或用宿主「聚合搜索 → 换源」找其他源的同名内容。

### 6.6 v0.2.0 复测

```
✓ getFilters          计费筛选（全部 / 只看免费）
✓ list(all)           50 条，金币 8 条，免费排前
✓ list(只看免费)      42 条，金币 0 条
✓ 免费剧播放          正常 HLS
✓ 金币剧播放          自动降级：label="试看 30 秒"，probe 206，片长 30.0s
✓ 关闭 trialPreview   按预期抛 CONTENT_LOCKED
```

## 7. MacCMS 果系四站 0.1.2（taoguo / meiguo / miguo / ningguo）

统一在 `taoguo` 母版里修，再用脚本生成另外三个（`miguo` 走 `alt-detail` 模式：站点用 `/voddetail/` rewrite 路径）。

| 问题 | 原因 | 修法 |
| --- | --- | --- |
| 分类只剩「电影 / 剧集」或全是「更多」 | 原来只按 `/vod/show/id/` 和 `/vodshow/` 猜，多数站导航是 `/vod/type/id/<tid>.html` | 按 `vod/type/id` → `vodtype` → `vod/show/id` → `vodshow` 依次匹配，取 `<a>` 文本当名称；「更多 / 查看更多视频」这类入口只进兜底池；跨域链接跳过 |
| 片名带「完整版免费在线观看-大米星球」尾巴 | 只认 `<title>` | 改为 `<h1>` → `<h3>` → `meta keywords` 首段 → `og:title` → `<title>` 依次取；清掉 `在线观看 / 迅雷下载 / 详情介绍 / 剧情介绍` 等尾巴与 `资源名称：` 前缀；尾部「-站点名」只在无数字且 ≤8 字时切掉，`START-582`、`MIKR-081` 这类番号不受影响 |
| `<h1>` 是「在线播放」「猜你喜欢」 | 模板把 `h1` 当小标题用 | 黑名单过滤，命中则跳下一个候选 |
| 站点偶发回「检测中 / 跳转中」JS 挑战页（200 + HTML） | 站点按频率限流 | `fetchJson` 最多 4 次尝试、退避 1.5s/3s/4.5s；连接被重置（ECONNRESET）同样重试；仍失败才抛 `UPSTREAM_ERROR` 并附页面片段 |
| 首页分区叫「分类 1 / 分类 2」 | 硬编码 `tid=1/2` | 首页改用导航里的真实分类（前两个），标题即分类名；分类结果按会话缓存 10 分钟，减少请求 |
| 多线路第一条常播不了 | 站点线路质量不一，只 1 集的线路多为预告或旧源 | 多线路按集数降序，完整片源排前面 |
| miguo 详情多打一次 404 | 站点用 `/voddetail/<id>.html` | 生成脚本 `alt-detail` 对调主备路径，`matchUrl` 也认 `/voddetail/` |

实测（宿主模拟器，2026-02）：

```
taoguo  0.1.2  home 最新/亚洲有码/亚洲无码  cats 20  detail 标题干净  stream 200 hls  search 20
meiguo  0.1.2  home 最新/制服诱惑/中文字幕  cats 8   detail 标题干净  stream 200 hls  search 20
miguo   0.1.2  home 最新/电影/电视剧        cats 5   detail 标题干净  stream 206 hls  search 10
ningguo 0.1.2  home 最新/国产自拍            cats 12  detail 标题干净  stream 206 hls  search 20
```

miguo 单个作品常有一条只 1 集的死链线路（如《天庭板砖侠》首条），换线路即可播，9 条线路实测 8 条 200/206。

## 9. 基色短剧 GScenes（x4bny.cc）0.1.0 —— 从 X 挖到的站点，逆向落地

来源：X 上 `@JayChbxe` 的域名更新帖（经 grok 的 X 搜索定位），全站只有这一个「能直接在浏览器看分集」的成人短剧站。

站点形态：Nuxt SPA + 自建 REST API，`__NEXT_DATA__`/`_payload.json` 都不存在，内容是客户端拿的。

### 9.1 接口全集（实测）

| 用途 | 请求 |
| --- | --- |
| 游客会话 | `POST /api/v1/auth/guest` → `data.access_token`（JWT，2h） |
| 列表 | `GET /api/v1/works?page=N&pageSize=20`（服务端固定 20/页）→ `{items,total}` |
| 分类过滤 | `GET /api/v1/works?category_id=<uuid>`（`category=` 无效） |
| 题材过滤 | `GET /api/v1/works?tag=<题材名>`（`genre=` 无效，会返回 0 条） |
| 分类 | `GET /api/v1/work-categories`（34 项：分类 14 + 题材 20） |
| 题材 | `GET /api/v1/genres`（`{name,count}`） |
| 榜单 | `GET /api/v1/rankings` |
| 热搜 | `GET /api/v1/search/hot-works` |
| 搜索 | `GET /api/v1/search?q=&page=` |
| 详情 | `GET /api/v1/works/<id>` |
| 分集 | `GET /api/v1/works/<id>/episodes` → `items[{id,no,title,duration_sec}]`（`hls_url` 恒为空） |
| 权限 | `GET /api/v1/works/<id>/episodes/<eid>/access` → `access.allowed / access_reason` |
| 取流 | `POST /api/v1/works/<id>/episodes/<eid>/playback` → `data.play_url` + 3 个 Set-Cookie |

### 9.2 踩到的两个坑

1. **API 前缀是 `/api/v1`**：前端 bundle 里写的是 `/auth/guest`、`/search` 这种片段，前缀在运行时拼。一开始按 `/api/genres` 探测全是 Go 风格 404，白试了七八个路径。
2. **播放地址带 CloudFront 签名 cookie**：`play_url`（`/hls/<资源id>/episodes/<集id>/index.m3u8`）裸请求 403 `MissingKey`；
   `playback` 响应里 `Set-Cookie` 给了 `CloudFront-Policy / CloudFront-Signature / CloudFront-Key-Pair-Id`，
   且 `Path` 精确限定在 `/hls/<资源id>/episodes/<集id>/`。把这三个 cookie 拼进 `stream.headers.Cookie` 后，
   m3u8 200、`#EXT-X-KEY` 的 16 字节 AES 密钥 200、分片 206 —— 清单内相对路径（`key`、`xxx.ts`）也在这条 Path 下，一并通过。

### 9.3 付费策略（实测，不做绕过）

- 作品 `access_mode` 有 `free` / `paid` 两种；`paid` 作品的前 1–2 集是官方免费试看（`access_reason:"free_preview"`）。
- 试看集之后 `access.allowed=false`，插件按协议抛 `CONTENT_LOCKED`（提示开通会员）。
- 实测：《烬临阙》28 集，第 1、2 集 OK，第 3 集起 `CONTENT_LOCKED`。

### 9.4 复测（宿主模拟器）

```
home      最新上架:20 / 总榜:24 / 热搜:12
cats      34（古风历史、成人、甜宠恋爱…）
list(cat) 20 条  next=2
list(tag=都市) 20 条
search    "直男" 20 条
detail    "刀口之蜜" 1 集 封面✓
play      206 hls（带 cookie）｜AES key 200（16B）｜分片 206（1024B）｜expiresAt 有值
VIP       第1、2 集播放成功，第 3 集 CONTENT_LOCKED
```

### 9.5 逆向工具链（用完即删）

VPS 的 hermes 容器里自带 `/opt/hermes/tools/chromium-1208/chrome-linux/chrome`，
用 `--log-net-log` 抓全量网络，再用 node 26 的全局 `WebSocket` 直连 CDP
（`--remote-debugging-port` + `Network.requestWillBeSent` + `Runtime.evaluate` 点播放按钮），
才拿到 `access` / `playback` 这两个只在点击播放时才发的请求。
年龄门（`age-gate-open`）不影响：直接导航 `/watch/<id>/<集号>/` 即可，播放要过人机验证时点一次播放器遮罩。
所有临时脚本、51MB netlog、chromium profile 已清理。

## 10. 全量巡检（62 个插件 × home→list→search→detail→playback→stream）

2026-11-23 用宿主模拟器逐个跑完整链路，每个插件都实际 GET 一次流地址（Range 取 1KB）确认能出数据，不只看接口返回。

### 10.1 本轮修掉的两个真 bug

| 插件 | 版本 | 问题 | 修法 |
| --- | --- | --- | --- |
| `tangxin.vlog` | 1.0.1 → **1.0.2** | `getCategories` 返回的是分组节点（`authors` / `tags`），宿主把分组 ID 当分类传给 `list` 时抛 `INVALID_ARGUMENT 分类 ID 不合法` | `list` 识别分组 ID，自动落到它的第一个子项（`a:<演员名>`）再查询 |
| `hhkan.source` | 1.0.3 → **1.0.4** | ① 播放页超过宿主默认 2MB 上限，报 `response too large`；② 取流探测超时只给 6s，慢 CDN 被误判成死链 | ① `rawFetch` 显式 `maxBytes: 8MB`；② probe `timeoutMs` 6s → 15s |

`hhkan.source` 修完复测：13 条线路里取前 3 条，**全部 OK**（hn.bfvvs.com / play.hhuus.com）。

### 10.2 判定为「站点侧问题」（插件层无解）

| 插件 | 现象 | 结论 |
| --- | --- | --- |
| `hkdoll` | 全站 403 | 站点按出口 IP 拦 |
| `jpyy` | 接口返回 HTML 页面而不是 JSON | 站点 API 已坏 |
| `auete.source` | 只有 1 条线路，取流失败 | 站点按地区限制 |
| `dhvideo.source` | 只有 1 条线路，403 | 人机校验/防盗链 |
| `jisu.source` | ECONNRESET | 站点不稳 |
| `local.kanmovie` | CDN `v5.ppqrrs.com` 403（无头 / 仅 UA / 带站点 Referer / 带自身 Referer 全试过） | 源站需签名，插件无法补 |
| `appmovie.source` | `UND_ERR_SOCKET` | 站点侧连接被断 |
| `heiliao.source` | 「这条是图文爆料，没有可播放的视频」 | 图文站，设计内行为 |
| `hhkan.source` | home 返回 850（cdndefend 挑战） | 站点 cookie 挑战时紧时松；`list/detail/play` 均可用 |

### 10.3 首页慢 ≠ 坏了（重要）

巡检里首页超时的这 5 个，放宽到 120s 单独复测全是**正常**的，只是慢：

| 插件 | 首页耗时 | 结果 |
| --- | --- | --- |
| `miguo` | 15s | 最新:10, 电影:10, 电视剧:10 |
| `hlws.source` | 10s | 5 个分区各 30 条 |
| `chengguo.source` | 9s | 6 个分区 23–30 条 |
| `local.ppnix` | 2s | Featured:40 |
| `local.cxkjg` | 1s | 最新更新:20 |

巡检脚本初版把单步超时设成 22s，这些站因为「首页慢 + 插件内部多次重试」被误报成失败。实际使用时宿主给的时间更宽，能正常出内容。

### 10.4 结论

62 个插件里：

- **全链路通（含取流 200/206）**：53 个
- **站点侧限制/已坏，插件无解**：9 个（见 10.2）

播放链路（`resolvePlayback` → 实际取流）本身没问题：只要站点给出可访问的地址，插件都能把 `stream.headers`（Referer/UA/Cookie）带对，实测取流统一返回 200 或 206。

## 11. 清理失效插件：从仓库删除 `appmovie.source` 与 `jpyy`（订阅 62 → 60）

2026-11-23 第二轮复测。上一轮把 9 个「失败」笼统记成「站点侧问题」，这次换成**多条目 × 多线路 + 多出口**复测，
发现大部分只是被我的出口网络拖累，真正失效的只有下面 2 个。

### 11.1 复测方法（避免再误判）

改了 3 处判定口径，都是有代价换来的：

1. **单条不过 ≠ 站点死**：`deep.mjs` 每站取 6 个条目、每条目试 2 集、遍历所有线路，只要有 1 条出流就算 ALIVE。
2. **单出口不过 ≠ 站点死**：本机 FlClash 代理（海外）与 Oracle VPS（`150.230.33.91`）是两个独立出口，
   再叠加本机直连（国内 ISP）。三处结果一致才敢下「失效」结论。
3. **必须真的读到字节**：只看 `200` 不够。`appmovie` 就是「200 + 0 字节」，只看状态码会漏掉。

### 11.2 逐个证据链

| 插件 | 本机代理 | 国内直连 | Oracle VPS | 结论 |
| --- | --- | --- | --- | --- |
| `appmovie.source` | `UND_ERR_SOCKET` / 后期 `200` 但 0 字节 | 403 | `200` + **0 字节**（完整浏览器头也 0 字节） | 源站只发 openresty 响应头、正文不传 → **删除** |
| `jpyy` | 307 → `/GE/CC/VALIDATOR` → 403 | 307 → 403 | 307 → 403 | WAF 三个出口全拒且不下发 cookie → **删除** |
| `hkdoll` | 403 `Edge IP Restricted` | DNS 被污染成 `0.0.0.0` | **200 / 402 KB**，标题「麻豆玩偶姐姐」正常 | 站点活着，按出口 IP 段拦 → **保留** |
| `91porn` | 200 | ECONNRESET | 200 | 站点活着，国内直连被 CF 拦 → **保留** |

`hkdoll` 与 `91porn` 这组对比很关键：同样在本机打不开，换出口就能开，说明问题在出口 IP 而不在站点。
按这个口径，`appmovie` 和 `jpyy` 是**换出口也拿不到内容**，才判失效。

### 11.3 `hhkan.source` 1.0.4 → 1.0.5（顺手修的两个真 bug）

复测里发现 1.0.4 还有个漏掉的坑：

| 问题 | 根因 | 修法 |
| --- | --- | --- |
| 取流探测抛 `UPSTREAM_ERROR response too large`，把整条链路判死 | probe 带 `Range` 但 CDN 无视它、直接回整段视频，撞上 `maxBytes: 256KB`；而 catch 里 `instanceof hg.PluginError` 又原样抛出，绕过了换线路逻辑 | catch 里把 `response too large` 视为**成功**（能传数据即源通），才继续换线路 |
| 首页 `/` 长期 850（cdndefend 死挡），首页空白 | 首页 `.fs-margin-section` 解析依赖那个被挡的页面 | 新增 `channelSections()` 兜底：首页取不到就用前 5 个频道的 `/channel/<tid>.html` 各拼一块 |
| 详情页偶发 850（挑战偶发失败） | 850 重试只给 1 次 | 重试改成 2 次循环 |

复测（6 条目 × 2 集）：`home=ok(5)`，`streamOk=3 fail=0`。详情仍有 2/6 撞 850，属站点守护的偶发拦截。

### 11.4 必须手动做的收尾

**删仓库 ≠ 卸载 App 里的插件。** `docs_developers_distribution.md` 写明订阅更新只做「同 ID 更高版本覆盖」，
`docs_plugin-protocol_01-plugin-file.md:241` 的「移除插件时清除它的文件、存储、Cookie、缓存与设置」是**宿主**的动作。
所以要在 HGhub App 的插件列表里手动移除 `appmovie.source` 和 `jpyy`，否则本地那份还在、还会继续报错。

## 12. 新增 `huangguoac`（黄果漫剧）0.1.0 —— 全集免费，且不需要逆向签名

入口是 `huangguoac.net`，但它只是**官方地址发布页**，页面上只有线路列表，没有内容。
真正的内容站在 `huangguoac.com`，而它常被 TLS 重置；发布页给的镜像 `ctvr2 / vt8f / i5g1.zeemeodb.cc` 才通。
这套前端和已有的 `huangguoai.com` 是同一套（`bundle-hint-5` 都是 `ad9cd63fd36b`）。

### 12.1 为什么这个站能拿到全集

每集页面的 SSR 里内嵌了 `epPlaySrcs` 映射，直接给出带签名的 m3u8 **绝对地址**：

```
"epPlaySrcs":{"1":"https://yd-oetd-hls.tjyyjk.cn/videos5/<hash>/<hash>.m3u8?auth_key=...\u0026v=3\u0026via=hgdj",
              "2":"...","3":"..."}
```

注意两点：

1. **只含当前集与左右各一集**（EP5 页面只有 4/5/6），所以必须按集号逐页取，不能只抓首页。
2. `\u0026` 要还原成 `&`，否则签名参数会被截断——这是最容易踩的坑。

密钥在 m3u8 里以绝对地址给出（`https://tpN.qnlycc.cn/videos5/<hash>/crypt.key?auth_key=...`），
不像黄泡泡那样是站内相对路径，所以播放器不需要额外处理。

### 12.2 实测

| 作品 | 集数 | 验证集 | 结果 |
| --- | --- | --- | --- |
| 3443 被潜规则的女孩 | 11 | EP1 / EP2 / EP11 | m3u8 200，分片 47 / 60 / 49，分片 200 有数据 |
| 5040 深夜自习室 | 5 | EP1 / EP2 / EP5 | m3u8 200，分片 18 / 17 / 26 |
| 2585 绝世仙宗 | 1 | EP1 | m3u8 200，分片 55 |

全链路巡检（6 条目 × 2 集）：`home=ok(3)`、`detailOk=6`、`streamOk=6`、`fail=0`。

### 12.3 三个站点侧的坑

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| `?page=2` 返回和第一页一样 | 站点 CDN 的缓存键不含 query | 分页改走 path：`/<cat>/<n>/`，实测每页内容不同 |
| `?q=xxx` 恒返回同一个关键词的结果 | 同上，搜索页也被按路径缓存 | 校验页面回显的关键词；不匹配时回退到「三个分类首页 + 本地匹配」，宁可变少也不给错结果 |
| `riman` / `hanman` 解析出 0 条 | 这两个是**漫画**（链接是 `/comic/`），不是视频 | 从分类里移除，只保留 3 个视频分类 |

另外 `?page=` 与 `/page/N/` 这两种写法在别的站能用，在这个站会被缓存吃掉，别照搬。

### 12.4 与黄泡泡的对比

| | `huangpp`（黄泡泡） | `huangguoac`（黄果漫剧） |
| --- | --- | --- |
| 短剧是否免费 | 只第 1 集免费，其余 38 金币/集 | **全部免费** |
| 影集/动漫 | 4 分类约 790 部/分类，全免费 | 里番/漫剧分类，全免费 |
| 取流方式 | 站内 `/h5/m3u8/` 代理 + 站内 `/enkey` | CDN 直连绝对地址 + CDN 上 crypt.key |
| 内容形态 | 一部作品 = 一个完整视频 | 一部作品 = 多集，逐集取 |

## 13. `huangpp` 0.1.0 → 0.1.1：站点整体迁移到 `huangpaopao.club`

2026-11-24 用户要求「黄泡泡的如果不免费就从订阅里删掉」。为回答这个问题去做免费性审计时，
发现整个插件已经全链路打不通——**站点换域名了**，不是收费问题。

### 13.1 先搞清楚「到底失没失效」

| 域名 | `/` | `/series/all/10301/1/` | 结论 |
| --- | --- | --- | --- |
| `huangpp.com` | 200（「品牌合作」页） | **404** | 已改成品牌合作页 |
| `www.huangpp.com` | 200（同上） | **404** | 同上 |
| `huangpp1/2/3.com` | 200（「官方入口导航」页） | **404** | 地址发布页 |
| **`huangpaopao.club`** | 200，24 张卡片 | **200，16 张卡片** | ✅ 真正的内容站 |

关键点：`huangpp.com` 首页**仍然是 200**，只有内容路径 404；旧的 `/h5/m3u8/` 与 `/enkey`
也一并消失。如果只看首页状态码，会误判成「站点正常，是插件坏了」。

新域名是从 `huangpp1.com` 导航页里找到的（页面外链 `https://huangpaopao.club/navigation/`）。
注意 `www.huangpaopao.club` 是 530 Origin DNS error，**不能用 www 前缀**。

### 13.2 免费性审计（用户问题的直接答案）

4 个分类各取 4 页（第 1、5、20、45 页），去重 **224 部**，逐部 `resolvePlayback` 并真实 GET m3u8：

```
免费可播: 224/224
需付费(CONTENT_LOCKED): 0
其它失败: 0
```

**影集 100% 免费**。短剧（`/drama/`）抽样仍是 `EP1 pay=0`、`EP2~EP6 pay=1 各 38 金币`，
插件本来只收影集，没有把付费内容收进来。**所以不需要删除。**

### 13.3 改动

| 项 | 旧 | 新 |
| --- | --- | --- |
| `SITE` | `huangpp.com` | `huangpaopao.club` |
| `linkDomains` | `huangpp.com` / `www.huangpp.com` | `huangpaopao.club` + 三个导航域名（便于用户从导航页跳进来时仍能匹配） |
| `WATCH_RE` | 只认 `huangpp.com` | 认 `huangpaopao.club` 与 `huangpp\d?.com`，带不带尾斜杠都收 |

复测：`home=ok(4)`（里番/泡面番/同人动画/3D动画 各 16 条）、`detailOk=6`、`streamOk=6`、`fail=0`；
搜索「公主/女忍者/人妻/3D」各 20 条且结果互不相同，「zzzz」0 条。

### 13.4 给下次的教训

这类站换域名很频繁。判定「插件失效」时必须**分开看首页与内容路径**：
首页 200 + 内容 404 = 换域名；首页 404 = 站点真挂。
另外发布页/导航页（`huangpp1/2/3.com`）本身也有用——新域名就在它们的外链里。

分页这边还有个坑：`10303` / `10304` 翻到第 51 页仍返回 16 条（不是末页），
`10301` 第 51 页才报错。所以「满页就还有下一页」的推断在这两个分类上会多翻几页空数据，
不影响使用，但别据此判断总页数。

---

## 14. 修用户反馈的两个 bug：缩略图不显示 + 首集缺失（`huangpp` 0.2.0 / `huangguoac` 0.1.1）

2026-11-24 用户反馈：**① 缩略图不能正常显示（其它站点正常）；② 进入详情后第一集没有，都从第二集开始。**
两个站都有这两个 bug，根因互不相同。

### 14.1 Bug 2：`index` 从 0 开始，宿主丢掉首项

规范 [05 §7](https://github.com/Minireel/HGhub/blob/main/docs/plugin-protocol/05-content-model.md) 写得很死：

```ts
index: number;   // 从 1 开始的正整数；同一 Playlist 内唯一的列表排序序号
```

旧代码两处都用了 0 起始：

```js
// huangguoac 旧
episodes: d.episodes.map((n, i) => ({ id: String(n), index: i, ... }))
// huangpp 旧
episodes: [{ id: '1', index: 0, episodeNumber: 1, label: '全集' }]
```

宿主把 `index=0` 当成无效序号丢弃，于是「第 1 集」永远不出现，看起来就像从第 2 集开始。
改成 `index: i + 1` 后，`huangguoac` 的 4 集 / 11 集、`huangpp` 的 2 集全部正确。

### 14.2 顺带查出 `huangpp` 更严重的缺集：多集作品被压成 1 集

修 Bug 2 时对 40 部作品做全量审计，发现 `huangpp` **39/40 部其实是多集作品**，
但旧代码一律写成 `episodes: [{ id: '1', ... }]` —— 每部只能看到「全集」一项，后面的集全丢了。

真正的分集来源是播放页 SSR 里 `data.video.collectionMembers` 数组（`episodeCount` 只是数字）：

```json
"collectionMembers":[
  {"id":24786,"title":"纯纯公主的唇唇 1","sort":20,"videoTime":975},
  {"id":24787,"title":"纯纯公主的唇唇 2","sort":10,"videoTime":974}
]
```

要点：

- **数组顺序就是显示顺序**（第 1 集在前）。`sort` 是**倒序**权重（第 1 集 20、第 2 集 10），
  不要拿它排升序，否则会把顺序翻过来。
- 每个成员是**独立的视频 id**，有自己的一页 `/series/watch/<成员 id>/`，
  该页 `data.video.video.url` 才是这一集的流。合集页只给「当前选中集」的流。
- `video.url` 里的 `?id=` 是视频 id（等于成员 id），不是合集 id。
- 有的合集是从中间截的，标题写「4」「6」「7」，所以 `label` 用标题末尾的数字，
  而 `index` 仍然从 1 连续排。

实测同一部作品的各集流确实不同（不是同一文件多集引用）：

```
24790 第1集 98 分片 / 976.0s  首分片 fe455b1a8489
24790 第2集 97 分片 / 975.0s  首分片 b3f30ec0d53b
```

### 14.3 Bug 1：封面在 CDN 上是加密的

两个站的封面 `content-type` 都退化成 `application/octet-stream` / `binary/octet-stream`，
magic 不是 `ffd8ff`，宿主按二进制处理 → 渲染不出来。两个站算法完全不同：

| 站点 | 封面主机 | 算法 | 参数 |
| --- | --- | --- | --- |
| `huangpp` | `webimg.rlkfus.cn` | **只异或前 100 字节** | key `2019ysapp7527`（**13 字节** ASCII） |
| `huangguoac` | `pic.qnlycc.cn` | **AES-128-CBC + PKCS7** | key `f5d965df75336270` / iv `97b60394abc2fbe1`（ASCII） |

`huangpp` 的 key 长度是踩过的坑：站点源码是
`i=new TextEncoder().encode("2019ysapp7527")`、`t[e]^=i[e%i.length]`，
**13 字节**循环。若误以为是 12 字节（`2019ysapp752`），前 12 字节仍然对得上，
但第 13 字节起全部错位，表现为「文件头看着像 JPEG、SOF/SOS/EOI 全不对」。

实现选择按规范来：

- `huangguoac` 用**宿主原生** `{ type: 'aes-cbc', key, iv, padding: 'pkcs7' }`（key/iv 传 Base64），
  不占插件运行时。**`padding` 必须写 `pkcs7`**：写 `none` 时解出的 JPEG 尾部会残留
  `08080808` 这样的填充字节，宿主可能因此判定图片不完整。
- `huangpp` 是异或，宿主没有对应原生变换，只能走 `{ type: 'plugin', name: 'hpp-image' }`
  并在 `transformResource` 里做纯计算还原（规范 [06 §16] 要求不联网）。
  函数先判 magic：**已经是合法图片就原样返回**，避免对未加密的图二次破坏。

另外 `huangpp` 的封面并不全是 JPEG —— 实测 25 张里 19 张 JPEG、6 张 PNG，
所以 `contentType` 要按 magic 判断，不能一律写 `image/jpeg`。

### 14.4 还有一类「列表页取不到封面」

全量扫 204 张 `huangpp` 封面时有 3 张取不到地址。原因不是解密失败，而是这类卡片的封面
被抽成了独立的 flight 区块，卡片位置上只剩 `$L` 组件引用：

```
卡片处：  "className":"hpp-series-card-cover","children":["$L4c","$L4d","$L4e",false,"$L4f"]
别处：    4c:["$","$L4b",null,{"src":"https://webimg.rlkfus.cn/...png","alt":"<标题>"}]
```

按 `alt == 标题`（要去掉 `aria-label` 的「观看」前缀）回查前缀 400 字符内的最后一个 `src` 即可。
修完 204/204 全部可渲染。

### 14.5 验证结果

| 检查项 | `huangpp` 0.2.0 | `huangguoac` 0.1.1 |
| --- | --- | --- |
| 分类翻页 + 搜索封面可渲染 | **204/204** | **427/427** |
| 40 部分集序号（从 1 开始 / 连续 / 唯一） | **40/40** | **40/40** |
| 多集作品逐集取流 | 2/2、3/3 全出流，各集首分片不同 | 4/4、11/11 全出流，各集首分片不同 |

封面「可渲染」的判据是严格结构校验：JPEG 要同时满足 SOI `ffd8` + 出现 SOS `ffda` + 以 EOI `ffd9` 结尾，
PNG/WebP/GIF 按各自 magic，不接受「解出来长度对」这种弱判据。

### 14.6 给下次的教训

- **`index` 永远从 1 开始**。这是最容易犯、也最容易漏测的错：写 0 不报错，
  只是首项静默消失，看起来像「站点少给了一集」。
- 见到 `episodeCount` 这类字段**不要当装饰**。`huangpp` 的 `episodeCount` 一直是对的（=2/3/4/12），
  错的是插件根本没去读分集数组。数量字段与实际数组不一致时，先怀疑自己解析漏了。
- 封面不显示先查三件事：`content-type` 是否退化、文件头 magic 是否合法、`transform` 参数
  （尤其 key 的**字节长度**和 `padding`）是否与站点一致。
- 加密封面优先用宿主原生 `aes-cbc`；只有非标准算法（异或之类）才写 `transformResource`。

---

## 15. 全站图片巡检：封面 0 失败 + 5 个站点补上分集缩略图

2026-11-29 用户反馈「有的站点剧集缩略图还是空白」，要求做一次全面检查。
做法：写一个按宿主行为还原图片的巡检器（下载 → 按 `transform` 解密 → 校验文件结构），
对**本机已装的全部 62 个插件**逐个跑首页封面、详情封面、`episode.thumbnail`。

### 15.1 巡检基线（修复前）

```
插件 62 个
封面有问题：8 个
剧集缩略图有问题：0 个
完全不发剧集缩略图：61 个
```

「缩略图有问题 0 个」是因为**绝大多数插件压根不下发 `thumbnail`**，没有可失败的对象。
真正下发过的只有 `bl911`（4/4 正常）。所以用户看到的空白，是「字段缺失」而不是「解密失败」。

### 15.2 封面的 6 类真 bug

| 插件 | 症状 | 根因 | 修法 |
| --- | --- | --- | --- |
| `huangguo` / `huangguo.source` | `jpeg-partial`，尾部 `0f0f0f0f` | `aes-cbc` 写了 `padding: 'none'`，PKCS7 填充留在末尾 | 改 `padding: 'pkcs7'` |
| `hl365.source` | 整页空白 | 图床判据写死 `pic.biacea.cn`，站点已换到 `pic.vojggi.cn` | 改按 `pic.*` 主机前缀判断 |
| `miguo` | HTTP 400 `invalid input` | 封面 URL 里 `&amp;n=0&amp;g=0n` 没还原，参数被当成非法 | 加 `unescapeUrl()` 还原 HTML 实体 |
| `porna91` | 1/3 封面没解密 | 判据按**路径**（`/upload_01/` 等），漏掉 `/hc194/dcc-file/`、`/img.av/` | 改按 `pic.*` **主机**前缀判断 |
| `porna91` | 详情页封面 0 字节 | 详情走 `expose.eisees.com`，该域已失效（200 + 空正文） | 换回 `pic.qnlycc.cn` 同路径，并去掉给旧主机签的 `auth=` |
| `ningguo` | `ERR_TLS_CERT_ALTNAME_INVALID` | 图床 `img.uyjthen.com` 证书 CN 与主机名不符 | 封面单独降级到 `http://` |

顺带修了巡检器自身的判据错误：有些 CDN 会在 JPEG 后补一个换行（`ningguo` 的图床多一个 `0x0a`），
原先「末尾两字节必须是 `ffd9`」会把完整图片误判为损坏。改成「末尾 16 字节内出现 EOI」。

### 15.3 分集缩略图：先分清「站点不给」和「插件没解析」

对 47 个可能多集的插件做插桩，拦 `hg.http.fetch` 的返回体，扫描分集对象里常见的图片字段名
（`son_cover_url`、`vframe0_image_url`、`vod_pic`、`cover`、`pic` 等）。结论很清楚：

**只有 5 个站点的接口里真有每集图片，其余站点根本不提供。**

| 插件 | 站点给的字段 | 修法 | 实测 |
| --- | --- | --- | --- |
| `xingya` | `vframe0_image_url`（视频首帧）+ `son_cover_url`（每集海报） | 优先首帧，回退海报 | 67/67 |
| `huangguo` / `huangguo.source` | 无（`episodes[]` 只有 `duration/ep_num/status/title`） | 作品封面兜底 | 48/48 |
| `local.dapian` | 无（MacCMS 只有作品级 `vod_pic`） | 作品封面兜底 | 314/314 |
| `local.pianku` | 无（同上） | 作品封面兜底 | 61/61 |

`xingya` 是最典型的「数据就在眼前但没被用」：`theaters[]` 每集同时给了首帧截图和海报，
插件此前只用 `num` 生成集号，两个图字段全丢。

### 15.4 最终结果

```
插件 62 个
封面有问题：1 个（pornlulu 的图床 jp1009.vip 对本机出口 TLS ECONNRESET，换出口可通，非代码问题）
剧集缩略图有问题：0 个
完全不发剧集缩略图：54 个（站点侧确实没有每集图）
```

封面失败插件从 **8 → 0**（`pornlulu` 属出口相关，非代码缺陷）。
分集缩略图新增 5 个可用插件，全部 100% 覆盖。

### 15.5 给下次的教训

- **「缩略图空白」有两种完全不同的成因**：图片下发了但解不开（查 `transform` 参数），
  和图片字段压根没填（查站点数据结构）。先统计「有多少插件真的下发了 `thumbnail`」，
  否则会一直在解密算法上找错方向。
- **图床判据一律用主机前缀，不要用路径或写死域名**。同一批图床会换域名（`pic.biacea.cn` →
  `pic.vojggi.cn`）也会换路径（`/upload_01/` → `/hc194/dcc-file/`），只有 `pic.*` 这个前缀稳定。
- **写死域名的代价是整页静默空白**，而且不报错——这类 bug 只有全量巡检才能发现。
- **`padding` 只有两个合法值，选错不报错只留脏字节**。凡是 `aes-cbc` 解出来尾部是重复字节
  （`0f0f0f0f`、`08080808`），就是 `padding` 写错了。
- **图片校验别卡太死**。CDN 补尾字节、加 BOM、多换行都很常见，
  按「关键结构齐全」判断（SOI + SOS + EOI 出现），不要按「末尾两字节精确匹配」。
- 站点不给的东西别硬造。MacCMS 系（`local.*`、`miguo`、`ningguo`）只有作品级 `vod_pic`，
  用作品封面兜底是合理上限；真实每集图只有自带播放器的短剧站（`xingya`、`huangpp`）才有。

---

## 16. 移除付费站 `xj8`（香蕉短剧），订阅 62 → 61

2026-11-29 用户反馈「香蕉视频播放有问题」，查清后确认这是**全站付费**的站点，
用户要求「这种付费站从订阅里去掉」。

### 16.1 播放链路本身是通的

先排除技术故障，实测单集：

```
EP1 分片       200 / 502 KB / video-mp2t
AES-128 密钥   200 / 16 B
正片样例       108 分片 / 214.9 s   ← 能完整播
```

所以不是取流坏了。真正的问题是「付费集被伪装成可播」，见上一轮修的
`locked` 判定漏 `membership` + 误用 `badge` 字段。修好后就能如实看到：

```
虚荣心的代价   7 集   6 集需 20 金币
我的女友景甜  20 集  19 集需会员
吴亦凡的强肾系统 10 集  9 集需 3 金币
```

58 集里 46 集要付费——这不是「偶尔有 VIP」，而是**整站付费**。

### 16.2 顺手做的付费性审计（避免误删）

对全部 62 个插件各取 3 部作品 × 3 集，统计 `episode.locked` 与取流被拒次数。
结果只有 1 个是全付费：

| 分类 | 数量 | 插件 |
| --- | --- | --- |
| 全付费 | 1 | `xj8` |
| 部分受限 | 6 | `auete.source` `gscenes` `hhkan.source` `juzong.source` `netflixgc.source` `xj8` |
| 全免费 | 50 | 其余 |
| 无样本 | 5 | `91porn` `hkdoll` `local.cxkjg` `mwxk62` `taoguo` |

**关键：`CONTENT_LOCKED` 不等于付费墙。** 逐个查源码后确认：

- `auete.source` / `hhkan.source` / `juzong.source` / `netflixgc.source` / `dhvideo.source`
  的 `CONTENT_LOCKED` 是「线路取流失败 / 不是播放列表」的**通用错误映射**，与收费无关。
- `gscenes` 的 `CONTENT_LOCKED` 确实是 VIP 墙，但只有 2/9 集，绝大多数内容免费。
- 只有 `xj8` 是「几乎所有集都要金币或会员」。

如果只看错误码就批量删，会误删 5 个能用的站点。所以判定付费性必须落到
`commerce.can_play` 这类**站点原生字段**，而不是插件自己抛的错误码。

### 16.3 改动

- `git rm plugins/xj8.js`，`manifest.json` 62 → 61
- 本机三处登记同步清理：`index.json` 条目、`updates.json` 的 `checks`、`updates.checked` 的键
- 插件目录 `hpp/xj8/` 删除
- `library.json` 里 2 条片库收藏 + 2 条观看进度（`["xj8", …]` 键）一并清掉，避免留孤儿记录

校验：三份 JSON 可解析、无 BOM；登记表 61 ↔ 目录 61 ↔ checks 61 一一对应；
`xj8` 在 index / checks / checked / 目录 / library 五处全部为 0。

备份：`E:\coding\hghub-plugin-backup\backup-hpp-20261129-092705\`（含 `xj8/` 目录与三份 JSON）。

### 16.4 给下次的教训

- **删仓库 ≠ 卸载 App**。订阅里没了只会让新设备装不到，已装的副本要单独清，
  而且必须动「目录 + index.json + updates.json」三处，漏一处就留坏条目。
- **`library.json` 也要查**。删插件前它是「无引用」，这次就有 4 条孤儿键——
  片库和观看进度都以 `[插件 id, …]` 为键，删插件后必须一起清。
- 判断一个站「是不是付费站」看站点原生计费字段（`can_play` / `charge_type` / `reason`），
  不要看插件抛的错误码；错误码常被复用来表达「线路挂了」。

---

## 17. 黄果短剧首页与分类恢复网站的五个分区

2026-12-01，用户指出当前首页是「黄果原创、精选推荐、最近上新、热播短剧、专题推荐」，
而两个黄果插件仍用旧分类接口拼接页面。本次同时更新 `huangguo` 1.1.3 和
`huangguo.source` 1.0.4，保留各自 ID。

### 17.1 原因与修复

- `/api/site/categories/video` 仍返回 AI魔改、AI换脸、漫剧、短剧，
  与网站首页区块不同；`/api/home` 的部分推荐数据也与网页当前卡片不一致。
- 首页直接解析网页的五个实际区块，沿用名称、顺序和前四区的作品顺序，
  不再用旧分类列表或热播榜替代这些区块。分类页也使用这五个入口。
- 原创「更多」与子分类分别读取 `/original/`、`/original/manju/`、
  `/original/duanju/`；精选「更多」读取 `/recommend`，按网页的真实页大小翻页，
  避免截断一页后漏作品。最近上新的完整列表读取 `/api/home/latest`，
  兼容它把 total/page/size 放在顶层的分页结构。
- HPP 首页条目是作品卡片，没有专题跳转卡片。本次从首页实际推荐的三个专题
  各取四部作品，保留专题名称为标签；分类页的「专题推荐」提供网站全部 11 个专题子入口。
  专题使用真实 slug，作品保留原视频 ID，不把专题伪装成一部视频。
- 榜单「潜力榜」更正为页面实际的「飙升榜」。旧数字分类 ID 继续接受请求，
  但不再作为当前页面的主分类展示。
- 搜索、详情、取流和图文实现未重写；保留 AES-CBC/PKCS7 封面和分集缩略图。

### 17.2 验证范围

- 模块实际导入并重新生成 manifest：61 个插件，两个版本与源码一致。
- 保存网页样本与在线响应均验证五个区块名称、顺序；前四区作品 ID 逐项比对通过。
- 两个插件各 22 个主分类/子入口均返回非空作品，原创、精选、上新、专题第二页抽查通过。
- 两个插件各抽查五张首页封面：原生 AES 参数解密后图片文件头有效。
- 两个插件各抽查一部作品：分集 index 从 1 开始、thumbnail 存在，首集 HLS 返回 200。
- 合成专题响应验证跨专题翻页、序列化游标在新工厂中继续使用，以及取消信号传递。

这些检查基于 Node 宿主模拟器、网页和真实接口，不等于手机播放器或界面的实机验收。

---

## 18. 59站首页分类巡检与两份黄果网络修复

2026-12-01：59站逐项检查记录为30 fixed、9 verified、18 partial、2 blocked。
43个源含确认修复，两份黄果另升至1.1.4／1.0.5，本轮合计45个源码更新，清单仍61。

- 修复实际首页／分类／更多映射、分页与目录冒充首子类；大目录按宿主每层100项、最多两层分组。
- 黄果旧.com在本机DNS返回回环地址，现使用本轮重新核准的官方内容线路并保留严格回退；无活动TUN、直连socket的上游检查通过。
- 保留所有既有ID、原内容范围及用户数据；xj8保持移除。2048AI因核查发现非自愿私密影像而未接入。
- 部分站仍受超时、403／429、资源404或菜单证据缺口影响；Node／HTTP检查不代表手机、QuickJS或原生解码通过。

逐站版本、证据范围和限制见 [首页与分类审计](docs/catalog-audit-2026-12-01.md)。

---

## 19. 新增 `ai2048`（麻豆传媒AI）0.1.0

站点 `https://2048ai2.com/media/`，版本 `0.1.0`，`mature: true`，订阅 61 → 62。

- 只做三类视频内容：首页三区（AI 短剧）、最近更新、原创精选；不接入图文帖子流。
- 从站点已发布的前端 bundle 还原真实路由：`/short-dramas/home`、`/short-dramas/latest`、`/categories?menuId=1`、`/videos?categoryId=`、`/short-dramas/{id}`、`/search?q=`。
- `/videos` 会忽略 `menuId` 并返回全站 22247 条，只有 `categoryId` 生效；搜索必须用 `q`，用 `keyword` 会返回全库。
- 封面是自定义加密，前 100 字节 XOR key `2020-zq3-888`，用 `transformResource` 纯计算还原，可重复调用。
- 原始 m3u8 直链 403，必须走 `/api/v1/m3u8/proxy?path=`；返回 AES-128 清单，分片为绝对地址。
- 真实回归：三区顺序、封面物化、分类与分页无重叠、搜索、7 集详情、首末集 HLS 200、参数校验与取消均通过。

未在真实 HGhub QuickJS、原生播放器或手机上验证；Node 模拟与直连通过不等于设备解码通过。详见 [ai2048 接入记录](docs/ai2048.md)。

## 20. 修复麻豆传媒AI分集播放失败

`ai2048` 升至 `0.1.1`。根因为 HLS `Stream` 把 `kind` 错填为 `hls`；HGhub 宿主只接受 `media`、`page`、`external`，并会过滤无效流，故播放器收到空流。修正为 `kind: 'media'`，`format: 'hls'` 保持不变。

回归：纯 origin endpoint 下分集解析成功；首集与末集的 API HLS 清单均 HTTP 200，AES-128 密钥 HTTP 200（16 字节），首个媒体分片 Range 请求 HTTP 206。原生 HGhub UI/播放器仍需在更新后的运行版本实机确认。

## 21. ????????????????

?????chengguo.source?? 1.0.3 ?? 1.0.4?????????????????????????????????????????????????????????? encrypted ??????? HPP ?? AES-CBC ???????????????????????????? ID???????????

?????node scripts/test-chengguo-covers.mjs?????????????????????????

## 22. 分类封面、重复选集与播放路由（2026-12-09）

12 个插件分别提升补丁版本，插件 ID 和订阅地址不变。客户端刷新订阅后安装更新即可。

| 插件 | 新版本 | 改动与验证 |
| --- | --- | --- |
| 桃果、美果、米果、柠果 | 桃果 0.1.3；美果 0.1.4；米果、柠果 0.1.6 | 仅收集当前作品的播放链接；同一线路的同一集只列一次，index 从 1 连续编号。保留首次出现的既有分集 ID 和有效集名，拒绝错配作品或线路。每站各 2 部真实详情对照，去重后未丢原有有效入口。 |
| 米果的线路分组 | 同上 | 一部样本有 21 条线路。HGhub 0.0.7 单部作品只保留前 20 个播放列表；插件设置“线路组”可选第 2 组，实测两组合计保留全部线路。 |
| 柚果 0.1.3、九色 1.0.3、91吃瓜 1.0.5 | 见左列 | 柚果改用按分类分页且带海报的列表；九色兼容卡片的 CSS 背景图；91吃瓜在已核验的成人动漫分类适配新横幅模板，其余入口维持原行为。两页分别从 0 张提升至 40/40、48/48、60/60 项带封面，ID 顺序及翻页标记一致。 |
| 西瓜影视 | 0.1.3 | 快照与来源接口共用相同的默认线路排序：整条列表均为可识别的媒体直链时优先。未删除网页线路，显式选择的线路及分集 ID 保持不变。2 部作品默认线路共 4 个选集解出视频帧。 |
| 片库 | 0.1.3 | 不再把爱奇艺等播放网页声明为 MP4。默认交给解析器；没有解析器时可在设置“仅有播放网页时”选择“用浏览器打开原网页”。两部作品的 7 条线路均完成类型核验；返回网页不等于站内播放。 |
| 看剧AI | 0.1.4 | 自动选线遇到当前分集的线路票据 404 时，改用该响应中明确给出的同集直链；权限、限流、作品不存在或用户手动选线不触发该回退。同一在线样本旧版返回 NOT_FOUND，新版在票据仍为 404 的情况下取得直链并解出帧。 |
| PPnix | 0.1.2 | 兼容原站特殊的 HLS 密钥响应；正常 16 字节密钥原样传递，其他未知格式仍报错。两部作品均通过清单、密钥、分片和视频帧解码验证。 |
| xHamster | 1.0.3 | 保留可识别的 HLS/MP4；遇到已识别但不能直接播放的新来源格式，交由宿主确认后打开当前作品原站网页，并补详情海报。2 个在线样本由解析报错变为原站页，2 张海报完整解码；**不是新版格式的站内直链修复**。 |

离线回归：`node scripts/test-media-repairs.mjs`。在线验证使用本机保存的线路或插件默认值、宿主模拟及真实 HTTP；图片以完整解码、视频以实际解出帧为准。美果此次已验证分集去重，但两部样本仍有 CDN 超时或连接重置，未解出帧；桃果、米果也有个别分片超时，柠果的出帧样本使用了媒体直连对照。没有修改网络设置或验证 HGhub/手机原生播放器。

---

## 23. 封面角标：单片时长、剧集总数与更新进度（2026-12-10）

20 个插件提升补丁版本，插件 ID、作品 ID、封面地址、播放路由与订阅地址均不变。客户端刷新订阅后安装更新即可。

判定规则（只用列表已经给出的作品级字段，不为卡片增加详情请求）：

- 单片（确知只有 1 集/电影）显示**播放时长**，与 91porn 一致：`00:08`、`1:02:05`；超过 99 小时才退化成秒数。
- 剧集确知总数显示 `共 N 集`；只知道更新到第几集显示 `更至 N 集`。宿主 `badge` 上限 8 字符，超出自动压缩成 `共N集`/`更至N集`。
- 未知、或字段互相矛盾（总数小于已出集号、备注不是明确的集数语义）时保留原角标，不按标题、列表长度、线路数或文件数推算。
- 原有频道名、原创、热播、VIP、画质等角标不删除；被集数或时长替换时移入作品标签。

| 插件 | 新版本 | 角标来源与改动 |
| --- | --- | --- |
| 黄果短剧 `huangguo`、`huangguo.source` | 1.1.5 / 1.0.6 | 列表 API 的 `total_episodes`、`episode_count`、`is_finished`、`duration`；卡片上的 `全N集`/`更新至N集` 按前缀区分总数与进度（原实现把 `更新至N集` 也当成总数）。 |
| 橙果短剧 `chengguo.source` | 1.0.5 | `total_episode_count`、`published_episode_count`、`latest_episode_number`、`serial_status`。连载时 `total` 是当前库存而非最终集数，只有 `completed` 且能容纳已出集号才标 `共`；已发布数与最新集号不一致时标 `已更 N 集`。 |
| 黄果漫剧 `huangguoac` | 0.1.4 | 卡片自身 `hg-comic-feed-card__episode` 的 `全N集`/`更新至N集`，按同一张卡片的 `<a>` 边界截取，不读相邻卡片。 |
| 黄泡泡 `huangpp` | 0.2.2 | RSC 卡片 `hpp-series-card-duration` 的 `全N集`/`更新至N集`；截断到卡片自身，不跨到下一张。 |
| 基色短剧 `gscenes` | 0.1.2 | `total_episodes`；VIP 仍优先显示 VIP。 |
| 米果 `miguo` | 0.1.7 | 分类/首页卡片 `.module-item-note` 的 `共N集`/`全N集`/`更新至N集`/`第N集完结`。 |
| 片库 `local.pianku`、大片网 `local.dapian` | 0.1.4 / 0.1.4 | `vod_total` 配合 `vod_remarks`：明确的 `全/共` 直接作总数；`第N集` 只有在 `vod_total` 能容纳它时才当作总数，否则保留原备注。 |
| 若视频 `rou` | 1.0.4 | 卡片自带的播放时长标签（`X小时Y分Z秒`）。 |
| 看剧AI `local.kanju`、西瓜影视 `local.kanmovie` | 0.1.5 / 0.1.4 | 备注中的 `全N集`/`N集全`/`更新至N集`。 |
| 桃果 `taoguo` | 0.1.4 | `vod_total`、`vod_serial`、`vod_isend`、`vod_duration`：单片且已完结时显示时长，否则按总数/进度显示集数。 |
| 色色 `haose` | 1.0.4 | 短剧卡 `drama-card__eps`/`home-drama-card__episodes` 与 `state`（连载中/已完结）；视频卡时长改用严格的 `mm:ss`/`h:mm:ss` 解析。 |
| 91吃瓜系 `av321.source`、`ck69.source`、`hanime16.source`、`tangxin.vlog` | 1.0.2 / 1.0.1 / 1.0.3 / 1.0.4 | 已有卡片时长节点改成同样严格的解析并写入角标。 |
| 591AV `av591.source` | 1.0.2 | 新增卡片 `.card-video__duration` 时长角标（原先完全没有解析时长）。 |
| 久久 `xx9` | 1.0.5 | `vodDuration` 写入时长角标，`vodVersion` 等原标签移入作品标签。 |

### 桃果的请求与线路

- 只把**已知旧地址** `https://www.lujj31.buzz` 归一到正式裸域；本机实测该 `www` 证书主机名不匹配（`ERR_TLS_CERT_ALTNAME_INVALID`），裸域正常。用户自定义线路原样保留，未关闭或降低 TLS 校验。
- 首页并行取 AJAX 列表与网页导航，首页请求数与旧版相同（4 次：列表、首页、两个分类）。分类失败时不再丢弃已经拿到的「最新」分区。
- 列表只在传输失败、超时或返回非 JSON 时回退到本站网页列表（每页 16 项）；取消、限流、权限错误不触发回退。API 与网页的翻页游标分开（`web:<tid>:<page>`），第 2 页起绝不跨来源续页，避免每页条数不同的错位。
- 列表读取超时 8 秒且不叠加宿主重试；旧版是 4 次串行重试，慢站上会累积到几十秒。详情与播放仍保留原有重试。
- 新增 `home.listSection`，首页「最新」「分类」的更多入口可用；旧版只有 `getSections`。

### 验证

- 离线：`node scripts/test-card-badges.mjs` 5 组用例（单片时长、总数、进度、未知、冲突）全部通过；对同一组 fixture 用旧版运行全部不同，确认差异来自本次改动。`node scripts/test-media-repairs.mjs`、`node scripts/test-chengguo-covers.mjs` 未回退。
- 真实响应重放（同一份列表响应分别喂给旧版与新版）：橙果 30/30/30 项全部带角标；黄果漫剧 18 项、黄泡泡 15/16 项、片库 10 项、大片网 10 项（6 项变化）、若视频 108 项（89→105）、桃果首页 30 项与第 1 页 10 项；以上作品 ID 顺序、封面与 `next` 均与旧版一致，请求数未增加。
- 未验证：手机端实际显示；米果本次重放未取得分类（参数无效/代理超时）；桃果第 2 页重放时旧版本身即失败，不能作为新版结论。
