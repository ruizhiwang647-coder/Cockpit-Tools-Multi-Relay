use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};
use toml_edit::Document;
use url::Url;

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RelayCodex {
    model: Option<String>,
    review_model: Option<String>,
    catalog_url: Option<String>,
    actor_header: Option<String>,
    wire_api: Option<String>,
    requires_openai_auth: Option<bool>,
    api_key_model_discovery: Option<bool>,
    image_generation: Option<bool>,
    goals: Option<bool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayImport {
    name: String,
    base_url: String,
    api_key: Option<String>,
    codex: RelayCodex,
}

fn endpoint(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw).map_err(|_| "endpoint")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || raw.contains('\\')
        || raw.chars().any(char::is_whitespace)
    {
        return Err("endpoint".into());
    }
    Ok(url)
}

fn catalog(base: &Url, custom: Option<&str>) -> Result<Url, String> {
    let Some(value) = custom else {
        return endpoint(&format!("{}/models", base.as_str().trim_end_matches('/')));
    };
    let url = endpoint(value)?;
    if url.origin() != base.origin() {
        return Err("origin".into());
    }
    Ok(url)
}

// Never return parser diagnostics: a source line can contain a bearer token.
#[tauri::command]
pub fn parse_relay_toml(text: String) -> Result<RelayImport, String> {
    if text.len() > 512 * 1024 {
        return Err("large".into());
    }
    let raw = text.trim_start_matches('\u{feff}').trim();
    let raw = raw
        .strip_prefix("\x60\x60\x60")
        .and_then(|v| v.split_once('\n'))
        .and_then(|(_, body)| body.trim_end().strip_suffix("\x60\x60\x60"))
        .unwrap_or(raw);
    let doc = raw.parse::<Document>().map_err(|_| "syntax")?;
    let providers = doc
        .get("model_providers")
        .and_then(|v| v.as_table_like())
        .ok_or("provider")?;
    let id = match doc.get("model_provider") {
        Some(item) => item.as_str().ok_or("provider")?,
        None if providers.len() == 1 => providers.iter().next().ok_or("provider")?.0,
        None => return Err("provider".into()),
    };
    let provider = providers
        .get(id)
        .and_then(|v| v.as_table_like())
        .ok_or("provider")?;
    let field = |name: &str| {
        provider
            .get(name)
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(String::from)
    };
    let root = |name: &str| {
        doc.get(name)
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(String::from)
    };
    let feature = |name: &str| doc.get("features")?.get(name)?.as_bool();
    let base = endpoint(&field("base_url").ok_or("endpoint")?)?;
    let catalog_url = field("model_catalog_url");
    catalog(&base, catalog_url.as_deref())?;
    let wire_api = field("wire_api");
    if !matches!(
        wire_api.as_deref(),
        None | Some("responses" | "chat" | "chat_completions")
    ) {
        return Err("wire".into());
    }
    // Do not execute env_key, credential commands, or arbitrary headers from pasted text.
    let actor_header = provider
        .get("http_headers")
        .and_then(|h| h.get("x-openai-actor-authorization"))
        .and_then(|v| v.as_str())
        .filter(|v| *v == "local-image-extension")
        .map(String::from);
    Ok(RelayImport {
        name: field("name").unwrap_or_else(|| id.to_owned()),
        base_url: base.as_str().trim_end_matches('/').to_owned(),
        api_key: field("experimental_bearer_token").or_else(|| field("api_key")),
        codex: RelayCodex {
            model: root("model"),
            review_model: root("review_model"),
            catalog_url,
            actor_header,
            wire_api,
            requires_openai_auth: provider
                .get("requires_openai_auth")
                .and_then(|v| v.as_bool()),
            api_key_model_discovery: feature("api_key_model_discovery"),
            image_generation: feature("image_generation"),
            goals: feature("goals"),
        },
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayCheck {
    status: u16,
    latency_ms: u128,
    models: Vec<String>,
}

fn request_error(err: reqwest::Error) -> String {
    if err.is_timeout() {
        "timeout"
    } else {
        "network"
    }
    .into()
}

#[tauri::command]
pub async fn check_api_relay(
    base_url: String,
    api_key: String,
    catalog_url: Option<String>,
    actor_header: Option<String>,
) -> Result<RelayCheck, String> {
    let target = catalog(&endpoint(&base_url)?, catalog_url.as_deref())?;
    if api_key.trim().is_empty() || !api_key.trim().bytes().all(|b| b.is_ascii_graphic()) {
        return Err("key".into());
    }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(request_error)?;
    let mut request = client.get(target).bearer_auth(api_key.trim());
    if actor_header.as_deref() == Some("local-image-extension") {
        request = request.header("x-openai-actor-authorization", "local-image-extension");
    }
    let start = Instant::now();
    let mut response = request.send().await.map_err(request_error)?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("http_{}", status.as_u16()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(request_error)? {
        if bytes.len() + chunk.len() > 4 * 1024 * 1024 {
            return Err("large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    let body: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| "format")?;
    let rows = body["data"]
        .as_array()
        .or_else(|| body["models"].as_array())
        .or_else(|| body.as_array())
        .ok_or("format")?;
    let models: Vec<_> = rows
        .iter()
        .filter_map(|v| {
            v.as_str()
                .or_else(|| v["id"].as_str())
                .or_else(|| v["slug"].as_str())
        })
        .map(str::trim)
        .filter(|id| !id.is_empty() && id.len() <= 256 && !id.contains(api_key.trim()))
        .map(String::from)
        .collect();
    if !rows.is_empty() && models.is_empty() {
        return Err("format".into());
    }
    Ok(RelayCheck {
        status: status.as_u16(),
        latency_ms: start.elapsed().as_millis(),
        models,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relay_selects_only_active_provider() {
        let config = r#"model_provider = "second"
model = "demo"
[model_providers.first]
base_url = "https://unused.example"
experimental_bearer_token = "different"
[model_providers.second]
base_url = "https://relay.example/v1/"
experimental_bearer_token = "dummy"
http_headers = { "x-openai-actor-authorization" = "local-image-extension" }
[features]
image_generation=true"#;
        let item = parse_relay_toml(config.to_owned()).unwrap();
        assert_eq!(item.api_key.as_deref(), Some("dummy"));
        assert_eq!(item.codex.model.as_deref(), Some("demo"));
        assert_eq!(item.codex.image_generation, Some(true));
        assert!(item.codex.actor_header.is_some());
        assert_eq!(item.base_url, "https://relay.example/v1");
        assert!(parse_relay_toml(config.replace("second\"", "unknown\"")).is_err());
    }

    #[test]
    fn relay_rejects_cross_origin_and_redacts_errors() {
        let base = endpoint("https://relay.example/v1").unwrap();
        assert!(catalog(&base, Some("https://other.example/v1/models")).is_err());
        assert!(catalog(&base, Some("http://relay.example/models")).is_err());
        assert!(endpoint("https://user@relay.example").is_err());
        assert_eq!(
            parse_relay_toml("token = \"secret".into()).err().as_deref(),
            Some("syntax")
        );
    }
}
