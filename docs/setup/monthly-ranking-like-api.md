# 月榜单跑友点赞接口对接

日期：2026-12-02。

## 当前交付及上线边界

- 本功能仅在榜单页（`pages/memberdata/memberdata`）的 **「月跑量」Tab（`activeIndex === 0`）** 展示；「年跑量」「总跑量」不展示点赞按钮。
- 按钮位于每行右侧公里数（`82.80 KM`）**正前方（左侧）**，采用**无框纯图标 + 数字**样式（无边框/底色），使用 `catchtap` 拦截点击不触发跳转；未点赞时展示浅灰绿线条手势，点赞后变为珊瑚橙高亮并触发 **10 粒子撒花 + `+1` 飘字 + 光环扩散** 动效；榜单列表已隐藏地区标记。
- 业务规则：
  - **仅有跑量且前三名可赞，掉出前三保留赞**：
    - 月跑量为 `0`（`-` / `—`）的成员一律不展示点赞。
    - 仅 **第 1~3 名（且有跑量）** 允许点赞；本人行在前三且 `0` 赞时不显示，有获赞（`> 0`）时只读展示本人本月获赞数（点击提示“不能给自己点赞”）。
    - 第 4 名及以后若本月获赞数为 `0`，不展示赞；若曾进过前三并已有获赞（`like_count > 0`）后掉出前三，则**保留展示其本月获赞数**（只读态，不能继续新增点赞）。
  - **按月重置**：点赞数按自然月（`YYYY-MM`）累计，跨月后自动从 `0` 开始。
  - **每日限赞 1 次（不可取消）**：同一登录用户每天（`YYYY-MM-DD`）对同一跑友最多点赞 1 次，不支持取消。
  - **未登录引导**：访客点击可点赞的前三名跑友时弹出登录引导，确认后跳转「我的」页面完成登录。
- 当前 `utils/monthly-ranking-like-config.js` 中 `enabled: false`。前端默认运行在本地预览模式（写入当前设备本地存储 `wrc-monthly-ranking-likes-v1:<YYYY-MM>`），**仅本机可见，不代表跨用户同步已生效**。后台实现下述两个接口并完成联调后，将 `enabled` 改为 `true` 即可切换为真实服务端数据。

---

## 1. 批量查询月榜点赞汇总

拟定路径：`POST /sport/user/getmonthlikes`。路径可在 `utils/monthly-ranking-like-config.js` 中统一调整。

请求使用与现有项目一致的表单编码（`application/x-www-form-urlencoded`）：

```text
userId=10
targetIds=21,23,25,48
month=2026-12
day=2026-12-02
```

字段说明：

| 字段 | 约定 |
| --- | --- |
| `userId` | 当前查看者用户 ID；未登录访客传 `0`（此时所有 `liked_today` 返回 `false`）。 |
| `targetIds` | 逗号分隔的榜单跑友 ID 列表（每页最多 30 个）。 |
| `month` | 可选参考月份 `YYYY-MM`；建议服务端以服务器当前自然月为准。 |
| `day` | 可选参考日期 `YYYY-MM-DD`；建议服务端以服务器当前日期（北京时间）为准。 |

返回示例（HTTP 2xx）：

```json
{
  "success": true,
  "data": {
    "month": "2026-12",
    "day": "2026-12-02",
    "items": [
      { "user_id": 21, "like_count": 12, "liked_today": true },
      { "user_id": 23, "like_count": 5, "liked_today": false }
    ]
  }
}
```

> 兼容说明：若后续直接在现有 `POST /sport/user/getuserlist` 的月榜返回行中附带 `month_like_count` 与 `liked_today` 字段，前端也会自动读取作为首屏初值。

---

## 2. 给跑友点赞（每日一次）

拟定路径：`POST /sport/user/likerank`。

请求体（表单编码）：

```text
userId=10
targetUserId=21
rank=2
month=2026-12
day=2026-12-02
code=<本次 wx.login 获取的临时 code>
```

服务端校验要点：

1. **身份校验**：建议复用微信 `code` 换取 `openId` 并解析实际登录用户 ID，不能仅凭客户端传入的 `userId` 授权；未登录返回 `401` + `LOGIN_REQUIRED`。
2. **禁止自赞**：若操作者 ID 等于 `targetUserId`，返回 `422` + `SELF_LIKE_NOT_ALLOWED`。
3. **跑量与前三名资格校验**：建议服务端校验目标用户当月跑量 `> 0`（否则返回 `422` + `NO_RUN_DISTANCE`）且当前在月跑量榜单排名 `<= 3`（否则返回 `422` + `RANK_NOT_ELIGIBLE`）。注意：`user/getmonthlikes` 仍应返回所有 `targetIds` 的本月累计 `like_count`，以确保曾进入前三后掉出前三的跑友继续保留展示其获赞数。
4. **每日限次与并发防重**：以 `(month_key, day_key, from_user_id, target_user_id)` 建立数据库唯一约束（建议服务端使用服务器当前北京时间的 `YYYY-MM` 与 `YYYY-MM-DD`）。若当天已存在点赞记录，返回 `409` + `ALREADY_LIKED_TODAY`，并在 `data` 中附带当前真实 `like_count` 供前端对齐。
5. **成功响应**：写入记录后统计该目标用户当月总点赞数，返回 HTTP 2xx：

```json
{
  "success": true,
  "data": {
    "month": "2026-12",
    "day": "2026-12-02",
    "target_user_id": 21,
    "like_count": 13,
    "liked_today": true
  }
}
```

错误响应格式：

```json
{
  "success": false,
  "code": "ALREADY_LIKED_TODAY",
  "error": "今天已经点过赞了",
  "data": { "like_count": 13 }
}
```

建议错误码：`LOGIN_REQUIRED`（401）、`SELF_LIKE_NOT_ALLOWED`（422）、`NO_RUN_DISTANCE`（422）、`RANK_NOT_ELIGIBLE`（422）、`ALREADY_LIKED_TODAY`（409）、`INVALID_TARGET`（422）。

---

## 后台存储最小范围

单张流水表 `monthly_ranking_like` 即可支撑全部逻辑（按月汇总、每日限赞、跨月自动清零）：

| 列名 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT PK | 主键 |
| `month_key` | CHAR(7) | 如 `'2026-12'` |
| `day_key` | CHAR(10) | 如 `'2026-12-02'` |
| `from_user_id` | BIGINT | 点赞人 ID |
| `target_user_id` | BIGINT | 被点赞跑友 ID |
| `created_at` | DATETIME | 创建时间 |

索引建议：
- 唯一索引：`uk_daily_like (day_key, from_user_id, target_user_id)`（防并发重复点赞）
- 查询索引：`idx_month_target (month_key, target_user_id)`（按月汇总各跑友获赞总数）

## 联调及启用

1. 后台实现 `user/getmonthlikes` 与 `user/likerank` 两个接口并部署上线。
2. 确认未登录、给自己点赞、同一天重复点赞、跨天再次点赞、跨月清零五项行为均符合服务端约束。
3. 修改 `utils/monthly-ranking-like-config.js` 中的 `enabled: true` 后在微信开发者工具与真机联调验收。
