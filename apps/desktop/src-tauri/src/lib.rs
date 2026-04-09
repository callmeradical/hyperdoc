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
fn repo_clone(remote_url: String, destination_path: String) -> Result<git_layer::RepoInfo, String> {
    git_layer::repo_clone(&remote_url, &destination_path)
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
fn repo_pull(repo_path: String) -> Result<git_layer::RepoPullResponse, String> {
    git_layer::repo_pull(&repo_path)
}

#[tauri::command]
fn repo_push(repo_path: String) -> Result<git_layer::RepoPushResponse, String> {
    git_layer::repo_push(&repo_path)
}

#[tauri::command]
fn repo_commit(repo_path: String, message: String) -> Result<git_layer::CommitResponse, String> {
    git_layer::repo_commit(&repo_path, &message)
}

#[tauri::command]
fn repo_branch_list(repo_path: String) -> Result<Vec<git_layer::RepoBranch>, String> {
    git_layer::repo_branch_list(&repo_path)
}

#[tauri::command]
fn repo_branch_create(
    repo_path: String,
    branch_name: String,
    switch_after_create: Option<bool>,
) -> Result<git_layer::RepoBranchChangeResponse, String> {
    git_layer::repo_branch_create(
        &repo_path,
        &branch_name,
        switch_after_create.unwrap_or(true),
    )
}

#[tauri::command]
fn repo_branch_switch(
    repo_path: String,
    branch_name: String,
) -> Result<git_layer::RepoBranchChangeResponse, String> {
    git_layer::repo_branch_switch(&repo_path, &branch_name)
}

#[tauri::command]
fn repo_log(
    repo_path: String,
    limit: Option<usize>,
) -> Result<Vec<git_layer::CommitLogEntry>, String> {
    git_layer::repo_log(&repo_path, limit)
}

#[tauri::command]
fn repo_file_log(
    repo_path: String,
    file_path: String,
    limit: Option<usize>,
) -> Result<Vec<git_layer::CommitLogEntry>, String> {
    git_layer::repo_file_log(&repo_path, &file_path, limit)
}

#[tauri::command]
fn repo_file_diff(
    repo_path: String,
    file_path: String,
    commit_hash: String,
) -> Result<git_layer::FileDiffResponse, String> {
    git_layer::repo_file_diff(&repo_path, &file_path, &commit_hash)
}

pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            healthcheck,
            repo_init,
            repo_open,
            repo_clone,
            repo_files,
            file_read,
            file_write,
            file_write_binary,
            repo_status,
            repo_pull,
            repo_push,
            repo_commit,
            repo_branch_list,
            repo_branch_create,
            repo_branch_switch,
            repo_log,
            repo_file_log,
            repo_file_diff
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
