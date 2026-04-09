pub mod git_layer;

#[derive(Default)]
struct AppState {
    auto_commit_manager: git_layer::AutoCommitManager,
}

#[tauri::command]
fn healthcheck() -> &'static str {
    "ok"
}

#[tauri::command]
fn repo_init(path: String) -> Result<git_layer::RepoInfo, String> {
    git_layer::repo_init(&path)
}

#[tauri::command]
fn repo_open(path: String) -> Result<git_layer::RepoInfo, String> {
    git_layer::repo_open(&path)
}

#[tauri::command]
fn repo_files(repo_path: String) -> Result<Vec<String>, String> {
    git_layer::repo_files(&repo_path)
}

#[tauri::command]
fn file_read(repo_path: String, file_path: String) -> Result<git_layer::FileReadResponse, String> {
    git_layer::file_read(&repo_path, &file_path)
}

#[tauri::command]
fn file_write(
    state: tauri::State<'_, AppState>,
    repo_path: String,
    file_path: String,
    contents: String,
    auto_commit: Option<git_layer::AutoCommitConfig>,
) -> Result<git_layer::FileWriteResponse, String> {
    git_layer::file_write(
        &repo_path,
        &file_path,
        &contents,
        auto_commit,
        &state.auto_commit_manager,
    )
}

#[tauri::command]
fn file_write_binary(
    state: tauri::State<'_, AppState>,
    repo_path: String,
    file_path: String,
    bytes: Vec<u8>,
    auto_commit: Option<git_layer::AutoCommitConfig>,
) -> Result<git_layer::FileWriteResponse, String> {
    git_layer::file_write_bytes(
        &repo_path,
        &file_path,
        &bytes,
        auto_commit,
        &state.auto_commit_manager,
    )
}

#[tauri::command]
fn repo_status(repo_path: String) -> Result<git_layer::RepoStatusResponse, String> {
    git_layer::repo_status(&repo_path)
}

#[tauri::command]
fn repo_commit(repo_path: String, message: String) -> Result<git_layer::CommitResponse, String> {
    git_layer::repo_commit(&repo_path, &message)
}

#[tauri::command]
fn repo_log(
    repo_path: String,
    limit: Option<usize>,
) -> Result<Vec<git_layer::CommitLogEntry>, String> {
    git_layer::repo_log(&repo_path, limit)
}

pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            healthcheck,
            repo_init,
            repo_open,
            repo_files,
            file_read,
            file_write,
            file_write_binary,
            repo_status,
            repo_commit,
            repo_log
        ])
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
