# 男生跑步小人

2026-11-16，使用内置 imagegen，以已验收的女生动作稿和跑团 WR 标识为参考绘制同风格男生版，再用 FFmpeg 合成循环 GIF。

- `run-cycle.png`：4 列 × 2 行的男生连续动作原稿，短发、荧光绿发带、跑团标识跑鞋，双臂交替摆动。
- `../../../images/runner-tab-male-wrc.gif`：排行榜使用的男生 GIF，256 × 192，8 帧，每帧 80ms，640ms 一轮，透明背景、无限循环。
- `build-gif.sh`：在项目根目录运行 `bash docs/design/runner-male/build-gif.sh` 可重新生成男生 GIF。
- [完整绘制提示词](prompt.txt)：内置 imagegen 编辑模式，透明背景；参考为女生版 `../runner-female/run-cycle.png` 与 `../../../images/redesign/wrc-mark.png`。

排行榜展示大小为 120 × 90rpx，比原来的 80 × 60rpx 放大 50%。账户资料性别为女时选择女生版，为男时选择此男生版；每次返回排行榜重新读取账户资料。
