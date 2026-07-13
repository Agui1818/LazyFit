# LazyFit 懒人健身 ⚡

极简移动端健身打卡应用：只做你愿意做的动作，用最低的意志力成本坚持下去。

纯前端实现（HTML + CSS + 原生 JS），无框架、无构建步骤，浏览器打开即用。

## 功能

- **3 步引导**：性别 / 年龄 / 体重 / 伤病史 → 偏好动作 → 作息节奏
- **每日计划**：根据偏好按日期自动轮换动作组合，每天不重样
- **保护模式**：填写伤病史（如"膝盖疼"）后自动剔除相关高压动作
- **真实卡路里估算**：按 MET × 体重 × 时长计算，不是假数字
- **语音打卡**：支持 Web Speech API（Chrome，需 https / localhost），说"我做完深蹲了"即自动打卡；不支持的环境自动降级为演示模式
- **数据持久化**：localStorage 保存资料、打卡记录，刷新不丢失，每天自动生成新任务
- **周报统计**：近 7 天消耗柱状图、连续打卡天数、按作息给出 AI 建议
- **腕表模拟**：连接后消耗数据按腕表口径校准

## 使用

```bash
# 直接打开
open index.html

# 或起本地服务（语音识别需要 localhost / https）
python3 -m http.server 8000
# 访问 http://localhost:8000
```

## 目录结构

```
LazyFit/
├── index.html      # 页面结构
├── css/style.css   # 设计系统（Dark Luxury × Volt）
└── js/app.js       # 应用逻辑（状态、持久化、统计）
```

## 设计方向

Dark Luxury × Volt 荧光绿 —— 深炭底色 + 高亮 volt 点缀 + 颗粒质感 + 环形进度，参考 Nike Training / Whoop 一线健身应用的视觉语言。支持 `prefers-reduced-motion` 动效降级。
