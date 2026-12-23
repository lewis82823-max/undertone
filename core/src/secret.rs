//! Heap-held secrets that are wiped on drop.
//!
//! `Zeroizing<[u8; N]>` wipes only where the value ends up: every move of a plain
//! array is a copy, and the old copies on the stack are never wiped.
//! [`SecretBox`] keeps the bytes in one heap allocation, so moving it moves only
//! the pointer, and there is exactly one copy to wipe.
//!
//! [`scrub_stack`] overwrites the stack region that a just-returned call used.
//! It's best effort, for libraries (such as ML-KEM) that pass secrets by value and
//! can't be made to write into our buffers.

use zeroize::Zeroize;

use crate::Error;

/// `N` secret bytes in a single heap allocation, wiped on drop.
pub struct SecretBox<const N: usize>(Box<[u8; N]>);

impl<const N: usize> SecretBox<N> {
    /// All zeros, to be filled in place.
    pub fn zeroed() -> Self {
        Self(Box::new([0u8; N]))
    }

    /// Copies `bytes` (exactly `N` of them) into a new heap buffer.
    pub fn from_slice(bytes: &[u8]) -> Result<Self, Error> {
        if bytes.len() != N {
            return Err(Error::Malformed);
        }
        let mut s = Self::zeroed();
        s.0.copy_from_slice(bytes);
        Ok(s)
    }

    /// Fills a new buffer from a CSPRNG, in place.
    pub fn random<R: rand_core::CryptoRngCore + ?Sized>(rng: &mut R) -> Self {
        let mut s = Self::zeroed();
        rng.fill_bytes(s.0.as_mut_slice());
        s
    }
}

impl<const N: usize> core::ops::Deref for SecretBox<N> {
    type Target = [u8; N];
    fn deref(&self) -> &[u8; N] {
        &self.0
    }
}

impl<const N: usize> core::ops::DerefMut for SecretBox<N> {
    fn deref_mut(&mut self) -> &mut [u8; N] {
        &mut self.0
    }
}

impl<const N: usize> Clone for SecretBox<N> {
    fn clone(&self) -> Self {
        let mut s = Self::zeroed();
        s.0.copy_from_slice(self.0.as_slice());
        s
    }
}

impl<const N: usize> Zeroize for SecretBox<N> {
    fn zeroize(&mut self) {
        self.0.zeroize();
    }
}

impl<const N: usize> Drop for SecretBox<N> {
    fn drop(&mut self) {
        self.0.zeroize();
    }
}

impl<const N: usize> zeroize::ZeroizeOnDrop for SecretBox<N> {}

impl<const N: usize> core::fmt::Debug for SecretBox<N> {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "SecretBox<{N}>(<redacted>)")
    }
}

/// Overwrites 128 KiB of stack below the caller with zeros. Call it right after a
/// library call that handled secrets by value: that call's frames used this same
/// region, so their leftovers are erased. Best effort; it can't reach registers
/// or copies the compiler kept elsewhere.
#[inline(never)]
pub(crate) fn scrub_stack() {
    let mut buf = [0u8; 128 * 1024];
    buf.zeroize(); // volatile writes: not optimized away
    core::hint::black_box(&buf);
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn moves_keep_one_heap_copy_and_drop_wipes() {
        let s = SecretBox::<64>::from_slice(&[7u8; 64]).unwrap();
        let addr = s.as_ptr() as usize;
        let moved = s; // moving the box doesn't move the bytes
        assert_eq!(moved.as_ptr() as usize, addr);
        let mut m = moved;
        m.zeroize();
        assert!(m.iter().all(|b| *b == 0));
        assert!(SecretBox::<32>::from_slice(&[0u8; 31]).is_err());
        assert_eq!(format!("{m:?}"), "SecretBox<64>(<redacted>)");
        scrub_stack();
    }
}
