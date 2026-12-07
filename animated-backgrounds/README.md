# 动态背景 (Agent Skill)

36 种面向 React 的动态背景效果（基于 Canvas-2D + WebGL，**零依赖**），以 **Agent Skill** 形式打包，方便 AI 编程工具自动为您完成接入。您只需提需求即可。

效果列表：**Veil Rays**（面纱光芒）、**Silk Flow**（丝绸流动）、**Light Strands**（光纤光束）、**Signal Grid**（信号网格）、**Glyph Tide**（字符潮汐）、**Ink Halftone**（水墨半色调）、**Dither Drift**（抖动漂移）、**Horizon Grid**（地平线网格）、**Pulse Beams**（脉冲光束）、**Echo Rings**（回声光环）、**Star Surge**（星海涌动）、**Comet Cascade**（彗星级联）、**Mist Orb**（迷雾球体）、**Crest Columns**（浪尖光柱）、**Dot Bloom**（圆点绽放）、**Photon Rush**（光子冲刺）、**Molten Panes**（熔融图块）、**Satin Streaks**（绸缎条纹）、**Neon Wash**（霓虹渲染）、**Laser Field**（激光场）、**Orbit Trails**（轨道轨迹）、**Marble Flux**（大理石流变）、**Velvet Sweep**（丝绒拂过）、**Pixel Pulse**（像素脉冲）、**Dusk Filaments**（暮光细丝）、**Helix Haze**（双螺旋薄雾）、**Aurora Spire**（极光尖塔）、**Glow Threads**（发光线条）、**Vapor Ribbons**（蒸汽彩带）、**Dawn Current**（晨曦暗流）、**Shutter Fade**（快门渐变）、**Storm Bolt**（风暴闪电）、**Opal Film**（蛋白石薄膜）、**Gumball Drop**（糖果下落）、**Nimbus Twist**（雨云扭曲）、**Mercury Veins**（水银纹理）。

其中 5 种效果开箱即用支持交互（Shutter Fade、Opal Film、Nimbus Twist、Mercury Veins、Gumball Drop）：无需额外配置，即可响应鼠标光标。

Plaintext

```
animated-backgrounds/
├─ SKILL.md          ← Skill 文件（您的 AI 会读取此文件）
├─ backgrounds/      ← 安装到项目中的组件目录
└─ README.md         ← 您当前所在的位置
```

## 1. 安装 Skill

将整个 `animated-backgrounds/` 文件夹放置在 AI 工具存放 skills / rules 的目录下：

- **Claude Code** → `.claude/skills/animated-backgrounds/`（放在当前项目中，或放在 `~/.claude/skills/` 用于所有项目）
- **Cursor / Windsurf / 其他工具** → 将文件夹放入代码库的任意位置；将 AI 指向 `SKILL.md`（或将其内容粘贴到 Rule 规则中）。
- **Codex / 任意 Agent** → 将文件夹保留在代码库中，并在 Prompt 中引用 `animated-backgrounds/SKILL.md`。

## 2. 向 AI 表达您的需求

随后只需描述您期望的效果。Agent 会读取 `SKILL.md`，将 `backgrounds/` 文件夹复制到您的项目中，并完成效果接入。

> 在我的 Hero 区域背景中添加 **Signal Grid** 动态背景，并确保上层文字清晰易读。

> 使用 **animated-backgrounds** skill：在落地页 Hero 区域放置 **Mercury Veins** 效果，并使其匹配我的品牌配色。

> 使用其中一种动态背景让我的 Hero 区域看起来更有高级感和电影感，然后把速度稍微调慢一点。

就这么简单，运行您的应用，动态背景即可在板块后方实时呈现。

## 倾向于手动集成？

这些组件都是标准的 React 组件。可以打开 `SKILL.md` 查看完整的 Props 参考和接入模式。简而言之：将效果放置在具有 `position: relative; overflow: hidden` 样式的容器中，并使用 `z-index` 将内容覆盖在上方。

TypeScript

```
import { SignalGrid } from './components/backgrounds/effects'

<section style={{ position: 'relative', overflow: 'hidden' }}>
  <SignalGrid />
  <div style={{ position: 'relative', zIndex: 1 }}>{/* 您的内容 */}</div>
</section>
```

Props 配置：通用属性包含 `color`、`background`、`speed`；色板类效果接受 `colors={[c1, c2, c3]}` 参数；部分效果还会暴露一个额外的控制选项，如 `count`、`density`、`panes`、`characters` 或 `anchor`。每个效果的具体选项参阅 `SKILL.md`。默认配色为在 `#0f1013` 背景上显示 `#f97316`。

## 许可证

可自由用于您自己的项目中。禁止将这些效果作为独立资源包重新分发。
