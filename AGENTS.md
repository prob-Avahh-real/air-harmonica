# 空气口琴 (Air Harmonica)

真实 Richter 模型：气流即发声、连续对孔、弯音、宽嘴和弦。

## 目标平台

| 平台 | 方式 | 产出 |
|------|------|------|
| 🤖 Android | Capacitor → Gradle | APK |
| 📱 手机 | 倾斜 = 对孔 + 吹吸 | 主交互 |
| ⌚ 手表 | 窄屏 CSS | 同 APK |
| 💍 智能戒指 | DeviceOrientation | 同手机倾斜 |
| 🦯 智能手杖 | DeviceMotion | wah / 舌头收气 |

## 核心映射

- γ 左右 → 嘴位（孔）
- β 相对静息 → 吹/吸强度；死区内停音
- 高强度 → 弯音
- 手杖挥动 → wah；敲击 → 停

## Harness / Loop（助手）

- 遵循根 `/Users/skat/AGENTS.md`：**Harness Engineering** + **Loop Engineering**
- Guide = 本文件；Sensor = 下方验证命令；同类失误第二次须沉淀规则或测试（棘轮）
- 开干前写清 **Done**；每切片过验证环；显式停止（成功 / 上限 / 无进展 / 人审）
- 详解：`docs/HARNESS_ENGINEERING.md`、`docs/LOOP_ENGINEERING.md`
