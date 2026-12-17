/// Read user-owned Google OAuth credentials without embedding upstream client secrets.
pub(crate) fn client_config(prefix: &str) -> Result<(String, String), String> {
    let read = |suffix: &str| -> Result<String, String> {
        let name = format!("{prefix}_OAUTH_CLIENT_{suffix}");
        std::env::var(&name)
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .ok_or_else(|| format!("未配置 Google OAuth。请设置环境变量 {name} 后重新启动 Cockpit Tools Multi-Relay。"))
    };
    Ok((read("ID")?, read("SECRET")?))
}

#[cfg(test)]
mod tests {
    use super::client_config;

    #[test]
    fn missing_credentials_return_an_actionable_error() {
        let error = client_config("RELAYSHIFT_TEST_MISSING_CONFIG").unwrap_err();
        assert!(error.contains("RELAYSHIFT_TEST_MISSING_CONFIG_OAUTH_CLIENT_ID"));
    }

    #[test]
    fn user_credentials_are_trimmed_and_empty_secrets_are_rejected() {
        let prefix = "RELAYSHIFT_TEST_CUSTOM_CONFIG";
        let id = format!("{prefix}_OAUTH_CLIENT_ID");
        let secret = format!("{prefix}_OAUTH_CLIENT_SECRET");
        std::env::set_var(&id, "  test-client  ");
        std::env::set_var(&secret, "  test-secret  ");
        let result = client_config(prefix);
        std::env::set_var(&secret, "   ");
        let empty_secret = client_config(prefix);
        std::env::remove_var(&id);
        std::env::remove_var(&secret);
        assert_eq!(result.unwrap(), ("test-client".into(), "test-secret".into()));
        assert!(empty_secret.unwrap_err().contains(&secret));
    }
}
