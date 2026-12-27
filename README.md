# video-composition-core

接收已排好时间的图片和视频、已混好的音轨以及可选字幕，生成本地 MP4。它可以作为纯命令行工具运行，也可从 Node.js 脚本调用。演示全部离线，素材由本机生成。演示音频为测试音，播放时请先调低音量。

**接入提案 · 静动衔接与定长片段**　[需求](docs/requirements.md#静动衔接与定长片段) · [架构](docs/architecture.md#静动衔接与定长片段) · [实施与验收](docs/implementation.md#静动衔接与定长片段)。沿用现有接口，新增场景待验证。

**下一阶段设计 · 成片字幕回读与切点验证**　[需求](docs/requirements.md#下一阶段需求) · [架构](docs/architecture.md#下一阶段架构) · [实施与验收](docs/implementation.md#下一阶段实施与验收)。提案中的新接口尚未发布。

## 快速验证

本原型在 Linux、Node.js 24.24.0、FFmpeg 和 ffprobe 7.1.6 上验证。ffmpeg 和 ffprobe 需在 PATH 中，FFmpeg 需具备 lavfi、PNG、libx264、AAC、SRT 和 mov_text 支持。输出目录需支持硬链接。没有第三方 npm 依赖。

在仓库根目录中运行下方命令。每次运行创建一个新的 demo- 开头的子目录，保留合成素材、示例 JSON 和输出。脚本拒绝覆盖已有输出。第二条命令额外执行一次 90 秒测试，合成耗时依赖本机 CPU。

```sh
node demo.mjs
node demo.mjs --long
```

正常测试覆盖横屏、竖屏、纯色静图、动态测试图、PCM 测试音和内封可切换字幕。负向用例覆盖已有输出、画面空隙、画面重叠、音频长度不符、动态片段过短和字幕超长。长例检查输出为 720×1280、30 fps、2700 帧、90 秒，并回读两条中文字幕。

## 自己的输入

示例目录中的 portrait.json 是起点。切换到该目录后可运行以下命令。相对媒体路径按当前工作目录解析。

```sh
node ../compose.mjs portrait.json another.mp4
```

在其他 Node.js 程序中也可调用同步函数。

```js
import { compose } from './compose.mjs'
const result = compose({
  fps: 30, width: 720, height: 1280, totalFrames: 90,
  shots: [{ kind: 'still', source: 'sample.png', startFrame: 0, frameCount: 90 }],
  audio: 'three-seconds.wav'
}, 'example.mp4')
console.log(result)
```

上例需自行准备图片和恰好 3 秒的 PCM s16le WAV。需要字幕时增加 subtitles 字段，值为本地 UTF-8 SRT 文件路径。按顺序提供数字序号、标准毫秒时间码和文本，不能重叠或越过片尾。

| 输入 | 限制 |
|---|---|
| fps / width / height | 整数帧率 1 至 120，宽高为不超过 8192 的正偶数。实际受本机资源和编码器支持约束 |
| totalFrames | 正整数。以帧为时间单位 |
| shots | 1 至 32 个镜头，按起始帧排列，第一帧从 0 开始。连续、不重叠、总帧数必须匹配 |
| kind / source | still 用于单张静图，video 用于从头截取的视频。本地输入，保持画面比例，不足处补黑 |
| startFrame / frameCount | 从 0 开始的起始帧与正整数帧数 |
| audio | 单条已混好的定长 PCM s16le 音频，时长与目标帧数 / 帧率的差须小于 0.01 毫秒。原视频音轨不参与 |
| subtitles | 可选 SRT，封装为 mov_text 软字幕，字幕并未烙进画面 |

## 已知边界

只处理可信的本地输入。外部命令是同步调用，每个命令超时 240 秒。不要将原型直接暴露为接受任意上传的服务。适用于小规模、单画轨、硬切、方形像素的验证。多层叠加、混音、转场、字幕排版、可变帧率输入的逐帧审查和硬件加速尚未验证。音轨需预先对齐并混好。

原型在同一输出目录创建临时文件，检查视频帧数、尺寸、轨道长度、音视频解码和可选字幕轨，再以硬链接创建最终文件。音频封装时间允许小于 40 毫秒的误差。输出检查不能证明每个镜头内容正确、每句字幕同步或每段素材获得了使用授权。

包中只有原型源码及用法，未随附 FFmpeg、模型、私有素材或账号配置。没有预设开源许可，也没有发布至注册表。

[需求](docs/requirements.md) · [架构与接口](docs/architecture.md) · [实施与验收](docs/implementation.md) · [建仓依据](docs/formation.md)
