#[path = "../../../shared/audio_input.rs"]
mod shared;
pub(crate) use shared::AudioInput;

use std::io::{self, Read, Seek, SeekFrom};
use std::sync::Arc;

use parking_lot::Mutex;

use crate::error::AudioErrorKind;

/// AVIO 只返回整数错误码，单独保存当前读流的原始失败原因
pub(super) struct ObservedInput<R> {
    pub inner: R,
    pub failure: Arc<Mutex<Option<AudioErrorKind>>>,
    pub remote: bool,
}

impl<R> ObservedInput<R> {
    /// 保留输入错误，避免解码器在同一次定位中反复探测已拒绝访问的地址
    fn access<T>(&mut self, operation: impl FnOnce(&mut R) -> io::Result<T>) -> io::Result<T> {
        if matches!(
            *self.failure.lock(),
            Some(AudioErrorKind::HttpStatus(401 | 403))
        ) {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        operation(&mut self.inner).inspect_err(|error| {
            *self.failure.lock() = Some(AudioErrorKind::input_error(error, self.remote));
        })
    }
}

impl<R: Read> Read for ObservedInput<R> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let count = self.access(|inner| inner.read(buffer))?;
        // FFmpeg 可能先交付已缓冲的帧，读到新数据才表示输入已恢复
        if count > 0 {
            self.failure.lock().take();
        }
        Ok(count)
    }
}

impl<R: Seek> Seek for ObservedInput<R> {
    fn seek(&mut self, position: SeekFrom) -> io::Result<u64> {
        self.access(|inner| inner.seek(position))
    }
}

#[cfg(test)]
#[path = "tests/input.rs"]
mod tests;
