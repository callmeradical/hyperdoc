#[tauri::command]
fn healthcheck() -> &'static str {
  "ok"
}

pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![healthcheck])
    .run(tauri::generate_context!())
    .expect("failed to run Hyperdoc Tauri application");
}

#[cfg(test)]
mod tests {
  use super::healthcheck;

  #[test]
  fn healthcheck_returns_ok() {
    assert_eq!(healthcheck(), "ok");
  }
}
