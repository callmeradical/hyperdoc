use git2::Repository;
use rorschach_md_lib::git_layer::{
    file_write, file_write_bytes, repo_branch_create, repo_branch_list, repo_branch_switch,
    repo_clone, repo_commit, repo_file_diff, repo_file_log, repo_files, repo_init, repo_log,
    repo_open, repo_pull, repo_push, repo_status, AutoCommitConfig, AutoCommitManager,
    AutoCommitOutcome, RepoPullStatus, RepoPushStatus,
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

fn setup_remote_fixture() -> (TempDir, String, String) {
    let fixture_dir = tempdir().expect("create remote fixture tempdir");
    let remote_path = fixture_dir.path().join("origin.git");
    Repository::init_bare(&remote_path).expect("init bare remote");

    let seed_path = fixture_dir.path().join("seed");
    fs::create_dir_all(&seed_path).expect("create seed directory");
    let manager = AutoCommitManager::default();
    let seed_repo_path = seed_path.to_string_lossy().to_string();
    repo_init(&seed_repo_path).expect("init seed repository");
    file_write(
        &seed_repo_path,
        "README.md",
        "# Seed\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write seed README");
    repo_commit(&seed_repo_path, "Initial seed commit").expect("commit seed README");

    let seed_repo = Repository::open(&seed_repo_path).expect("open seed repo");
    let branch_name = seed_repo
        .head()
        .expect("seed head")
        .shorthand()
        .expect("seed branch shorthand")
        .to_string();

    let remote_url = remote_path.to_string_lossy().to_string();
    let mut remote = seed_repo
        .remote("origin", &remote_url)
        .expect("configure seed remote");
    let local_reference_name = format!("refs/heads/{branch_name}");
    let refspec = format!("{local_reference_name}:{local_reference_name}");
    remote
        .push(&[&refspec], None)
        .expect("push seed commit to bare remote");

    (fixture_dir, remote_url, branch_name)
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
        "# rorschach.md\n",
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
    assert_eq!(
        files,
        vec![String::from("README.md"), String::from("docs/spec.md")]
    );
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
        "# rorschach.md\n\nInitial\n",
        "Initial README",
    );

    let baseline_log_len = repo_log(&repo_path, Some(20)).expect("baseline log").len();

    let first_save = file_write(
        &repo_path,
        "README.md",
        "# rorschach.md\n\nFirst edit\n",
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
        "# rorschach.md\n\nSecond edit\n",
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
        "# rorschach.md\n\nSecond edit\n"
    );
}

