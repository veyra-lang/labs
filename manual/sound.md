# Deep Frequency

[Open Deep Frequency](https://veyra-lang.github.io/veyra/d/sound/) to inspect a local WAV file, reduce a steady low-frequency hum in one selected interval and save the complete recording. Files are read locally. The tool has no microphone input. Playback requires **Listen** and downloading requires **Save WAV**.

## Try the filter in silence

Select **Late hum**. The rising line models a motor gaining speed. A horizontal interference band appears at 60 Hz after four seconds. The chart contains power levels only. It has no underlying audio. Choose **One tone** and increase the width. The green curve shows how far the rejection extends either side of the centre.

Choose **Save spectrum**. The CSV contains 341 rows from 20 to 360 Hz, the estimated power before and after the filter, the time range and the filter settings. The numbers model a forward and a backward pass. For each one-hertz bin the program averages the power response at four interior frequencies. This estimate excludes startup transients and the fades at the edges of a real edit.

**Listen** and **Save WAV** appear when you choose a local recording.

## Repair one interval

1. Choose **Open WAV** and select a recording you have permission to edit. The file stays in the browser. The top strip shows its duration, sample rate and channel layout.
2. On long recordings, drag the window slider or enter a start time in seconds. **End** reaches the very last frame. The analysis area covers at most twelve seconds. Time labels refer to the original recording. Changing the window replaces the earlier selection.
3. On stereo material, choose **Left**, **Right** or **Mix** to inspect a channel or their mean. The heat map shows frequency vertically and time horizontally. A steady tone appears as a horizontal stripe.
4. Drag along that stripe, or tap its start and end. The brush searches within three hertz of the indicated centre. Set **Frequency** for an exact integer value. Adjust **Width** and include up to two harmonics. The minimum interval is a quarter second. **Undo** restores the preceding selection in the current window.
5. The comparison graph measures levels in that interval. Compare **Original**, **Filtered** and **Removed** before saving. Useful sound can share a frequency with interference. A large reduction on one line alone cannot establish that the overall recording sounds better.

## What the download contains

**Original** returns the whole source. **Filtered** applies the brush separately to each channel at its original sample rate. All bytes before and after the selected interval stay in place. **Removed** saves the difference and leaves digital silence elsewhere. Every mode preserves the input duration, sample rate, channel order, bit depth and RIFF metadata. Metadata can contain personal details. Check it before sharing.

Each download is a separate file. Only the current brush is applied. To repair another interval while retaining this one, save the filtered result and open it as your next input.

The display and listening preview use one 24 kHz mono window. Selecting a preview channel affects only the view and playback. It never limits the repair to that channel. An imported file may have energy outside the preview bandwidth, so its native-rate export can differ from what the preview shows.

## Implementation and limits

The [WAV reader](https://github.com/veyra-lang/labs/blob/main/gallery/sound/wav.mjs) walks the RIFF directory, skips unrelated chunks and requests a file slice for the current window. Supported files are standard little-endian RIFF/WAVE with one format chunk and one data chunk, one or two channels, 16,000 to 96,000 samples per second, at least one second and at most 128 MiB. Integer PCM can be 8, 16, 24 or 32 bits. IEEE float samples must be 32-bit finite values in the range from −1 to 1. Compressed WAV and WAVE_FORMAT_EXTENSIBLE are outside this reader.

The [Veyra program](https://github.com/veyra-lang/labs/blob/main/gallery/sound/sim.vey) computes the spectrogram and applies a notch filter in both directions. Each sweep starts at the edge of the selected interval. Its two state variables carry through every 8,192-frame block. A 12-millisecond fade at each outer edge avoids discontinuities. The preview measures the chosen frequency with a Hann window. A faint or absent component can leave the reduction readout empty.

Native export rounds the brush endpoints to source frames. Filtered integer codes are limited to keep both the repaired and removed samples in range. Subtracting the quantised repair from the original lets those two integer outputs reconstruct the source exactly when added. Floating-point samples carry rounding error. No gain adjustment touches the rest of the recording.

## Verification

Run the following checks from a checkout with the development dependencies installed.

```sh
node tools/gallery.mjs sound
node --test tests/sound-window.test.mjs
node tools/sound-window-test.mjs
node tools/sound-window-test.mjs --webkit
```

The numerical tests compare streamed and direct filter recurrences across block boundaries. The browser test uses in-memory code words and a few transitions, with playback disabled. It navigates to a later window, switches preview channels and verifies the actual downloaded bytes. Separate assertions check unchanged prefixes and suffixes, both channels, all integer sample sums, metadata and rejected input.
