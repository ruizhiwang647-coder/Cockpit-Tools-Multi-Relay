# Google OAuth 自行配置

Cockpit Tools Multi-Relay 的 Antigravity 与 Gemini 桌面版 Google 登录使用用户自行提供的 OAuth 客户端。发布源码和新安装包会移除上游内置的 Google OAuth 客户端 ID 与客户端密钥。

在 Google Cloud 中创建适用于桌面应用的 OAuth 客户端，并配置所需 API、同意屏幕及测试用户。Google 对账号、应用权限和 scope 的审核可能限制服务可用性。

在运行 Cockpit Tools Multi-Relay 的当前用户环境中设置对应变量，并完全退出后重新启动应用。

| 功能 | 客户端 ID | 客户端密钥 |
| --- | --- | --- |
| Antigravity 登录、刷新与 ACP 集成 | `ANTIGRAVITY_OAUTH_CLIENT_ID` | `ANTIGRAVITY_OAUTH_CLIENT_SECRET` |
| Gemini 桌面版登录与刷新 | `GEMINI_DESKTOP_OAUTH_CLIENT_ID` | `GEMINI_DESKTOP_OAUTH_CLIENT_SECRET` |

Windows 可在“编辑账户的环境变量”中添加变量。macOS 可从已设置上述变量的终端启动应用主程序，以便应用继承配置。

缺少变量时，相关授权或刷新操作会提示需要设置的变量名称。已有令牌的续期需要与其签发时一致的 OAuth 客户端。更换客户端后需要重新授权相关账号。

多中转站 API Key、Codex 配置导入和中转站连接测试继续使用各中转站自己的配置。
