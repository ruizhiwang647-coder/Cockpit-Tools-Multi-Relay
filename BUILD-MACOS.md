# Cockpit Tools Multi-Relay macOS 打包

此源码包含多中转站切换、Codex 配置导入、连接测试和模型搜索。

## 下载安装包

在 [GitHub 正式版](https://github.com/ruizhiwang647-coder/Cockpit-Tools-Multi-Relay/releases/latest) 选择以 `macOS-universal.dmg` 结尾的文件和同名的 `.dmg.sha256` 校验文件。该安装包面向 macOS 12 及以上版本，包含 Apple 芯片和 Intel 两种架构。应用采用临时签名，未使用 Apple Developer ID，也未经 Apple 公证。首次启动时系统可能提示无法验证开发者。

将两个文件放在同一文件夹，在该目录打开终端。以 v1.5.18 为例，执行以下命令。

```sh
shasum -a 256 -c Cockpit-Tools-Multi-Relay-1.5.18-macOS-universal.dmg.sha256
```

确认文件来自上述仓库且命令显示 `OK` 后，打开 DMG，将 **Cockpit Tools Multi-Relay** 拖入「应用程序」。若校验失败，请勿运行该文件。

## 使用 GitHub Actions 构建

在仓库的 Actions 页面选择 [Build Multi-Relay for macOS](https://github.com/ruizhiwang647-coder/Cockpit-Tools-Multi-Relay/actions/workflows/multi-relay-macos.yml)，点击 **Run workflow**，填写已发布的版本标签，例如 `v1.5.18`。工作流从该标签检出代码，分别编译两个架构，并在合并前核对源码提交、运行编号和文件校验值。

通常将 `source_run` 留空。若同版本的两个架构已构建完成，只有合并或打包步骤失败，可在产物过期前填入原运行编号。工作流仅从本仓库主分支的同一手动工作流中复用构建产物。

工作流会检查主程序和内置 CLI 的架构、挂载 DMG 核对文件，并把应用从 DMG 复制到临时目录，用空白配置启动。测试会核对前端就绪事件，并间隔 6 秒检查两次屏幕上的主窗口。通过后可在该次运行的 Artifacts 中下载 `Multi-Relay-macOS-universal`。启动检查结果在 `macOS-launch-result` 中。工作流仅生成文件，发布到 Releases 需单独操作。

## 在 Mac 上生成 DMG

准备 Xcode 工具链、Node.js 22 或更高版本和 rustup。可直接下载[包含脚本修正的 v1.5.18 源码](https://github.com/ruizhiwang647-coder/Cockpit-Tools-Multi-Relay/archive/da87c6e7ce909eb940cd7bba995c12cd3eb694fd.zip)。若使用 v1.5.18 发布时的源码压缩包，请先用[修正后的打包脚本](https://github.com/ruizhiwang647-coder/Cockpit-Tools-Multi-Relay/blob/127f37cac59101ffe8d8e49cf3ee010c192d05a0/scripts/release/build-multi-relay-macos.sh)替换 `scripts/release/build-multi-relay-macos.sh`，以免 Xcode 把文件路径误判为架构名称。

在源码根目录运行以下命令。

```sh
bash scripts/release/build-multi-relay-macos.sh
```

脚本安装项目所用的 Rust 工具链和依赖，构建同时包含 Apple 芯片与 Intel 架构的应用，校验应用和内置 CLI 的架构，并挂载生成的 DMG 校验内容。成品和 SHA-256 校验文件位于 `target/mac-release/`。

打开 DMG 后，将 **Cockpit Tools Multi-Relay** 拖入 **应用程序**。脚本默认使用临时签名，首次启动可能需要在 macOS 的「隐私与安全性」中确认打开。
