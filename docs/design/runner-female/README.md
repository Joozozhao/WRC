# 女生跑步小人

2026-11-16，使用内置 imagegen 绘制女生形象及连续动作，以 FFmpeg 切分并合成透明 GIF。

- `character.png`：女生形象设计稿。
- `run-cycle.png`：4 列 × 2 行的连续奔跑动作原稿，鞋侧使用跑团 WR 标识。
- `../../../images/runner-tab-female-wrc.gif`：排行榜使用的循环动图，256 × 192，8 帧，每帧 80ms，640ms 一轮，无限循环，透明背景。使用独立资源路径加载带跑团标识的最新版。
- `build-gif.sh`：在安装 FFmpeg 的环境运行 `bash docs/design/runner-female/build-gif.sh` 可重新生成动图。

排行榜继续依据账户资料的 `sex` 字段选择女生形象，图片默认朝右，外层样式负责切换方向和跨按钮跳跃。

## 摆臂动作稿提示词

参考输入：`character.png`。内置 imagegen 编辑模式，`transparent_background: true`。

[完整提示词](arm-swing-prompt.txt)明确要求双臂从肩部交替摆动，近侧手臂经过胸前、腰部、身后再返回，远侧手臂配合交替。近侧增加荧光绿腕带，方便追踪摆臂动作。

## 最终鞋侧标识修改提示词

使用内置 imagegen 编辑模式、`transparent_background: true`，在已修复摆臂的动作稿上修改鞋侧标识。品牌参考为 `../../../images/redesign/wrc-mark.png`；以白色主笔画及荧光绿水滴点缀提高深绿鞋面的对比度。

[完整最终提示词](shoe-logo-prompt.txt)要求八帧所有可见鞋侧的图案替换为跑团 WR 标识，并保留原有姿势、摆臂、人物大小和帧顺序。当前 `run-cycle.png` 和排行榜 GIF 均为此最终版本。
