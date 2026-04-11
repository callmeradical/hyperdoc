use git2::{
    build::CheckoutBuilder, BranchType, Commit, DiffFormat, DiffOptions, IndexAddOption,
    Repository, Signature, Status, StatusOptions,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const DEFAULT_AUTO_COMMIT_DEBOUNCE_MS: u64 = 500;
const DEFAULT_AUTO_COMMIT_MESSAGE_TEMPLATE: &str = "Auto-save {{file_path}} at {{timestamp}}";
const DEFAULT_REPO_LOG_LIMIT: usize = 50;
const DEFAULT_REMOTE_NAME: &str = "origin";
const NON_FAST_FORWARD_REMEDIATION: &str = "Pull the latest remote commits, rebase or merge your local branch, then push again. Your local commits are preserved and can be retried after reconciliation.";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoInfo {
    pub root_path: String,
    pub current_branch: Option<String>,
    pub detached_head: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FileReadResponse {
    pub path: String,
    pub contents: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FileWriteResponse {
    pub path: String,
    pub bytes_written: usize,
    pub auto_commit: AutoCommitOutcome,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum AutoCommitOutcome {
    Disabled,
    Scheduled {
        debounce_ms: u64,
        message_preview: String,
    },
    Blocked {
        reason: String,
        remediation: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AutoCommitConfig {
    #[serde(default = "default_auto_commit_enabled")]
    pub enabled: bool,
    #[serde(default = "default_auto_commit_debounce_ms")]
    pub debounce_ms: u64,
    #[serde(default = "default_auto_commit_message_template")]
    pub message_template: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoStatusResponse {
    pub branch: Option<String>,
    pub detached_head: bool,
    pub has_conflicts: bool,
    pub entries: Vec<RepoStatusEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoStatusEntry {
    pub path: String,
    pub states: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommitResponse {
    pub hash: String,
    pub message: String,
    pub changed_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommitLogEntry {
    pub hash: String,
    pub message: String,
    pub author: String,
    pub timestamp: i64,
    pub changed_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RepoPushStatus {
    Pushed,
    RejectedNonFastForward,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoPushResponse {
    pub status: RepoPushStatus,
    pub branch: String,
    pub message: String,
    pub remediation: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RepoPullStatus {
    FastForwarded,
    UpToDate,
    ManualMergeRequired,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoPullResponse {
    pub status: RepoPullStatus,
    pub branch: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoBranch {
    pub name: String,
    pub is_current: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoBranchChangeResponse {
    pub current_branch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FileDiffResponse {
    pub file_path: String,
    pub commit_hash: String,
    pub previous_commit_hash: Option<String>,
    pub patch: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct AutoCommitBlock {
    reason: String,
    remediation: String,
}

impl Default for AutoCommitConfig {
    fn default() -> Self {
        Self {
            enabled: default_auto_commit_enabled(),
            debounce_ms: default_auto_commit_debounce_ms(),
            message_template: default_auto_commit_message_template(),
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct AutoCommitManager {
    pending_generations: Arc<Mutex<HashMap<String, u64>>>,
}

impl AutoCommitManager {
    pub fn schedule(
        &self,
        repo_path: &str,
        file_path: &str,
        config: AutoCommitConfig,
    ) -> Result<AutoCommitOutcome, String> {
        if !config.enabled {
            return Ok(AutoCommitOutcome::Disabled);
        }

        let normalized_config = normalize_auto_commit_config(config);
        let block = auto_commit_block(repo_path, file_path)?;
        if let Some(block) = block {
            return Ok(AutoCommitOutcome::Blocked {
                reason: block.reason,
                remediation: block.remediation,
            });
        }

        let key = auto_commit_key(repo_path, file_path)?;
        let next_generation = {
            let mut pending = self
                .pending_generations
                .lock()
                .map_err(|_| String::from("Auto-commit manager lock poisoned"))?;
            let next = pending.get(&key).copied().unwrap_or(0).saturating_add(1);
            pending.insert(key.clone(), next);
            next
        };

        let pending_handle = Arc::clone(&self.pending_generations);
        let repo_path_owned = String::from(repo_path);
        let file_path_owned = String::from(file_path);
        let message_template = normalized_config.message_template.clone();
        let debounce_ms = normalized_config.debounce_ms;

        thread::spawn(move || {
            thread::sleep(Duration::from_millis(debounce_ms));

            let should_run = match pending_handle.lock() {
                Ok(pending) => {
                    matches!(pending.get(&key), Some(current) if *current == next_generation)
                }
                Err(_) => false,
            };

            if !should_run {
                return;
            }

            if let Err(error) =
                run_auto_commit(&repo_path_owned, &file_path_owned, &message_template)
            {
                eprintln!(
                    "rorschach.md auto-commit failed for {repo_path_owned}:{file_path_owned}: {error}"
                );
            }

            if let Ok(mut pending) = pending_handle.lock() {
                if matches!(pending.get(&key), Some(current) if *current == next_generation) {
                    pending.remove(&key);
                }
            }
        });

        Ok(AutoCommitOutcome::Scheduled {
            debounce_ms,
            message_preview: render_commit_message(
                &normalized_config.message_template,
                file_path,
                now_timestamp_seconds(),
            ),
        })
    }
}

pub fn repo_init(path: &str) -> Result<RepoInfo, String> {
    let repo_path = PathBuf::from(path);
    Repository::init(&repo_path).map_err(stringify_error)?;
    repo_open(path)
}

pub fn repo_open(path: &str) -> Result<RepoInfo, String> {
    let repo = Repository::discover(path).map_err(stringify_error)?;
    repo_info(&repo)
}

pub fn repo_clone(remote_url: &str, destination_path: &str) -> Result<RepoInfo, String> {
    Repository::clone(remote_url, Path::new(destination_path)).map_err(stringify_error)?;
    repo_open(destination_path)
}

pub fn repo_branch_list(repo_path: &str) -> Result<Vec<RepoBranch>, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let active_branch = current_branch(&repo)?;
    let mut branches = Vec::new();

    let branch_iter = repo
        .branches(Some(BranchType::Local))
        .map_err(stringify_error)?;

    for branch_result in branch_iter {
        let (branch, _) = branch_result.map_err(stringify_error)?;
        let Some(name) = branch.name().map_err(stringify_error)? else {
            continue;
        };

        branches.push(RepoBranch {
            name: String::from(name),
            is_current: active_branch.as_deref() == Some(name),
        });
    }

    branches.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(branches)
}

pub fn repo_branch_create(
    repo_path: &str,
    branch_name: &str,
    switch_after_create: bool,
) -> Result<RepoBranchChangeResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let normalized_branch_name = normalized_branch_name(branch_name)?;

    if repo
        .find_branch(&normalized_branch_name, BranchType::Local)
        .is_ok()
    {
        return Err(format!(
            "Branch {normalized_branch_name} already exists in this repository."
        ));
    }

    let head_commit = repo
        .head()
        .and_then(|head| head.peel_to_commit())
        .map_err(|_| String::from("Cannot create a branch before the first commit exists."))?;

    repo.branch(&normalized_branch_name, &head_commit, false)
        .map_err(stringify_error)?;

    if switch_after_create {
        checkout_local_branch(&repo, &normalized_branch_name)?;
    }

    Ok(RepoBranchChangeResponse {
        current_branch: active_branch_name(&repo)?,
    })
}

pub fn repo_branch_switch(
    repo_path: &str,
    branch_name: &str,
) -> Result<RepoBranchChangeResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let normalized_branch_name = normalized_branch_name(branch_name)?;

    repo.find_branch(&normalized_branch_name, BranchType::Local)
        .map_err(|_| format!("Branch {normalized_branch_name} does not exist."))?;

    checkout_local_branch(&repo, &normalized_branch_name)?;

    Ok(RepoBranchChangeResponse {
        current_branch: active_branch_name(&repo)?,
    })
}

pub fn repo_files(repo_path: &str) -> Result<Vec<String>, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let repo_root = repo_root(&repo)?;

    let mut files = Vec::new();
    collect_markdown_files(&repo_root, &repo_root, &mut files)?;

    files.sort();
    files.dedup();

    Ok(files)
}

pub fn file_read(repo_path: &str, file_path: &str) -> Result<FileReadResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let repo_root = repo_root(&repo)?;
    let target_path = resolve_repo_file_path(&repo_root, file_path)?;

    let contents = fs::read_to_string(&target_path)
        .map_err(|error| format!("Failed to read file {}: {error}", target_path.display()))?;

    Ok(FileReadResponse {
        path: relative_display_path(file_path)?,
        contents,
    })
}

pub fn file_write(
    repo_path: &str,
    file_path: &str,
    contents: &str,
    auto_commit: Option<AutoCommitConfig>,
    auto_commit_manager: &AutoCommitManager,
) -> Result<FileWriteResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let repo_root = repo_root(&repo)?;
    let target_path = resolve_repo_file_path(&repo_root, file_path)?;

    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create directory {}: {error}", parent.display()))?;
    }

    fs::write(&target_path, contents)
        .map_err(|error| format!("Failed to write file {}: {error}", target_path.display()))?;

    let auto_commit_outcome = auto_commit_manager.schedule(
        repo_root
            .to_str()
            .ok_or_else(|| String::from("Repository path contains invalid UTF-8"))?,
        file_path,
        auto_commit.unwrap_or_default(),
    )?;

    Ok(FileWriteResponse {
        path: relative_display_path(file_path)?,
        bytes_written: contents.len(),
        auto_commit: auto_commit_outcome,
    })
}

pub fn file_write_bytes(
    repo_path: &str,
    file_path: &str,
    bytes: &[u8],
    auto_commit: Option<AutoCommitConfig>,
    auto_commit_manager: &AutoCommitManager,
) -> Result<FileWriteResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let repo_root = repo_root(&repo)?;
    let target_path = resolve_repo_file_path(&repo_root, file_path)?;

    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create directory {}: {error}", parent.display()))?;
    }

    fs::write(&target_path, bytes)
        .map_err(|error| format!("Failed to write file {}: {error}", target_path.display()))?;

    let auto_commit_outcome = auto_commit_manager.schedule(
        repo_root
            .to_str()
            .ok_or_else(|| String::from("Repository path contains invalid UTF-8"))?,
        file_path,
        auto_commit.unwrap_or_default(),
    )?;

    Ok(FileWriteResponse {
        path: relative_display_path(file_path)?,
        bytes_written: bytes.len(),
        auto_commit: auto_commit_outcome,
    })
}

pub fn file_delete(repo_path: &str, file_path: &str) -> Result<(), String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let repo_root = repo_root(&repo)?;
    let target_path = resolve_repo_file_path(&repo_root, file_path)?;

    if target_path.exists() {
        fs::remove_file(&target_path)
            .map_err(|error| format!("Failed to delete file {}: {error}", target_path.display()))?;
    }

    Ok(())
}

pub fn repo_status(repo_path: &str) -> Result<RepoStatusResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;

    let mut options = StatusOptions::new();
    options
        .include_untracked(true)
        .recurse_untracked_dirs(true)
        .renames_head_to_index(true)
        .renames_index_to_workdir(true)
        .include_ignored(false);

    let statuses = repo.statuses(Some(&mut options)).map_err(stringify_error)?;

    let mut entries = Vec::new();
    for status_entry in statuses.iter() {
        let Some(path) = status_entry.path().map(String::from) else {
            continue;
        };

        let states = decode_status(status_entry.status());
        if states.is_empty() {
            continue;
        }

        entries.push(RepoStatusEntry { path, states });
    }

    entries.sort_by(|a, b| a.path.cmp(&b.path));

    let branch = current_branch(&repo)?;
    let detached_head = is_detached_head(&repo)?;
    let has_conflicts = repo.index().map_err(stringify_error)?.has_conflicts()
        || entries
            .iter()
            .any(|entry| entry.states.iter().any(|state| state == "conflicted"));

    Ok(RepoStatusResponse {
        branch,
        detached_head,
        has_conflicts,
        entries,
    })
}

pub fn repo_pull(repo_path: &str) -> Result<RepoPullResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let branch_name = active_branch_name(&repo)?;
    let mut remote = origin_remote(&repo)?;

    remote
        .fetch(&[&branch_name], None, None)
        .map_err(stringify_error)?;

    let tracking_reference_name = format!("refs/remotes/{DEFAULT_REMOTE_NAME}/{branch_name}");
    let fetch_head = repo.find_reference(&tracking_reference_name).map_err(|_| {
        format!(
            "No upstream tracking branch found for {branch_name}. Push this branch once before pulling."
        )
    })?;
    let fetch_commit = repo
        .reference_to_annotated_commit(&fetch_head)
        .map_err(stringify_error)?;

    let (analysis, _) = repo
        .merge_analysis(&[&fetch_commit])
        .map_err(stringify_error)?;

    if analysis.is_up_to_date() {
        return Ok(RepoPullResponse {
            status: RepoPullStatus::UpToDate,
            branch: branch_name,
            message: String::from("Already up to date with origin."),
        });
    }

    if analysis.is_fast_forward() {
        let local_reference_name = format!("refs/heads/{branch_name}");
        let mut local_reference = repo
            .find_reference(&local_reference_name)
            .map_err(stringify_error)?;
        local_reference
            .set_target(fetch_commit.id(), "rorschach.md pull: fast-forward")
            .map_err(stringify_error)?;
        repo.set_head(&local_reference_name)
            .map_err(stringify_error)?;
        repo.checkout_head(Some(CheckoutBuilder::new().safe()))
            .map_err(stringify_error)?;

        return Ok(RepoPullResponse {
            status: RepoPullStatus::FastForwarded,
            branch: branch_name,
            message: String::from("Pulled latest commits from origin."),
        });
    }

    Ok(RepoPullResponse {
        status: RepoPullStatus::ManualMergeRequired,
        branch: branch_name,
        message: String::from(
            "Pull requires a merge commit. Reconcile manually in a local git client, then continue in rorschach.md.",
        ),
    })
}

pub fn repo_push(repo_path: &str) -> Result<RepoPushResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let branch_name = active_branch_name(&repo)?;
    let mut remote = origin_remote(&repo)?;

    let rejected_reason: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let callback_rejected_reason = Arc::clone(&rejected_reason);
    let mut callbacks = git2::RemoteCallbacks::new();
    callbacks.credentials(ssh_credentials_callback);
    callbacks.push_update_reference(move |reference, status| {
        if let Some(reason) = status {
            if let Ok(mut slot) = callback_rejected_reason.lock() {
                *slot = Some(format!("{reference}: {reason}"));
            }
        }
        Ok(())
    });

    let mut push_options = git2::PushOptions::new();
    push_options.remote_callbacks(callbacks);

    let local_reference_name = format!("refs/heads/{branch_name}");
    let refspec = format!("{local_reference_name}:{local_reference_name}");

    let push_result = remote.push(&[&refspec], Some(&mut push_options));
    drop(push_options);

    let rejected_reason = rejected_reason.lock().ok().and_then(|slot| slot.clone());

    match push_result {
        Ok(()) => {
            if let Some(reason) = rejected_reason {
                if is_non_fast_forward_message(&reason) {
                    return Ok(RepoPushResponse {
                        status: RepoPushStatus::RejectedNonFastForward,
                        branch: branch_name,
                        message: format!("Push rejected: {reason}"),
                        remediation: Some(String::from(NON_FAST_FORWARD_REMEDIATION)),
                    });
                }

                return Err(format!("Push rejected by remote: {reason}"));
            }

            Ok(RepoPushResponse {
                status: RepoPushStatus::Pushed,
                branch: branch_name,
                message: String::from("Pushed local commits to origin."),
                remediation: None,
            })
        }
        Err(error) => {
            let message = stringify_error(error);
            if is_non_fast_forward_message(&message) {
                return Ok(RepoPushResponse {
                    status: RepoPushStatus::RejectedNonFastForward,
                    branch: branch_name,
                    message: format!("Push rejected: {message}"),
                    remediation: Some(String::from(NON_FAST_FORWARD_REMEDIATION)),
                });
            }

            Err(format!("Push failed: {message}"))
        }
    }
}

pub fn repo_commit(repo_path: &str, message: &str) -> Result<CommitResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;

    let mut index = repo.index().map_err(stringify_error)?;
    index
        .add_all(["*"], IndexAddOption::DEFAULT, None)
        .map_err(stringify_error)?;
    index.write().map_err(stringify_error)?;

    commit_index_tree(&repo, &mut index, message)
}

pub fn repo_log(repo_path: &str, limit: Option<usize>) -> Result<Vec<CommitLogEntry>, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let max_entries = normalized_log_limit(limit);

    if max_entries == 0 {
        return Ok(Vec::new());
    }

    let mut walk = repo.revwalk().map_err(stringify_error)?;
    walk.push_head().map_err(stringify_error)?;

    let mut commits = Vec::new();
    for oid_result in walk.take(max_entries) {
        let oid = oid_result.map_err(stringify_error)?;
        let commit = repo.find_commit(oid).map_err(stringify_error)?;
        let changed_files = commit_changed_files(&repo, &commit)?;

        commits.push(CommitLogEntry {
            hash: oid.to_string(),
            message: String::from(commit.message().unwrap_or("")),
            author: format_author(commit.author().name(), commit.author().email()),
            timestamp: commit.time().seconds(),
            changed_files,
        });
    }

    Ok(commits)
}

pub fn repo_file_log(
    repo_path: &str,
    file_path: &str,
    limit: Option<usize>,
) -> Result<Vec<CommitLogEntry>, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let normalized_file_path = relative_display_path(file_path)?;
    let max_entries = normalized_log_limit(limit);

    if max_entries == 0 {
        return Ok(Vec::new());
    }

    let mut walk = repo.revwalk().map_err(stringify_error)?;
    walk.push_head().map_err(stringify_error)?;

    let mut commits = Vec::new();
    for oid_result in walk {
        let oid = oid_result.map_err(stringify_error)?;
        let commit = repo.find_commit(oid).map_err(stringify_error)?;
        if !commit_touches_file(&repo, &commit, &normalized_file_path)? {
            continue;
        }

        commits.push(CommitLogEntry {
            hash: oid.to_string(),
            message: String::from(commit.message().unwrap_or("")),
            author: format_author(commit.author().name(), commit.author().email()),
            timestamp: commit.time().seconds(),
            changed_files: commit_changed_files(&repo, &commit)?,
        });

        if commits.len() >= max_entries {
            break;
        }
    }

    Ok(commits)
}

pub fn repo_file_diff(
    repo_path: &str,
    file_path: &str,
    commit_hash: &str,
) -> Result<FileDiffResponse, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let normalized_file_path = relative_display_path(file_path)?;
    let commit_oid = git2::Oid::from_str(commit_hash)
        .map_err(|_| format!("Invalid commit hash: {commit_hash}"))?;
    let commit = repo.find_commit(commit_oid).map_err(stringify_error)?;
    let commit_tree = commit.tree().map_err(stringify_error)?;

    let previous_commit_hash = if commit.parent_count() > 0 {
        Some(commit.parent_id(0).map_err(stringify_error)?.to_string())
    } else {
        None
    };

    let mut diff_options = DiffOptions::new();
    diff_options.pathspec(&normalized_file_path);

    let diff = if commit.parent_count() > 0 {
        let parent = commit.parent(0).map_err(stringify_error)?;
        let parent_tree = parent.tree().map_err(stringify_error)?;
        repo.diff_tree_to_tree(
            Some(&parent_tree),
            Some(&commit_tree),
            Some(&mut diff_options),
        )
        .map_err(stringify_error)?
    } else {
        repo.diff_tree_to_tree(None, Some(&commit_tree), Some(&mut diff_options))
            .map_err(stringify_error)?
    };

    let mut patch = String::new();
    diff.print(DiffFormat::Patch, |_delta, _hunk, line| {
        patch.push_str(&String::from_utf8_lossy(line.content()));
        true
    })
    .map_err(stringify_error)?;

    if patch.trim().is_empty() {
        patch = format!(
            "No textual diff for {normalized_file_path} in commit {commit_hash}. The file may be unchanged or binary in this revision."
        );
    }

    Ok(FileDiffResponse {
        file_path: normalized_file_path,
        commit_hash: String::from(commit_hash),
        previous_commit_hash,
        patch,
    })
}

fn normalized_log_limit(limit: Option<usize>) -> usize {
    limit.unwrap_or(DEFAULT_REPO_LOG_LIMIT)
}

fn commit_touches_file(
    repo: &Repository,
    commit: &Commit<'_>,
    normalized_file_path: &str,
) -> Result<bool, String> {
    let commit_tree = commit.tree().map_err(stringify_error)?;
    let mut diff_options = DiffOptions::new();
    diff_options.pathspec(normalized_file_path);

    let diff = if commit.parent_count() > 0 {
        let parent = commit.parent(0).map_err(stringify_error)?;
        let parent_tree = parent.tree().map_err(stringify_error)?;
        repo.diff_tree_to_tree(
            Some(&parent_tree),
            Some(&commit_tree),
            Some(&mut diff_options),
        )
        .map_err(stringify_error)?
    } else {
        repo.diff_tree_to_tree(None, Some(&commit_tree), Some(&mut diff_options))
            .map_err(stringify_error)?
    };

    Ok(diff.deltas().len() > 0)
}

fn normalized_branch_name(branch_name: &str) -> Result<String, String> {
    let trimmed = branch_name.trim();
    if trimmed.is_empty() {
        return Err(String::from("Branch name cannot be empty."));
    }

    Ok(String::from(trimmed))
}

fn checkout_local_branch(repo: &Repository, branch_name: &str) -> Result<(), String> {
    let local_reference_name = format!("refs/heads/{branch_name}");
    repo.set_head(&local_reference_name)
        .map_err(stringify_error)?;
    repo.checkout_head(Some(CheckoutBuilder::new().safe()))
        .map_err(stringify_error)?;
    Ok(())
}

fn active_branch_name(repo: &Repository) -> Result<String, String> {
    current_branch(repo)?.ok_or_else(|| {
        String::from("No active branch is checked out. Create or switch to a branch first.")
    })
}

fn origin_remote(repo: &Repository) -> Result<git2::Remote<'_>, String> {
    repo.find_remote(DEFAULT_REMOTE_NAME).map_err(|_| {
        String::from(
            "Repository has no 'origin' remote configured. Clone the repository or add an origin remote before syncing.",
        )
    })
}

fn is_non_fast_forward_message(message: &str) -> bool {
    let normalized = message.to_ascii_lowercase();
    normalized.contains("non-fast-forward")
        || normalized.contains("non fast forward")
        || normalized.contains("fetch first")
        || normalized.contains("failed to push some refs")
        || normalized.contains("contains commits that are not present locally")
}

fn run_auto_commit(repo_path: &str, file_path: &str, template: &str) -> Result<(), String> {
    if let Some(block) = auto_commit_block(repo_path, file_path)? {
        return Err(format!("{} {}", block.reason, block.remediation));
    }

    let repo = Repository::discover(repo_path).map_err(stringify_error)?;
    let mut index = repo.index().map_err(stringify_error)?;
    let relative_path = relative_display_path(file_path)?;

    index
        .add_path(Path::new(&relative_path))
        .map_err(stringify_error)?;
    index.write().map_err(stringify_error)?;

    let message = render_commit_message(template, &relative_path, now_timestamp_seconds());

    match commit_index_tree(&repo, &mut index, &message) {
        Ok(_) => Ok(()),
        Err(error) => {
            if error.contains("No changes available") {
                return Ok(());
            }
            Err(error)
        }
    }
}

fn commit_index_tree(
    repo: &Repository,
    index: &mut git2::Index,
    message: &str,
) -> Result<CommitResponse, String> {
    let tree_id = index.write_tree().map_err(stringify_error)?;
    let tree = repo.find_tree(tree_id).map_err(stringify_error)?;

    let mut parents = Vec::new();
    if let Ok(head) = repo.head() {
        if let Some(head_oid) = head.target() {
            let parent_commit = repo.find_commit(head_oid).map_err(stringify_error)?;
            if parent_commit.tree_id() == tree_id {
                return Err(String::from("No changes available to commit."));
            }
            parents.push(parent_commit);
        }
    }

    let parent_refs: Vec<&Commit<'_>> = parents.iter().collect();
    let signature = repo_signature(repo)?;
    let oid = repo
        .commit(
            Some("HEAD"),
            &signature,
            &signature,
            message,
            &tree,
            &parent_refs,
        )
        .map_err(stringify_error)?;

    let changed_files =
        commit_changed_files(repo, &repo.find_commit(oid).map_err(stringify_error)?)?;

    Ok(CommitResponse {
        hash: oid.to_string(),
        message: String::from(message),
        changed_files,
    })
}

fn commit_changed_files(repo: &Repository, commit: &Commit<'_>) -> Result<Vec<String>, String> {
    let tree = commit.tree().map_err(stringify_error)?;

    let mut options = DiffOptions::new();
    let diff = if commit.parent_count() > 0 {
        let parent = commit.parent(0).map_err(stringify_error)?;
        let parent_tree = parent.tree().map_err(stringify_error)?;
        repo.diff_tree_to_tree(Some(&parent_tree), Some(&tree), Some(&mut options))
            .map_err(stringify_error)?
    } else {
        repo.diff_tree_to_tree(None, Some(&tree), Some(&mut options))
            .map_err(stringify_error)?
    };

    let mut files = BTreeSet::new();
    diff.foreach(
        &mut |delta, _| {
            if let Some(path) = delta.new_file().path().or_else(|| delta.old_file().path()) {
                files.insert(normalize_path_for_display(path));
            }
            true
        },
        None,
        None,
        None,
    )
    .map_err(stringify_error)?;

    Ok(files.into_iter().collect())
}

fn auto_commit_block(repo_path: &str, file_path: &str) -> Result<Option<AutoCommitBlock>, String> {
    let repo = Repository::discover(repo_path).map_err(stringify_error)?;

    if is_detached_head(&repo)? {
        return Ok(Some(AutoCommitBlock {
      reason: String::from("Auto-commit blocked: repository is in detached HEAD state."),
      remediation: String::from(
        "Check out or create a branch before saving so commits can be attached to branch history."
      )
    }));
    }

    if repo.index().map_err(stringify_error)?.has_conflicts() {
        return Ok(Some(AutoCommitBlock {
      reason: String::from("Auto-commit blocked: repository index has unresolved merge conflicts."),
      remediation: String::from(
        "Resolve the merge conflicts, stage the resolved files, and save again to resume auto-commit."
      )
    }));
    }

    let repo_root = repo_root(&repo)?;
    let file_path = resolve_repo_file_path(&repo_root, file_path)?;
    let contents = fs::read_to_string(&file_path).map_err(|error| {
        format!(
            "Failed to inspect file for merge conflict markers at {}: {error}",
            file_path.display()
        )
    })?;

    if has_merge_conflict_markers(&contents) {
        return Ok(Some(AutoCommitBlock {
      reason: String::from("Auto-commit blocked: merge conflict markers were found in the saved file."),
      remediation: String::from(
        "Resolve the conflict sections and remove <<<<<<<, =======, and >>>>>>> markers before saving again."
      )
    }));
    }

    Ok(None)
}

fn has_merge_conflict_markers(contents: &str) -> bool {
    contents.contains("<<<<<<<") && contents.contains("=======") && contents.contains(">>>>>>>")
}

fn decode_status(status: Status) -> Vec<String> {
    let mut states = Vec::new();

    if status.contains(Status::INDEX_NEW) {
        states.push(String::from("staged_new"));
    }
    if status.contains(Status::INDEX_MODIFIED) {
        states.push(String::from("staged_modified"));
    }
    if status.contains(Status::INDEX_DELETED) {
        states.push(String::from("staged_deleted"));
    }
    if status.contains(Status::INDEX_RENAMED) {
        states.push(String::from("staged_renamed"));
    }
    if status.contains(Status::INDEX_TYPECHANGE) {
        states.push(String::from("staged_typechange"));
    }
    if status.contains(Status::WT_NEW) {
        states.push(String::from("working_tree_new"));
    }
    if status.contains(Status::WT_MODIFIED) {
        states.push(String::from("working_tree_modified"));
    }
    if status.contains(Status::WT_DELETED) {
        states.push(String::from("working_tree_deleted"));
    }
    if status.contains(Status::WT_RENAMED) {
        states.push(String::from("working_tree_renamed"));
    }
    if status.contains(Status::WT_TYPECHANGE) {
        states.push(String::from("working_tree_typechange"));
    }
    if status.contains(Status::CONFLICTED) {
        states.push(String::from("conflicted"));
    }

    states
}

fn normalize_auto_commit_config(config: AutoCommitConfig) -> AutoCommitConfig {
    let message_template = if config.message_template.trim().is_empty() {
        String::from(DEFAULT_AUTO_COMMIT_MESSAGE_TEMPLATE)
    } else {
        config.message_template
    };

    let debounce_ms = config.debounce_ms.clamp(25, 60_000);

    AutoCommitConfig {
        enabled: config.enabled,
        debounce_ms,
        message_template,
    }
}

fn render_commit_message(template: &str, file_path: &str, timestamp: i64) -> String {
    template
        .replace("{{file_path}}", file_path)
        .replace("{{timestamp}}", &timestamp.to_string())
}

fn auto_commit_key(repo_path: &str, file_path: &str) -> Result<String, String> {
    let relative_path = relative_display_path(file_path)?;
    Ok(format!("{repo_path}::{relative_path}"))
}

fn repo_info(repo: &Repository) -> Result<RepoInfo, String> {
    let root_path = repo_root(repo)?;
    let branch = current_branch(repo)?;
    let detached_head = is_detached_head(repo)?;

    Ok(RepoInfo {
        root_path: root_path
            .to_str()
            .ok_or_else(|| String::from("Repository path contains invalid UTF-8"))?
            .to_owned(),
        current_branch: branch,
        detached_head,
    })
}

fn collect_markdown_files(
    repo_root: &Path,
    current_dir: &Path,
    files: &mut Vec<String>,
) -> Result<(), String> {
    let entries = fs::read_dir(current_dir).map_err(|error| {
        format!(
            "Failed to read directory {}: {error}",
            current_dir.display()
        )
    })?;

    for entry_result in entries {
        let entry = entry_result.map_err(|error| {
            format!(
                "Failed to inspect directory entry in {}: {error}",
                current_dir.display()
            )
        })?;

        let path = entry.path();
        let file_type = entry.file_type().map_err(|error| {
            format!(
                "Failed to inspect file type for {}: {error}",
                path.display()
            )
        })?;

        if file_type.is_dir() {
            if entry.file_name() == ".git" {
                continue;
            }

            collect_markdown_files(repo_root, &path, files)?;
            continue;
        }

        if !file_type.is_file() {
            continue;
        }

        let is_markdown = path
            .extension()
            .and_then(|extension| extension.to_str())
            .map(|extension| extension.eq_ignore_ascii_case("md"))
            .unwrap_or(false);

        if !is_markdown {
            continue;
        }

        let relative_path = path.strip_prefix(repo_root).map_err(|error| {
            format!(
                "Failed to normalize file path {} relative to {}: {error}",
                path.display(),
                repo_root.display()
            )
        })?;

        files.push(normalize_path_for_display(relative_path));
    }

    Ok(())
}

fn repo_root(repo: &Repository) -> Result<PathBuf, String> {
    if let Some(path) = repo.workdir() {
        return Ok(path.to_path_buf());
    }

    let git_dir = repo.path();
    let Some(parent) = git_dir.parent() else {
        return Err(String::from("Repository has no working directory"));
    };

    Ok(parent.to_path_buf())
}

fn resolve_repo_file_path(repo_root: &Path, file_path: &str) -> Result<PathBuf, String> {
    let relative = relative_path(file_path)?;
    Ok(repo_root.join(relative))
}

fn relative_display_path(file_path: &str) -> Result<String, String> {
    let relative = relative_path(file_path)?;
    Ok(normalize_path_for_display(&relative))
}

fn relative_path(file_path: &str) -> Result<PathBuf, String> {
    let input_path = Path::new(file_path);
    if input_path.is_absolute() {
        return Err(String::from(
            "File path must be repository-relative and must not be absolute",
        ));
    }

    let mut normalized = PathBuf::new();
    for component in input_path.components() {
        match component {
            Component::Normal(segment) => normalized.push(segment),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(String::from(
                    "File path must not include parent traversal or root components",
                ));
            }
        }
    }

    if normalized.as_os_str().is_empty() {
        return Err(String::from("File path cannot be empty"));
    }

    Ok(normalized)
}

fn current_branch(repo: &Repository) -> Result<Option<String>, String> {
    let head = match repo.head() {
        Ok(head) => head,
        Err(error) => {
            if error.code() == git2::ErrorCode::UnbornBranch
                || error.code() == git2::ErrorCode::NotFound
            {
                return Ok(None);
            }
            return Err(stringify_error(error));
        }
    };

    if !head.is_branch() {
        return Ok(None);
    }

    Ok(head.shorthand().map(String::from))
}

fn is_detached_head(repo: &Repository) -> Result<bool, String> {
    match repo.head_detached() {
        Ok(detached) => Ok(detached),
        Err(error) => {
            if error.code() == git2::ErrorCode::UnbornBranch
                || error.code() == git2::ErrorCode::NotFound
            {
                return Ok(false);
            }

            Err(stringify_error(error))
        }
    }
}

fn repo_signature(repo: &Repository) -> Result<Signature<'_>, String> {
    match repo.signature() {
        Ok(signature) => Ok(signature),
        Err(_) => Signature::now("rorschach.md", "rorschach@local").map_err(stringify_error),
    }
}

// ── SSH key detection ──

#[derive(Debug, Clone, Serialize)]
pub struct SshKeyStatus {
    pub has_keys: bool,
    pub key_paths: Vec<String>,
    pub has_agent: bool,
}

pub fn detect_ssh_keys() -> Result<SshKeyStatus, String> {
    let home = dirs::home_dir().ok_or_else(|| "Unable to determine home directory".to_string())?;
    let ssh_dir = home.join(".ssh");

    let key_names = ["id_ed25519", "id_rsa", "id_ecdsa"];
    let mut key_paths: Vec<String> = Vec::new();

    for name in &key_names {
        let key_path = ssh_dir.join(name);
        if key_path.exists() {
            key_paths.push(key_path.to_string_lossy().into_owned());
        }
    }

    let has_agent = std::env::var("SSH_AUTH_SOCK").is_ok();

    Ok(SshKeyStatus {
        has_keys: !key_paths.is_empty(),
        key_paths,
        has_agent,
    })
}

fn ssh_credentials_callback(
    _url: &str,
    username_from_url: Option<&str>,
    allowed_types: git2::CredentialType,
) -> Result<git2::Cred, git2::Error> {
    let username = username_from_url.unwrap_or("git");

    if allowed_types.contains(git2::CredentialType::SSH_KEY) {
        // Try ssh-agent first
        if let Ok(cred) = git2::Cred::ssh_key_from_agent(username) {
            return Ok(cred);
        }

        // Fall back to key files
        let home = dirs::home_dir().unwrap_or_default();
        let key_names = ["id_ed25519", "id_rsa", "id_ecdsa"];
        for name in &key_names {
            let private_key = home.join(".ssh").join(name);
            if private_key.exists() {
                let public_key = home.join(".ssh").join(format!("{name}.pub"));
                let pub_path = if public_key.exists() { Some(public_key.as_path()) } else { None };
                if let Ok(cred) = git2::Cred::ssh_key(username, pub_path, &private_key, None) {
                    return Ok(cred);
                }
            }
        }
    }

    if allowed_types.contains(git2::CredentialType::DEFAULT) {
        return git2::Cred::default();
    }

    Err(git2::Error::from_str("No suitable SSH credentials found"))
}

fn format_author(name: Option<&str>, email: Option<&str>) -> String {
    match (name, email) {
        (Some(person_name), Some(person_email)) => format!("{person_name} <{person_email}>"),
        (Some(person_name), None) => String::from(person_name),
        (None, Some(person_email)) => String::from(person_email),
        (None, None) => String::from("unknown"),
    }
}

fn normalize_path_for_display(path: &Path) -> String {
    path.components()
        .filter_map(|component| match component {
            Component::Normal(value) => Some(value.to_string_lossy().to_string()),
            _ => None,
        })
        .collect::<Vec<String>>()
        .join("/")
}

fn now_timestamp_seconds() -> i64 {
    match SystemTime::now().duration_since(UNIX_EPOCH) {
        Ok(duration) => duration.as_secs() as i64,
        Err(_) => 0,
    }
}

fn stringify_error(error: git2::Error) -> String {
    error.message().to_owned()
}

fn default_auto_commit_enabled() -> bool {
    true
}

fn default_auto_commit_debounce_ms() -> u64 {
    DEFAULT_AUTO_COMMIT_DEBOUNCE_MS
}

fn default_auto_commit_message_template() -> String {
    String::from(DEFAULT_AUTO_COMMIT_MESSAGE_TEMPLATE)
}

#[cfg(test)]
mod tests {
    use super::{
        file_write, has_merge_conflict_markers, render_commit_message, AutoCommitConfig,
        AutoCommitManager, AutoCommitOutcome,
    };
    use std::fs;
    use std::thread;
    use std::time::Duration;
    use tempfile::tempdir;

    #[test]
    fn merge_conflict_marker_detection_requires_all_markers() {
        assert!(has_merge_conflict_markers(
            "<<<<<<< HEAD\nvalue\n=======\nother\n>>>>>>> branch"
        ));
        assert!(!has_merge_conflict_markers(
            "<<<<<<< HEAD\nvalue\n>>>>>>> branch"
        ));
    }

    #[test]
    fn commit_message_template_replaces_tokens() {
        let message =
            render_commit_message("Saved {{file_path}} @ {{timestamp}}", "README.md", 1234);
        assert_eq!(message, "Saved README.md @ 1234");
    }

    #[test]
    fn auto_commit_disabled_state_is_returned() {
        let temp = tempdir().expect("create tempdir");
        let repo_path = temp.path().to_string_lossy().to_string();

        super::repo_init(&repo_path).expect("init repo");

        let manager = AutoCommitManager::default();
        let response = file_write(
            &repo_path,
            "README.md",
            "hello",
            Some(AutoCommitConfig {
                enabled: false,
                debounce_ms: 100,
                message_template: String::from("Auto-save {{file_path}}"),
            }),
            &manager,
        )
        .expect("write file");

        assert_eq!(response.auto_commit, AutoCommitOutcome::Disabled);

        thread::sleep(Duration::from_millis(150));
        let contents = fs::read_to_string(temp.path().join("README.md")).expect("read file");
        assert_eq!(contents, "hello");
    }
}