#[test]
fn auto_commit_blocks_when_merge_conflict_markers_are_present() {
    let (_temp_dir, repo_path, manager) = init_repo();

    commit_file(
        &repo_path,
        &manager,
        "README.md",
        "# rorschach.md\n\nResolved\n",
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
        "# rorschach.md\n\nBaseline\n",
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
        "# rorschach.md\n\nDetached edit\n",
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

#[test]
fn clone_branch_and_file_history_workflow_succeeds() {
    let (fixture_dir, remote_url, _seed_branch) = setup_remote_fixture();
    let clone_path = fixture_dir.path().join("clone-workflow");
    let clone_repo_path = clone_path.to_string_lossy().to_string();
    let manager = AutoCommitManager::default();

    let clone_info = repo_clone(&remote_url, &clone_repo_path).expect("clone repository");
    assert_eq!(
        fs::canonicalize(&clone_info.root_path).expect("canonical clone root"),
        fs::canonicalize(&clone_repo_path).expect("canonical clone path")
    );

    let listed_branches = repo_branch_list(&clone_repo_path).expect("list branches");
    assert!(!listed_branches.is_empty());
    assert!(listed_branches.iter().any(|branch| branch.is_current));

    let branch_change = repo_branch_create(&clone_repo_path, "draft/spec-v2", true)
        .expect("create and switch branch");
    assert_eq!(branch_change.current_branch, "draft/spec-v2");

    let switched = repo_branch_switch(&clone_repo_path, "draft/spec-v2").expect("switch branch");
    assert_eq!(switched.current_branch, "draft/spec-v2");

    file_write(
        &clone_repo_path,
        "docs/spec.md",
        "# Draft Spec v2\n\nUpdated from workflow test.\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write branch file");
    repo_commit(&clone_repo_path, "Draft spec v2").expect("commit draft file");

    let push_response = repo_push(&clone_repo_path).expect("push draft branch");
    assert_eq!(push_response.status, RepoPushStatus::Pushed);

    let remote_repo = Repository::open_bare(&remote_url).expect("open bare remote");
    assert!(remote_repo
        .find_reference("refs/heads/draft/spec-v2")
        .is_ok());

    let file_log = repo_file_log(&clone_repo_path, "docs/spec.md", Some(10)).expect("file log");
    assert!(!file_log.is_empty());
    assert_eq!(file_log[0].message, "Draft spec v2");

    let file_diff =
        repo_file_diff(&clone_repo_path, "docs/spec.md", &file_log[0].hash).expect("file diff");
    assert_eq!(file_diff.file_path, "docs/spec.md");
    assert!(file_diff.patch.contains("Draft Spec v2"));
}

#[test]
fn push_and_pull_sync_between_two_local_clones() {
    let (fixture_dir, remote_url, _seed_branch) = setup_remote_fixture();
    let clone_a_path = fixture_dir.path().join("clone-a");
    let clone_b_path = fixture_dir.path().join("clone-b");
    let clone_a_repo_path = clone_a_path.to_string_lossy().to_string();
    let clone_b_repo_path = clone_b_path.to_string_lossy().to_string();
    let manager = AutoCommitManager::default();

    repo_clone(&remote_url, &clone_a_repo_path).expect("clone A");
    repo_clone(&remote_url, &clone_b_repo_path).expect("clone B");

    file_write(
        &clone_a_repo_path,
        "README.md",
        "# Seed\n\nUpdated by clone A.\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write README in clone A");
    repo_commit(&clone_a_repo_path, "Clone A update").expect("commit clone A update");

    let push_response = repo_push(&clone_a_repo_path).expect("push clone A update");
    assert_eq!(push_response.status, RepoPushStatus::Pushed);

    let pull_response = repo_pull(&clone_b_repo_path).expect("pull into clone B");
    assert!(matches!(
        pull_response.status,
        RepoPullStatus::FastForwarded | RepoPullStatus::UpToDate
    ));

    let pulled_contents = head_file_contents(&clone_b_repo_path, "README.md");
    assert_eq!(pulled_contents, "# Seed\n\nUpdated by clone A.\n");
}

#[test]
fn non_fast_forward_push_returns_remediation_and_keeps_local_commit() {
    let (fixture_dir, remote_url, _seed_branch) = setup_remote_fixture();
    let clone_a_path = fixture_dir.path().join("clone-a-nff");
    let clone_b_path = fixture_dir.path().join("clone-b-nff");
    let clone_a_repo_path = clone_a_path.to_string_lossy().to_string();
    let clone_b_repo_path = clone_b_path.to_string_lossy().to_string();
    let manager = AutoCommitManager::default();

    repo_clone(&remote_url, &clone_a_repo_path).expect("clone A");
    repo_clone(&remote_url, &clone_b_repo_path).expect("clone B");

    file_write(
        &clone_a_repo_path,
        "README.md",
        "# Seed\n\nChange from clone A.\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write clone A change");
    repo_commit(&clone_a_repo_path, "Clone A commit").expect("commit clone A change");
    repo_push(&clone_a_repo_path).expect("push clone A change");

    file_write(
        &clone_b_repo_path,
        "README.md",
        "# Seed\n\nConflicting change from clone B.\n",
        Some(disabled_auto_commit()),
        &manager,
    )
    .expect("write clone B change");
    repo_commit(&clone_b_repo_path, "Clone B commit").expect("commit clone B change");

    let rejected_push = repo_push(&clone_b_repo_path).expect("non-fast-forward push response");
    assert_eq!(rejected_push.status, RepoPushStatus::RejectedNonFastForward);
    assert!(rejected_push
        .message
        .to_lowercase()
        .contains("push rejected"));
    assert!(rejected_push
        .remediation
        .as_deref()
        .unwrap_or("")
        .contains("Pull the latest remote commits"));

    let local_log = repo_log(&clone_b_repo_path, Some(10)).expect("clone B log");
    assert_eq!(local_log[0].message, "Clone B commit");
    assert_eq!(
        head_file_contents(&clone_b_repo_path, "README.md"),
        "# Seed\n\nConflicting change from clone B.\n"
    );
}
