# 维护 video-composition-core

先读 [项目入口](README.md)，再按变更范围查看 [需求](docs/requirements.md) · [架构与接口](docs/architecture.md) · [实施与验收](docs/implementation.md) · [建仓依据](docs/formation.md)。

将定帧镜头和预混音轨合成为 MP4。不排片、不混音、不生成镜头，不处理转场和字幕烧录。

修改行为时在同一变更内更新接口文档、正常样例和失败测试。在仓库根目录执行 `npm run check` 和 `npm run demo`。仓库使用独立的公开示例，避免上传业务参数、受限媒体、凭据或本机路径。 不要将通过本地样例描述成生产验证。修改公开范围、授权范围或发布软件包须另有明确决定。
