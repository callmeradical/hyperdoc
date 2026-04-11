pub mod export_layer;
pub mod git_layer;

use serde::Serialize;
use tauri::menu::{MenuBuilder, SubmenuBuilder};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

#[derive(Default)]
struct AppState {
    auto_commit_manager: git_layer::AutoCommitManager,
}

const MENU_NEW_WINDOW_ID: &str = "rorschach.menu.new-window";
const MENU_EXPORT_HTML_ID: &str = "rorschach.menu.export-html";
const MENU_EXPORT_PDF_ID: &str = "rorschach.menu.export-pdf";

#[derive(Debug, Clone, Serialize)]
struct MenuActionPayload {
    action: String,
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
fn file_delete(repo_path: String, file_path: String) -> Result<(), String> {
    git_layer::file_delete(&repo_path, &file_path)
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

#[tauri::command]
fn export_document(
    markdown: String,
    file_path_hint: String,
    format: String,
) -> Result<export_layer::ExportDocumentResponse, String> {
    let resolved_format = export_layer::ExportFormat::try_from(format.as_str())?;
    export_layer::export_document(&markdown, &file_path_hint, resolved_format)
}

#[tauri::command]
fn pick_folder() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new()
        .set_title("Choose project repository")
        .pick_folder()
        .map(|p| p.to_string_lossy().into_owned()))
}

#[tauri::command]
fn detect_ssh_keys() -> Result<git_layer::SshKeyStatus, String> {
    git_layer::detect_ssh_keys()
}

#[tauri::command]
fn check_for_updates() -> String {
    "Auto-update integration point is configured. Set updater endpoints + signing keys in release CI to enable update checks."
        .to_string()
}

fn build_app_menu<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri::Result<tauri::menu::Menu<R>> {
    let file_menu = SubmenuBuilder::new(app, "File")
        .text(MENU_NEW_WINDOW_ID, "New Window")
        .separator()
        .text(MENU_EXPORT_HTML_ID, "Export HTML…")
        .text(MENU_EXPORT_PDF_ID, "Export PDF…")
        .separator()
        .close_window()
        .quit()
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;

    let window_menu = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize()
        .fullscreen()
        .build()?;

    let help_menu = SubmenuBuilder::new(app, "Help")
        .about(None::<tauri::menu::AboutMetadata<'_>>)
        .build()?;

    MenuBuilder::new(app)
        .item(&file_menu)
        .item(&edit_menu)
        .item(&window_menu)
        .item(&help_menu)
        .build()
}

fn create_additional_window<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<(), String> {
    let mut next_index = 1usize;
    let next_label = loop {
        let label = format!("workspace-{next_index}");
        if app.get_webview_window(&label).is_none() {
            break label;
        }
        next_index += 1;
    };

    WebviewWindowBuilder::new(app, next_label, WebviewUrl::default())
        .title("rorschach.md")
        .inner_size(1280.0, 800.0)
        .resizable(true)
        .build()
        .map_err(|error| format!("Unable to create new workspace window: {error}"))?;

    Ok(())
}

fn handle_menu_event<R: tauri::Runtime>(app: &tauri::AppHandle<R>, event: tauri::menu::MenuEvent) {
    let menu_id = event.id().0.as_str();
    match menu_id {
        MENU_NEW_WINDOW_ID => {
            if let Err(error) = create_additional_window(app) {
                eprintln!("{error}");
            }
        }
        MENU_EXPORT_HTML_ID => {
            let payload = MenuActionPayload {
                action: "export-html".to_string(),
            };
            if let Err(error) = app.emit("rorschach://menu", payload) {
                eprintln!("Unable to emit export HTML menu event: {error}");
            }
        }
        MENU_EXPORT_PDF_ID => {
            let payload = MenuActionPayload {
                action: "export-pdf".to_string(),
            };
            if let Err(error) = app.emit("rorschach://menu", payload) {
                eprintln!("Unable to emit export PDF menu event: {error}");
            }
        }
        _ => {}
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .setup(|app| {
            let app_menu = build_app_menu(app.handle())?;
            app.set_menu(app_menu)?;
            Ok(())
        })
        .on_menu_event(handle_menu_event)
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
            file_delete,
            repo_status,
            repo_pull,
            repo_push,
            repo_commit,
            repo_branch_list,
            repo_branch_create,
            repo_branch_switch,
            repo_log,
            repo_file_log,
            repo_file_diff,
            export_document,
            pick_folder,
            detect_ssh_keys,
            check_for_updates
        ])
        .build(tauri::generate_context!())
        .expect("failed to build rorschach.md Tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Opened { urls } = event {
                // File association: OS opened the app with file paths
                let paths: Vec<String> = urls
                    .iter()
                    .filter_map(|url| {
                        if url.scheme() == "file" {
                            url.to_file_path().ok().map(|p| p.to_string_lossy().into_owned())
                        } else {
                            None
                        }
                    })
                    .collect();
                if !paths.is_empty() {
                    let _ = app_handle.emit("rorschach://file-open", paths);
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::healthcheck;

    #[test]
    fn healthcheck_returns_ok() {
        assert_eq!(healthcheck(), "ok");
    }
}
