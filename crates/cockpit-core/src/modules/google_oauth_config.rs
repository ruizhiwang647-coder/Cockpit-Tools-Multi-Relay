/// Read user-owned Google OAuth credentials without embedding upstream client secrets.
pub(crate) fn client_config(prefix: &str) -> Result<(String, String), String> {
    let read = |suffix: &str| -> Result<String, String> {
        let name = format!("{prefix}_OAUTH_CLIENT_{suffix}");
        std::env::var(&name)
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .ok_or_else(|| format!("未配置 Google OAuth。请设置环境变量 {name} 后重新启动 RelayShift。"))
    };
    Ok((read("ID")?, read("SECRET")?))
}
