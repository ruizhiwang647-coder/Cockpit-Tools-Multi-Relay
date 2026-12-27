# 发布 Windows x64 应用内更新

从 1.5.20 开始，客户端在用户点击下载后读取对应正式版标签下的 latest.json。客户端只接受高于当前版本的稳定版，检查下载地址、Tauri 签名及签名内的版本号。用户确认后，NSIS 才会覆盖安装并重启。

1. 同步版本号并构建 Windows x64 NSIS 安装包。解包验证程序版本，在隔离环境中验证启动。将确认过的安装包放入独立发布目录，文件名按下例替换版本号。
2. 使用与 tauri.conf.json 中公钥配对的私钥。脚本默认读取当前 Windows 用户目录 .tauri 下的 cockpit-multi-relay-updater.dpapi 和同名 .pub 文件。也可以在受信任的发布环境中通过 TAURI_SIGNING_PRIVATE_KEY 和 TAURI_SIGNING_PRIVATE_KEY_PASSWORD 提供密钥。将私钥单独加密备份并限制访问，勿提交、上传到发布页或写入构建日志。Windows 用户保护的文件无法直接迁移到其他电脑。
3. 在仓库根目录执行签名脚本，使用支持 --app-version 的 Tauri CLI。签名后不要改动安装包。

~~~powershell
.\scripts\release\sign-multi-relay-update.ps1 -Installer .\out\Cockpit-Tools-Multi-Relay-1.5.20-x64-setup.exe
~~~

4. 在对应的 v1.5.20 标签创建草稿，填写「本次更新」列表并上传安装包、.exe.sig 和 latest.json。客户端通过清单内的签名验证安装包。用应用内置公钥验证签名，核对上传文件的 SHA-256 后再发布为最新正式版。
5. 确认未登录用户能访问清单和安装包。若未提供签名清单，客户端仍保留 GitHub 手动下载入口。若私钥丢失，则需用户手动安装内置新公钥的版本。
