# 马拉松首页海报推荐接口对接

日期：2026-11-18。

## 当前交付及上线边界

- 首页为 21:9 海报轮播，最多 3 场，点击海报进入对应赛事。
- 初始为厦门、重庆、无锡。现有赛事详情仍来自 `utils/marathon-events.js`，本仓库没有业务后台源码。
- 列表页复用 `POST user/get` 的 `duty` 显示管理员推荐入口。职责中包含独立的“管理员”标签才显示，只有“团长”的账号不开放该入口。
- 当前 `utils/marathon-recommendation-config.js` 中 `enabled: false`。管理员操作仅写入该账号的本机预览，界面明确提示“尚未发布给其他跑友”；普通账号不会读取别人的本机预览。
- **本机预览不等于向所有用户发布。** 后台实现下述两个接口后，联调通过再开启 `enabled`。
- 没有海报的赛事提示“待配海报”，不自动借用其他赛事的海报。后台通过读取接口的 `posters` 字段补齐海报后即可推荐。

## 1. 读取推荐配置

拟定路径：`POST /sport/marathon/getrecommendations`。路径可在配置文件统一调整；该接口目前尚未由后台提供。

公开读取，请求体 `{}`。返回已发布的推荐及顺序，**最多 3 场**。

```json
{
  "success": true,
  "data": {
    "revision": 1,
    "items": [
      { "event_id": "xm-2027", "sort_order": 0, "poster_url": "https://example.com/marathon/xm-2027.jpg" },
      { "event_id": "cq-2027", "sort_order": 1, "poster_url": "https://example.com/marathon/cq-2027.jpg" },
      { "event_id": "wx-2027", "sort_order": 2, "poster_url": "https://example.com/marathon/wx-2027.jpg" }
    ],
    "posters": {
      "wh-2027": "https://example.com/marathon/wh-2027.jpg"
    }
  }
}
```

示例域名仅为字段示例，实际需替换为图片 CDN 地址并配置小程序合法域名。

字段约定：

| 字段 | 约定 |
| --- | --- |
| `revision` | 非负整数；每次修改后递增，用于并发校验。 |
| `items[].event_id` | 与现有小程序赛事 id 一致的字符串，不能重复。 |
| `items[].sort_order` | 非负整数，推荐顺序，建议从 0 递增。 |
| `items[].poster_url` | 21:9 的 HTTPS 海报地址。初始三场也可省略该字段，前端使用已随包提供的海报。 |
| `posters` | 可选，所有其他可推荐赛事的海报地址映射，方便列表显示是否可推荐。 |

当前赛事 id：`xm-2027`、`cq-2027`、`wx-2027`、`sz-2026`、`wh-2027`、`jjh-2027`。

后台首次初始化可建立厦门、重庆、无锡三条推荐。管理员明确取消全部时，返回 `items: []`，前端会显示“暂无推荐赛事”，不会擅自恢复初始三场。

## 2. 推荐 / 取消推荐

拟定路径：`POST /sport/marathon/recommend`，管理员操作。

请求与现有项目保持一致，使用表单编码：

```text
event_id=xm-2027
recommended=1
expected_revision=1
code=<本次 wx.login 获取的临时 code>
```

- `recommended=1` 推荐，`recommended=0` 取消推荐。
- 前端每次保存重新取得微信登录 code。后台复用既有微信身份校验流程，确定实际用户后查询其管理员职责。不能仅凭客户端传入的用户 id、职责字符串或 `is_admin` 标志授权。
- 后台校验赛事 id 与海报配置，并在事务中校验推荐总数及版本。推荐满 3 场时返回 `LIMIT_EXCEEDED`；先取消一场再推荐新的赛事。
- 新推荐追加到末尾，取消推荐保持其余顺序。相同操作可做成幂等。
- 保存成功使用 HTTP 2xx，返回与读取接口**同结构的完整新配置**，其中 `revision` 大于提交版本，目标赛事的推荐状态与本次操作一致。前端仅在收到并验证成功响应后更新推荐标记。

错误格式：

```json
{ "success": false, "code": "REVISION_CONFLICT", "error": "推荐配置已变更，请刷新后重试" }
```

建议错误码：`LOGIN_REQUIRED`、`FORBIDDEN`、`LIMIT_EXCEEDED`、`POSTER_REQUIRED`、`REVISION_CONFLICT`、`INVALID_EVENT`。HTTP 状态建议分别使用 401、403、409、422；前端同时识别业务错误码。

## 后台存储最小范围

保存全局推荐列表、顺序、海报地址、版本、更新人、更新时间即可。无需为本期新建完整赛事 CRUD；赛事详细文案继续复用现有小程序配置。

如果未来赛事列表也改由后台维护，可增加赛事列表接口，返回现有详情字段，并让上述两个接口继续复用同一 `event_id`。

## 联调及启用

1. 后台实现两个拟定接口，初始化三场推荐，并提供 CDN 海报（或先复用三张随包海报）。
2. 验证普通账号不能保存，两个管理员同时操作时版本冲突不会覆盖；推荐满 3 场、取消全部、无海报、网络失败的结果清楚。
3. 在配置文件确认路径，设置 `enabled: true`；这是启用接口，不代表已经发布小程序。
4. 一名管理员推荐后，另一台设备重新进入首页，应得到后台同一份已发布列表。完成此项后才能宣布跨用户推荐生效。
