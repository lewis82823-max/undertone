//! Process hardening at start-up (Linux).
//!
//! * `mlockall(MCL_CURRENT | MCL_FUTURE)`: all memory stays in RAM, never swapped.
//! * `RLIMIT_CORE = 0` and `PR_SET_DUMPABLE = 0`: no core dumps, and other
//!   processes of the same user can't read our memory through ptrace or
//!   `/proc/<pid>/mem`.
//!
//! All through `nix`'s safe wrappers; this crate forbids `unsafe`.

/// Why hardening failed (reported only as an exit code).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HardeningError {
    /// Memory couldn't be locked (needs CAP_IPC_LOCK or a high RLIMIT_MEMLOCK).
    LockMemory,
    /// Core dumps couldn't be disabled.
    CoreDumps,
    /// The process couldn't be made non-dumpable.
    Dumpable,
}

/// Disables core dumps for this process.
pub fn disable_core_dumps() -> Result<(), HardeningError> {
    nix::sys::resource::setrlimit(nix::sys::resource::Resource::RLIMIT_CORE, 0, 0).map_err(|_| HardeningError::CoreDumps)
}

/// Makes the process non-dumpable (blocks same-user ptrace and /proc/<pid>/mem).
pub fn make_non_dumpable() -> Result<(), HardeningError> {
    nix::sys::prctl::set_dumpable(false).map_err(|_| HardeningError::Dumpable)
}

/// Locks all current and future memory into RAM.
pub fn lock_memory() -> Result<(), HardeningError> {
    use nix::sys::mman::{MlockAllFlags, mlockall};
    mlockall(MlockAllFlags::MCL_CURRENT | MlockAllFlags::MCL_FUTURE).map_err(|_| HardeningError::LockMemory)
}
