use git2::Repository;
use hyperdoc_desktop_lib::git_layer::{
    file_write, file_write_bytes, repo_commit, repo_files, repo_init, repo_log, repo_open,
    repo_status, AutoCommitConfig, AutoCommitManager, AutoCommitOutcome,
};
use std::fs;
use std::path::Path;
use std::thread;
use std::time::Duration;
use tempfile::{tempdir, TempDir};

fn disabled_auto_commit() -> AutoCommitConfig {
    AutoCommitConfig {
        enabled: false,
        debounce_ms: 100,
        message_template: String::from("unused"),
    }
}

fn enabled_auto_commit(template: &str, debounce_ms: u64) -> AutoCommitConfig {
    AutoCommitConfig {
        enabled: true,
        debounce_ms,
        message_template: String::from(template),
    }
}

fn init_repo() -> (TempDir, String, AutoCommitManager) {
    let temp_dir = tempdir().expect("create tempdir");
    let repo_path = temp_dir.path().to_string_lossy().to_string();
    repo_init(&repo_path).expect("init repository");
    (temp_dir, repo_path, AutoCommitManager::default())
}

fn commit_file(
    repo_path: &str,
    manager: &AutoCommitManager,
    file_path: &str,
    contents: &str,
    message: &str,
) {
    let write_response = file_write(
        repo_path,
        file_path,
        contents,
        Some(disabled_auto_commit()),
        manager,
    )
    .expect("write file");

    assert_eq!(write_response.path, file_path);

    repo_commit(repo_path, message).expect("commit changes");
}

fn head_file_contents(repo_path: &str, file_path: &str) -> String {
    let repo = Repository::open(repo_path).expect("open repo");
    let commit = repo
        .head()
        .expect("resolve head")
        .peel_to_commit()
        .expect("peel head commit");

    let tree = commit.tree().expect("commit tree");
    let entry = tree
        .get_path(Path::new(file_path))
        .expect("file in commit tree");
    let blob = entry
        .to_object(&repo)
        .expect("tree entry to object")
        .peel_to_blob()
        .expect("object to blob");

    String::from_utf8(blob.content().to_vec()).expect("blob is utf-8")
}

#[test]
fn init_and_open_repository_returns_expected_metadata() {
    let (_temp_dir, repo_path, _manager) = init_repo();
    let canonical_repo_path = fs::canonicalize(&repo_path).expect("canonical repo path");

    let init_info = repo_init(&repo_path).expect("re-init repository");
    assert_eq!(
        fs::canonicalize(&init_info.root_path).expect("canonical init root path"),
        canonical_repo_path
    );
    assert_eq!(init_info.current_branch, None);
    assert!(!init_info.detached_head);

    let open_info = repo_open(&repo_path).expect("open repository");
    assert_eq!(
        fs::canonicalize(&open_info.root_path).expect("canonical open root path"),
        canonical_repo_path
    );

    let status = repo_status(&repo_path).expect("repo status");
    assert_eq!(status.entries.len(), 0);
    assert!(!status.has_conflicts);
}

#[test]
fn status_commit_and_log_cover_basic_responses() {
    let (_temp_dir, repo_path, manager) = init_repo();

    let write_response = file_write(
        &repo_path,
        "README.md",
        "# Hyperdoc\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write markdown");

    assert_eq!(write_response.path, "README.md");
    assert_eq!(write_response.auto_commit, AutoCommitOutcome::Disabled);

    let pre_commit_status = repo_status(&repo_path).expect("status before commit");
    assert!(pre_commit_status
        .entries
        .iter()
        .any(|entry| entry.path == "README.md"));

    let commit = repo_commit(&repo_path, "Add README").expect("commit README");
    assert_eq!(commit.message, "Add README");
    assert!(commit.changed_files.iter().any(|path| path == "README.md"));

    let post_commit_status = repo_status(&repo_path).expect("status after commit");
    assert_eq!(post_commit_status.entries.len(), 0);

    let log_entries = repo_log(&repo_path, Some(10)).expect("repo log");
    assert_eq!(log_entries.len(), 1);
    assert_eq!(log_entries[0].message, "Add README");
    assert!(log_entries[0]
        .changed_files
        .iter()
        .any(|path| path == "README.md"));
}

#[test]
fn repo_files_lists_markdown_files_from_nested_directories() {
    let (_temp_dir, repo_path, manager) = init_repo();

    file_write(
        &repo_path,
        "README.md",
        "# Root doc\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write README");

    file_write(
        &repo_path,
        "docs/spec.md",
        "# Nested doc\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write nested markdown");

    file_write(
        &repo_path,
        "docs/notes.txt",
        "not markdown\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write non-markdown file");

    let files = repo_files(&repo_path).expect("list repository files");
    assert_eq!(files, vec![String::from("README.md"), String::from("docs/spec.md")]);
}

