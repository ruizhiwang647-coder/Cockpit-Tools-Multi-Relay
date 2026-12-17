# Cockpit Tools Multi-Relay macOS 打包

此源码包含多中转站切换、Codex 配置导入、连接测试和模型搜索。

## 在 Mac 上生成 DMG

准备 Xcode 工具链、Node.js 22 或更高版本和 rustup。解压源码后，在源码目录的终端运行：

```sh
bash scripts/release/build-multi-relay-macos.sh
```

脚本安装项目所用的 Rust 工具链和依赖，构建同时包含 Apple 芯片与 Intel 架构的应用，校验应用和内置 CLI 的架构，并挂载生成的 DMG 校验内容。成品和 SHA-256 校验文件位于 `target/mac-release/`。

打开 DMG 后，将 **Cockpit Tools Multi-Relay** 拖入 **应用程序**。脚本默认使用临时签名，首次启动可能需要在 macOS 的「隐私与安全性」中确认打开。
