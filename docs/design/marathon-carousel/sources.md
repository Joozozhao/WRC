# 马拉松轮播海报来源与生成记录

2026-11-18 首批交付三张 WRC 推荐海报，参考各赛事官网主视觉，使用内置 image_gen 工具生成，均为 WRC 编辑设计，未添加报名状态或日期。

## 素材来源

| 赛事 | 官网与参考图 | 本地参考 | 最终资产 |
| --- | --- | --- | --- |
| 厦门 | [厦门马拉松官网](https://www.xmim.org/)、[官网轮播主图](https://www.xmim.org/file/public/volunteer/20261102/f6d08a36f1961164613622beffeee049.jpg) | sources/xm-official-1.jpg | /images/marathon/xm-2027.jpg |
| 重庆 | [重庆马拉松官网](https://www.cqmarathon.com/)、[官网页首主视觉](https://cdn.cqmarathon.com/images/newtop.jpg) | sources/cq-masthead.jpg | /images/marathon/cq-2027.jpg |
| 无锡 | [无锡马拉松官网](https://wuximarathon.com/)、[官网主视觉](https://stor.ihuipao.com/image/c3b2db95d7acf999cd0eac50cc72357b.png?imageView2/2/w/1160/h/526/) | sources/wx-official.png | /images/marathon/wx-2027.jpg |

厦门图片由官网公开首页轮播接口读取，路径保留在上表；该读取需要 real-domain: www.xmim.org，未使用用户身份或登录凭据。无锡官网当前为 2026 主视觉，因此改编仅沿用粉色、跑者与城市插画，去掉年份、日期和赞助标识，未替换成未经确认的 2027 官方活动信息。

## 交付规格

- 每张 1680 × 720，精确 21:9，JPEG，无拉伸。
- 厦门 130272 字节；重庆 184978 字节；无锡 138594 字节，合计 453844 字节。
- 图像生成后的格式转换、等比缩放及边缘裁切使用 Pillow；未通过代码绘制或修改文字。厦门只裁去下方多余背景，保留标题、标识与地标。
- 源图片与记录放在 docs 内，该目录已由现有 project.config.json 排除打包。小程序引用 images/marathon 下的交付图。

## 2026 舟山群岛马拉松

2026-11-26 添加。首页海报 `/images/marathon/zs-2026.jpg` 从赛事报名页主视觉裁切为 21:9。 [赛事主视觉](https://zc3wp-uploads.bkt.zuicool.com/2026/10/dd33cbecf953c985dd6e960315c43e9d44c64811.jpeg)

赛事时间、组别、规模和接驳信息来自赛事发布页。起终点和领物要求以报名页所附组委会《竞赛规程》和《报名须知》为依据。 [赛事发布页](https://zuicool.com/event/84480) · [报名页](https://reg.zuicool.com/34604)

《报名须知》与平台赛事索引显示的截止时间不同。报名栏展示两组已截止的状态，首页根据起跑时间显示倒计时。 [报名页](https://reg.zuicool.com/34604) · [平台赛事索引](https://zuicool.com/events?type=run&when=12&where=jiangzhe)

## 完整生成提示词

### 厦门

```text
Use case: ads-marketing. Asset type: final production 21:9 horizontal marathon poster for the WRC WeChat mini-program homepage carousel, 1680x720 canvas. Reference image 1 is the actual Xiamen Marathon official website main banner: use its brilliant ocean blue background, white bold slanted typography, sunshine-yellow accents and flowing coral/yellow/lime ribbons over Xiamen city silhouettes. Recompose this visual identity into a simple, grand, spacious city-running banner. Exact large Chinese title on left-center: "厦门马拉松". Exact smaller English line: "XIAMEN MARATHON". Small top-left label: "WRC 赛事推荐". Right side shows stylized Xiamen coastline, distinctive twin sail-shaped towers and sea, integrated into flowing colorful ribbons like the reference. Clean premium flat illustration and graphic design. The title should be extremely readable when displayed 350px wide. 6% safe margins. Bottom center and right quiet for carousel dots/counter. Do not include any other text: remove all dates, 2027, 25th anniversary, sponsor and certification logos, old slogan, registration claims. No phone, card, shadow frame, QR, button or website UI. This is a WRC editorial adaptation based on the supplied official visual, not an official annual announcement.
```

### 重庆

```text
Use case: ads-marketing. Asset type: production 21:9 horizontal marathon poster for the WRC WeChat mini-program homepage carousel, 1680x720 canvas. Reference image 1 is the official Chongqing Marathon website masthead, used as a visual identity reference. Create a refined, grand, simple editorial poster that extends its cobalt blue and crisp white identity into a scenic Chongqing running illustration: layered rivers, a bridge and mountain-city skyline occupying the right half. Large clean bold Chinese title on left: "重庆马拉松". Smaller exact English line "CHONGQING MARATHON". Small top-left label "WRC 赛事推荐". Huge readable typography, title stays on a single line and must read cleanly on a phone. The blue background may carry a subtle speed motif from the official masthead. Flat premium graphic design, generous space, all meaningful content at least 6% away from edges. Bottom center and bottom right quiet for carousel dots and counter. Remove all years, dates, anniversary badges, sponsor names, the official slogan and registration-status claims. No phone frame, UI controls, QR code or button. Only these three exact text phrases. This is a WRC editorial adaptation of the supplied official visual, not a new official annual event announcement.
```

### 无锡

```text
Use case: ads-marketing. Asset type: production 21:9 horizontal marathon poster for WRC WeChat mini-program homepage carousel, 1680x720 canvas. Reference image 1 is the official Wuxi Marathon website main visual from 2026: use its vivid cherry-pink/magenta, dark cobalt, white city line art, cherry blossoms and angular running illustrations as visual references. Recompose into a simple, grand, beautifully spaced banner. Large clean bold Chinese title "无锡马拉松" left-center on a calm magenta area. Smaller exact English "WUXI MARATHON". Small label top-left "WRC 赛事推荐". Place two tasteful athletic runner illustrations toward the right and pink/white Wuxi skyline and cherry blossoms in background. Premium flat graphic design, crisp shapes, excellent title contrast at phone thumbnail size. Keep content 6% from edges; keep bottom center/right quiet for carousel dots/counter. IMPORTANT remove 2026, the date, distance claims, sponsors, certification logos and all extra copy; do not replace with 2027 or invent registration dates. No phone frame, card shadow, QR code, button or webpage UI. Render only the three exact text phrases. WRC editorial adaptation based on supplied official imagery.
```