#[test]
fn binary_file_write_persists_raw_bytes_and_tracks_status() {
    let (temp_dir, repo_path, manager) = init_repo();

    let bytes = vec![0_u8, 159, 146, 150, 255, 1, 2, 3];
    let write_response = file_write_bytes(
        &repo_path,
        "assets/diagram.png",
        &bytes,
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write binary file");

    assert_eq!(write_response.path, "assets/diagram.png");
    assert_eq!(write_response.bytes_written, bytes.len());
    assert_eq!(write_response.auto_commit, AutoCommitOutcome::Disabled);

    let written_bytes =
        fs::read(temp_dir.path().join("assets/diagram.png")).expect("read persisted binary file");
    assert_eq!(written_bytes, bytes);

    let status = repo_status(&repo_path).expect("status after binary write");
    assert!(status
        .entries
        .iter()
        .any(|entry| entry.path == "assets/diagram.png"));
}

#[test]
fn save_debounce_creates_exactly_one_auto_commit_with_latest_content() {
    let (_temp_dir, repo_path, manager) = init_repo();

    commit_file(
        &repo_path,
        &manager,
        "README.md",
        "# Hyperdoc\n\nInitial\n",
        "Initial README",
    );

    let baseline_log_len = repo_log(&repo_path, Some(20)).expect("baseline log").len();

    let first_save = file_write(
        &repo_path,
        "README.md",
        "# Hyperdoc\n\nFirst edit\n",
        Some(enabled_auto_commit("Auto-save {{file_path}}", 160)),
        &manager,
    )
    .expect("first save");

    assert!(matches!(
        first_save.auto_commit,
        AutoCommitOutcome::Scheduled { .. }
    ));

    thread::sleep(Duration::from_millis(40));

    let second_save = file_write(
        &repo_path,
        "README.md",
        "# Hyperdoc\n\nSecond edit\n",
        Some(enabled_auto_commit("Auto-save {{file_path}}", 160)),
        &manager,
    )
    .expect("second save");

    assert!(matches!(
        second_save.auto_commit,
        AutoCommitOutcome::Scheduled { .. }
    ));

    thread::sleep(Duration::from_millis(400));

    let log_entries = repo_log(&repo_path, Some(20)).expect("repo log after debounce");
    assert_eq!(log_entries.len(), baseline_log_len + 1);
    assert_eq!(log_entries[0].message, "Auto-save README.md");
    assert_eq!(
        head_file_contents(&repo_path, "README.md"),
        "# Hyperdoc\n\nSecond edit\n"
    );
}

#[test]
fn auto_commit_blocks_when_merge_conflict_markers_are_present() {
    let (_temp_dir, repo_path, manager) = init_repo();

    commit_file(
        &repo_path,
        &manager,
        "README.md",
        "# Hyperdoc\n\nResolved\n",
        "Initial README",
    );

    let baseline_log_len = repo_log(&repo_path, Some(20)).expect("baseline log").len();

    let conflict_body = "<<<<<<< HEAD\nlocal\n=======\nremote\n>>>>>>> feature\n";
    let response = file_write(
        &repo_path,
        "README.md",
        conflict_body,
        Some(enabled_auto_commit("Auto-save {{file_path}}", 120)),
        &manager,
    )
    .expect("write conflict markers");

    match response.auto_commit {
        AutoCommitOutcome::Blocked {
            reason,
            remediation,
        } => {
            assert!(reason.contains("merge conflict markers"));
            assert!(remediation.contains("Resolve the conflict sections"));
        }
        other => panic!("expected blocked auto-commit, found: {other:?}"),
    }

    thread::sleep(Duration::from_millis(250));

    let log_entries = repo_log(&repo_path, Some(20)).expect("log after blocked auto-commit");
    assert_eq!(log_entries.len(), baseline_log_len);
}

#[test]
fn auto_commit_blocks_when_head_is_detached() {
    let (_temp_dir, repo_path, manager) = init_repo();

    commit_file(
        &repo_path,
        &manager,
        "README.md",
        "# Hyperdoc\n\nBaseline\n",
        "Initial README",
    );

    let repo = Repository::open(&repo_path).expect("open repo");
    let head_oid = repo
        .head()
        .expect("resolve head")
        .target()
        .expect("head target oid");
    repo.set_head_detached(head_oid)
        .expect("detach repository head");

    let baseline_log_len = repo_log(&repo_path, Some(20)).expect("baseline log").len();

    let response = file_write(
        &repo_path,
        "README.md",
        "# Hyperdoc\n\nDetached edit\n",
        Some(enabled_auto_commit("Auto-save {{file_path}}", 100)),
        &manager,
    )
    .expect("save while detached");

    match response.auto_commit {
        AutoCommitOutcome::Blocked {
            reason,
            remediation,
        } => {
            assert!(reason.contains("detached HEAD"));
            assert!(remediation.contains("Check out or create a branch"));
        }
        other => panic!("expected blocked auto-commit, found: {other:?}"),
    }

    thread::sleep(Duration::from_millis(250));

    let log_entries = repo_log(&repo_path, Some(20)).expect("log after detached save");
    assert_eq!(log_entries.len(), baseline_log_len);
}
