# Measured time on sixteen programs

Divide the median time for Veyra by the other median in each task. A value of 0.80 means 20% less time. The first average is geometric. The second is arithmetic. The one-pass column divides the sum of Veyra times by the other sum. A quick task has less influence on this last comparison.

The ranges come from resampling 2,000 sets of paired rounds, preserving order positions. They describe variation during the run. They do not cover other programs, machines or builds. The win count uses point estimates. The last column lists every slower task by [protocol ID](protocol.md). An asterisk means the individual interval lies entirely above parity. There is no adjustment for multiple comparisons.

## [11636ed](series/11636ed/build.json) on Apple M3 Pro

### Ordinary build

| Node and input | Compared with | Geometric | 95% interval | Arithmetic | One pass | Wins | Slower tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [22.22.0 random](series/11636ed/22-random.json) | C++ | 0.581 | 0.568–0.589 | 0.729 | 0.741 | 10 / 16 | 0, 1, 2\*, 4, 11\*, 13\* |
| [22.22.0 random](series/11636ed/22-random.json) | Rust | 0.713 | 0.698–0.724 | 0.788 | 0.815 | 12 / 16 | 1\*, 2\*, 11, 13 |
| [22.22.0 random](series/11636ed/22-random.json) | JavaScript | 0.196 | 0.192–0.198 | 0.313 | 0.484 | 16 / 16 | None |
| [22.22.0 ramp](series/11636ed/22-ramp.json) | C++ | 0.534 | 0.530–0.550 | 0.706 | 0.368 | 10 / 16 | 1, 2\*, 3, 4\*, 11\*, 13\* |
| [22.22.0 ramp](series/11636ed/22-ramp.json) | Rust | 0.651 | 0.645–0.670 | 0.756 | 0.391 | 11 / 16 | 1\*, 2\*, 6, 11, 13\* |
| [22.22.0 ramp](series/11636ed/22-ramp.json) | JavaScript | 0.205 | 0.203–0.210 | 0.304 | 0.373 | 16 / 16 | None |
| [22.22.0 runs](series/11636ed/22-runs.json) | C++ | 0.501 | 0.500–0.502 | 0.665 | 0.467 | 12 / 16 | 1\*, 2, 4\*, 11\* |
| [22.22.0 runs](series/11636ed/22-runs.json) | Rust | 0.631 | 0.629–0.633 | 0.748 | 0.513 | 12 / 16 | 1\*, 2, 4\*, 11\* |
| [22.22.0 runs](series/11636ed/22-runs.json) | JavaScript | 0.204 | 0.203–0.204 | 0.334 | 0.406 | 15 / 16 | 2\* |
| [25.9.0 random](series/11636ed/25-random.json) | C++ | 0.570 | 0.560–0.578 | 0.668 | 0.858 | 15 / 16 | 4\* |
| [25.9.0 random](series/11636ed/25-random.json) | Rust | 0.656 | 0.644–0.666 | 0.713 | 0.853 | 15 / 16 | 2 |
| [25.9.0 random](series/11636ed/25-random.json) | JavaScript | 0.188 | 0.184–0.191 | 0.303 | 0.472 | 16 / 16 | None |
| [25.9.0 ramp](series/11636ed/25-ramp.json) | C++ | 0.522 | 0.520–0.523 | 0.628 | 0.401 | 14 / 16 | 2\*, 4\* |
| [25.9.0 ramp](series/11636ed/25-ramp.json) | Rust | 0.587 | 0.586–0.588 | 0.657 | 0.406 | 15 / 16 | 2 |
| [25.9.0 ramp](series/11636ed/25-ramp.json) | JavaScript | 0.199 | 0.198–0.199 | 0.283 | 0.363 | 16 / 16 | None |
| [25.9.0 runs](series/11636ed/25-runs.json) | C++ | 0.501 | 0.500–0.503 | 0.620 | 0.528 | 14 / 16 | 2, 4\* |
| [25.9.0 runs](series/11636ed/25-runs.json) | Rust | 0.583 | 0.581–0.584 | 0.676 | 0.543 | 16 / 16 | None |
| [25.9.0 runs](series/11636ed/25-runs.json) | JavaScript | 0.206 | 0.206–0.207 | 0.340 | 0.414 | 15 / 16 | 2 |

### Checked arithmetic

| Node and input | Compared with | Geometric | 95% interval | Arithmetic | One pass | Wins | Slower tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [22.22.0 random](series/11636ed/22-random.json) | C++ | 0.696 | 0.680–0.707 | 0.904 | 0.805 | 9 / 16 | 0\*, 1\*, 2\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 random](series/11636ed/22-random.json) | Rust | 0.855 | 0.833–0.870 | 0.962 | 0.885 | 7 / 16 | 0\*, 1\*, 2\*, 3, 4, 6, 10\*, 11, 13\* |
| [22.22.0 random](series/11636ed/22-random.json) | JavaScript | 0.235 | 0.229–0.238 | 0.386 | 0.526 | 15 / 16 | 2\* |
| [22.22.0 ramp](series/11636ed/22-ramp.json) | C++ | 0.632 | 0.627–0.645 | 0.877 | 0.414 | 8 / 16 | 0\*, 1\*, 2\*, 3, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 ramp](series/11636ed/22-ramp.json) | Rust | 0.771 | 0.761–0.788 | 0.927 | 0.440 | 9 / 16 | 0\*, 1\*, 2\*, 6, 10\*, 11, 13\* |
| [22.22.0 ramp](series/11636ed/22-ramp.json) | JavaScript | 0.243 | 0.240–0.247 | 0.364 | 0.420 | 16 / 16 | None |
| [22.22.0 runs](series/11636ed/22-runs.json) | C++ | 0.562 | 0.560–0.564 | 0.768 | 0.476 | 10 / 16 | 0\*, 1\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 runs](series/11636ed/22-runs.json) | Rust | 0.707 | 0.706–0.710 | 0.851 | 0.523 | 10 / 16 | 0\*, 1\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 runs](series/11636ed/22-runs.json) | JavaScript | 0.228 | 0.228–0.230 | 0.359 | 0.414 | 14 / 16 | 2, 13\* |
| [25.9.0 random](series/11636ed/25-random.json) | C++ | 0.663 | 0.654–0.672 | 0.793 | 0.875 | 11 / 16 | 0\*, 1\*, 2\*, 4\*, 13 |
| [25.9.0 random](series/11636ed/25-random.json) | Rust | 0.764 | 0.753–0.776 | 0.838 | 0.871 | 12 / 16 | 0\*, 1\*, 2\*, 3 |
| [25.9.0 random](series/11636ed/25-random.json) | JavaScript | 0.218 | 0.215–0.223 | 0.357 | 0.482 | 16 / 16 | None |
| [25.9.0 ramp](series/11636ed/25-ramp.json) | C++ | 0.634 | 0.632–0.635 | 0.866 | 0.463 | 11 / 16 | 0\*, 1\*, 2\*, 4\*, 13\* |
| [25.9.0 ramp](series/11636ed/25-ramp.json) | Rust | 0.713 | 0.712–0.715 | 0.890 | 0.469 | 13 / 16 | 0\*, 1\*, 2\* |
| [25.9.0 ramp](series/11636ed/25-ramp.json) | JavaScript | 0.242 | 0.241–0.242 | 0.365 | 0.418 | 15 / 16 | 2\* |
| [25.9.0 runs](series/11636ed/25-runs.json) | C++ | 0.556 | 0.554–0.558 | 0.701 | 0.522 | 11 / 16 | 0\*, 1\*, 2, 4\*, 13\* |
| [25.9.0 runs](series/11636ed/25-runs.json) | Rust | 0.646 | 0.644–0.647 | 0.758 | 0.537 | 12 / 16 | 0\*, 1\*, 4\*, 13 |
| [25.9.0 runs](series/11636ed/25-runs.json) | JavaScript | 0.229 | 0.228–0.230 | 0.361 | 0.410 | 14 / 16 | 2\*, 13\* |

## [4d7a5ed](series/4d7a5ed/build.json) on Apple M3 Pro

### Ordinary build

| Node and input | Compared with | Geometric | 95% interval | Arithmetic | One pass | Wins | Slower tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [22.22.0 random](series/4d7a5ed/22-random.json) | C++ | 0.574 | 0.568–0.579 | 0.720 | 0.743 | 11 / 16 | 1\*, 2\*, 4\*, 11\*, 13\* |
| [22.22.0 random](series/4d7a5ed/22-random.json) | Rust | 0.712 | 0.703–0.719 | 0.789 | 0.795 | 11 / 16 | 1\*, 2\*, 4, 11\*, 13 |
| [22.22.0 random](series/4d7a5ed/22-random.json) | JavaScript | 0.200 | 0.198–0.201 | 0.320 | 0.498 | 16 / 16 | None |
| [22.22.0 ramp](series/4d7a5ed/22-ramp.json) | C++ | 0.534 | 0.531–0.536 | 0.698 | 0.377 | 10 / 16 | 1\*, 2, 3\*, 4\*, 11\*, 13\* |
| [22.22.0 ramp](series/4d7a5ed/22-ramp.json) | Rust | 0.652 | 0.647–0.661 | 0.751 | 0.400 | 12 / 16 | 1\*, 2\*, 11\*, 13\* |
| [22.22.0 ramp](series/4d7a5ed/22-ramp.json) | JavaScript | 0.208 | 0.207–0.209 | 0.308 | 0.375 | 16 / 16 | None |
| [22.22.0 runs](series/4d7a5ed/22-runs.json) | C++ | 0.500 | 0.499–0.502 | 0.664 | 0.472 | 11 / 16 | 1\*, 2, 3, 4\*, 11\* |
| [22.22.0 runs](series/4d7a5ed/22-runs.json) | Rust | 0.632 | 0.630–0.633 | 0.748 | 0.519 | 11 / 16 | 1\*, 2, 4\*, 11\*, 13\* |
| [22.22.0 runs](series/4d7a5ed/22-runs.json) | JavaScript | 0.202 | 0.202–0.203 | 0.329 | 0.406 | 15 / 16 | 2\* |
| [25.9.0 random](series/4d7a5ed/25-random.json) | C++ | 0.577 | 0.567–0.589 | 0.675 | 0.815 | 13 / 16 | 2, 3, 4\* |
| [25.9.0 random](series/4d7a5ed/25-random.json) | Rust | 0.659 | 0.648–0.674 | 0.718 | 0.816 | 15 / 16 | 2 |
| [25.9.0 random](series/4d7a5ed/25-random.json) | JavaScript | 0.191 | 0.189–0.196 | 0.307 | 0.472 | 16 / 16 | None |
| [25.9.0 ramp](series/4d7a5ed/25-ramp.json) | C++ | 0.525 | 0.521–0.528 | 0.633 | 0.406 | 14 / 16 | 2, 4\* |
| [25.9.0 ramp](series/4d7a5ed/25-ramp.json) | Rust | 0.592 | 0.587–0.595 | 0.663 | 0.411 | 15 / 16 | 2 |
| [25.9.0 ramp](series/4d7a5ed/25-ramp.json) | JavaScript | 0.199 | 0.197–0.200 | 0.284 | 0.364 | 16 / 16 | None |
| [25.9.0 runs](series/4d7a5ed/25-runs.json) | C++ | 0.502 | 0.501–0.503 | 0.622 | 0.529 | 13 / 16 | 2, 3, 4\* |
| [25.9.0 runs](series/4d7a5ed/25-runs.json) | Rust | 0.585 | 0.584–0.586 | 0.679 | 0.545 | 15 / 16 | 2 |
| [25.9.0 runs](series/4d7a5ed/25-runs.json) | JavaScript | 0.207 | 0.207–0.208 | 0.341 | 0.417 | 15 / 16 | 2\* |

### Checked arithmetic

| Node and input | Compared with | Geometric | 95% interval | Arithmetic | One pass | Wins | Slower tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [22.22.0 random](series/4d7a5ed/22-random.json) | C++ | 0.667 | 0.662–0.675 | 0.866 | 0.747 | 9 / 16 | 0\*, 1\*, 2\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 random](series/4d7a5ed/22-random.json) | Rust | 0.828 | 0.820–0.838 | 0.935 | 0.798 | 9 / 16 | 0\*, 1\*, 2\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 random](series/4d7a5ed/22-random.json) | JavaScript | 0.232 | 0.230–0.235 | 0.371 | 0.500 | 15 / 16 | 2\* |
| [22.22.0 ramp](series/4d7a5ed/22-ramp.json) | C++ | 0.629 | 0.626–0.631 | 0.854 | 0.430 | 8 / 16 | 0\*, 1\*, 2\*, 3\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 ramp](series/4d7a5ed/22-ramp.json) | Rust | 0.768 | 0.760–0.779 | 0.908 | 0.456 | 10 / 16 | 0\*, 1\*, 2\*, 10\*, 11\*, 13\* |
| [22.22.0 ramp](series/4d7a5ed/22-ramp.json) | JavaScript | 0.245 | 0.245–0.246 | 0.371 | 0.428 | 15 / 16 | 2\* |
| [22.22.0 runs](series/4d7a5ed/22-runs.json) | C++ | 0.561 | 0.560–0.563 | 0.767 | 0.479 | 10 / 16 | 0\*, 1\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 runs](series/4d7a5ed/22-runs.json) | Rust | 0.709 | 0.707–0.710 | 0.852 | 0.527 | 10 / 16 | 0\*, 1\*, 4\*, 10\*, 11\*, 13\* |
| [22.22.0 runs](series/4d7a5ed/22-runs.json) | JavaScript | 0.227 | 0.226–0.227 | 0.354 | 0.412 | 14 / 16 | 2\*, 13\* |
| [25.9.0 random](series/4d7a5ed/25-random.json) | C++ | 0.657 | 0.649–0.665 | 0.784 | 0.804 | 11 / 16 | 0\*, 1\*, 2\*, 4\*, 13 |
| [25.9.0 random](series/4d7a5ed/25-random.json) | Rust | 0.750 | 0.740–0.762 | 0.827 | 0.806 | 12 / 16 | 0\*, 1\*, 2\*, 4 |
| [25.9.0 random](series/4d7a5ed/25-random.json) | JavaScript | 0.218 | 0.216–0.222 | 0.351 | 0.466 | 16 / 16 | None |
| [25.9.0 ramp](series/4d7a5ed/25-ramp.json) | C++ | 0.636 | 0.631–0.641 | 0.874 | 0.462 | 10 / 16 | 0\*, 1\*, 2\*, 3, 4\*, 13\* |
| [25.9.0 ramp](series/4d7a5ed/25-ramp.json) | Rust | 0.717 | 0.713–0.721 | 0.907 | 0.468 | 13 / 16 | 0\*, 1\*, 2\* |
| [25.9.0 ramp](series/4d7a5ed/25-ramp.json) | JavaScript | 0.241 | 0.239–0.243 | 0.363 | 0.415 | 15 / 16 | 2\* |
| [25.9.0 runs](series/4d7a5ed/25-runs.json) | C++ | 0.558 | 0.557–0.559 | 0.704 | 0.526 | 10 / 16 | 0\*, 1\*, 2\*, 3, 4\*, 13\* |
| [25.9.0 runs](series/4d7a5ed/25-runs.json) | Rust | 0.650 | 0.648–0.651 | 0.762 | 0.541 | 11 / 16 | 0\*, 1\*, 2\*, 4\*, 13\* |
| [25.9.0 runs](series/4d7a5ed/25-runs.json) | JavaScript | 0.230 | 0.230–0.231 | 0.363 | 0.414 | 14 / 16 | 2\*, 13\* |

## [0d039ba](series/0d039ba/build.json) on Apple M3 Pro

### Ordinary build

| Node and input | Compared with | Geometric | 95% interval | Arithmetic | One pass | Wins | Slower tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [22.22.0 random](series/0d039ba/22-random.json) | C++ | 0.904 | 0.877–0.932 | 1.202 | 1.165 | 7 / 16 | 1\*, 2\*, 4\*, 5, 8\*, 9, 11, 13\*, 14\* |
| [22.22.0 random](series/0d039ba/22-random.json) | Rust | 1.153 | 1.121–1.189 | 1.652 | 1.231 | 7 / 16 | 1\*, 2, 4\*, 5, 6\*, 8\*, 11, 13\*, 14\* |
| [22.22.0 random](series/0d039ba/22-random.json) | JavaScript | 0.308 | 0.300–0.318 | 0.602 | 0.736 | 12 / 16 | 4\*, 5\*, 13\*, 14\* |
| [22.22.0 ramp](series/0d039ba/22-ramp.json) | C++ | 0.920 | 0.892–0.950 | 1.255 | 1.035 | 8 / 16 | 1\*, 2, 3\*, 4\*, 8\*, 11, 13\*, 14\* |
| [22.22.0 ramp](series/0d039ba/22-ramp.json) | Rust | 1.107 | 1.079–1.156 | 1.442 | 1.091 | 8 / 16 | 1\*, 2, 3, 4\*, 6\*, 8\*, 13\*, 14\* |
| [22.22.0 ramp](series/0d039ba/22-ramp.json) | JavaScript | 0.366 | 0.355–0.380 | 0.766 | 1.040 | 12 / 16 | 4\*, 5\*, 13\*, 14\* |
| [22.22.0 runs](series/0d039ba/22-runs.json) | C++ | 0.863 | 0.845–0.871 | 1.104 | 1.078 | 8 / 16 | 1\*, 3, 4\*, 5, 8\*, 11\*, 13\*, 14\* |
| [22.22.0 runs](series/0d039ba/22-runs.json) | Rust | 1.092 | 1.072–1.101 | 1.405 | 1.169 | 9 / 16 | 1\*, 4\*, 6\*, 8\*, 11\*, 13\*, 14\* |
| [22.22.0 runs](series/0d039ba/22-runs.json) | JavaScript | 0.355 | 0.349–0.359 | 0.714 | 0.924 | 11 / 16 | 2\*, 4\*, 5\*, 13\*, 14\* |
| [25.9.0 random](series/0d039ba/25-random.json) | C++ | 0.803 | 0.783–0.870 | 0.969 | 1.052 | 11 / 16 | 4\*, 5, 6\*, 8\*, 13\* |
| [25.9.0 random](series/0d039ba/25-random.json) | Rust | 0.924 | 0.886–0.958 | 1.168 | 1.070 | 10 / 16 | 3, 4\*, 5, 6\*, 8\*, 13 |
| [25.9.0 random](series/0d039ba/25-random.json) | JavaScript | 0.262 | 0.258–0.281 | 0.448 | 0.578 | 14 / 16 | 4\*, 5 |
| [25.9.0 ramp](series/0d039ba/25-ramp.json) | C++ | 0.711 | 0.669–0.769 | 0.901 | 0.986 | 10 / 16 | 2, 3, 4\*, 5, 13\*, 14 |
| [25.9.0 ramp](series/0d039ba/25-ramp.json) | Rust | 0.850 | 0.806–0.909 | 1.143 | 1.014 | 10 / 16 | 3, 4\*, 5, 6\*, 13, 14\* |
| [25.9.0 ramp](series/0d039ba/25-ramp.json) | JavaScript | 0.299 | 0.288–0.317 | 0.577 | 0.860 | 14 / 16 | 4\*, 5\* |
| [25.9.0 runs](series/0d039ba/25-runs.json) | C++ | 0.761 | 0.728–0.788 | 0.899 | 0.988 | 11 / 16 | 2, 3, 4\*, 6, 8\* |
| [25.9.0 runs](series/0d039ba/25-runs.json) | Rust | 0.885 | 0.862–0.914 | 1.059 | 0.989 | 12 / 16 | 3, 4\*, 6\*, 8\* |
| [25.9.0 runs](series/0d039ba/25-runs.json) | JavaScript | 0.319 | 0.309–0.331 | 0.604 | 0.784 | 13 / 16 | 2, 4\*, 5\* |

### Checked arithmetic

| Node and input | Compared with | Geometric | 95% interval | Arithmetic | One pass | Wins | Slower tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| [22.22.0 random](series/0d039ba/22-random.json) | C++ | 1.438 | 1.395–1.492 | 1.629 | 1.073 | 4 / 16 | 0\*, 1\*, 2\*, 3, 4\*, 7\*, 8\*, 10, 12\*, 13\*, 14\*, 15 |
| [22.22.0 random](series/0d039ba/22-random.json) | Rust | 1.834 | 1.782–1.906 | 2.377 | 1.133 | 3 / 16 | 0\*, 1\*, 2\*, 3\*, 4\*, 6\*, 7\*, 8\*, 10, 12\*, 13\*, 14\*, 15\* |
| [22.22.0 random](series/0d039ba/22-random.json) | JavaScript | 0.490 | 0.476–0.513 | 0.757 | 0.678 | 11 / 16 | 2, 4\*, 8\*, 13\*, 14\* |
| [22.22.0 ramp](series/0d039ba/22-ramp.json) | C++ | 1.387 | 1.341–1.431 | 1.684 | 0.616 | 4 / 16 | 0\*, 1\*, 2\*, 3\*, 4\*, 7\*, 8\*, 11, 12\*, 13\*, 14\*, 15 |
| [22.22.0 ramp](series/0d039ba/22-ramp.json) | Rust | 1.669 | 1.606–1.747 | 2.231 | 0.649 | 3 / 16 | 0\*, 1\*, 2\*, 3, 4\*, 6\*, 7\*, 8\*, 10\*, 12\*, 13\*, 14\*, 15\* |
| [22.22.0 ramp](series/0d039ba/22-ramp.json) | JavaScript | 0.552 | 0.530–0.573 | 0.812 | 0.619 | 11 / 16 | 4\*, 7, 8\*, 13\*, 14\* |
| [22.22.0 runs](series/0d039ba/22-runs.json) | C++ | 1.249 | 1.226–1.271 | 1.498 | 0.759 | 3 / 16 | 0\*, 1\*, 2, 3\*, 4\*, 7\*, 8\*, 10, 11\*, 12\*, 13\*, 14\*, 15\* |
| [22.22.0 runs](series/0d039ba/22-runs.json) | Rust | 1.582 | 1.560–1.605 | 2.101 | 0.823 | 2 / 16 | 0\*, 1\*, 2, 3, 4\*, 6\*, 7\*, 8\*, 10\*, 11\*, 12\*, 13\*, 14\*, 15 |
| [22.22.0 runs](series/0d039ba/22-runs.json) | JavaScript | 0.514 | 0.505–0.525 | 0.747 | 0.650 | 11 / 16 | 2\*, 4\*, 8\*, 13\*, 14\* |
| [25.9.0 random](series/0d039ba/25-random.json) | C++ | 1.380 | 1.330–1.410 | 1.594 | 1.158 | 6 / 16 | 0\*, 1\*, 2\*, 4\*, 6\*, 7, 8\*, 12\*, 13\*, 15 |
| [25.9.0 random](series/0d039ba/25-random.json) | Rust | 1.588 | 1.445–1.624 | 2.052 | 1.178 | 5 / 16 | 0\*, 1\*, 2\*, 3, 4\*, 6\*, 7\*, 8\*, 12\*, 13\*, 15 |
| [25.9.0 random](series/0d039ba/25-random.json) | JavaScript | 0.451 | 0.432–0.462 | 0.713 | 0.637 | 13 / 16 | 4\*, 8\*, 13\* |
| [25.9.0 ramp](series/0d039ba/25-ramp.json) | C++ | 1.225 | 1.148–1.293 | 1.471 | 0.682 | 5 / 16 | 0\*, 1, 2\*, 3, 4\*, 6\*, 7\*, 8\*, 12\*, 13\*, 14 |
| [25.9.0 ramp](series/0d039ba/25-ramp.json) | Rust | 1.465 | 1.371–1.550 | 1.991 | 0.701 | 5 / 16 | 0\*, 1, 2\*, 3, 4\*, 6\*, 7\*, 8\*, 12\*, 13\*, 14\* |
| [25.9.0 ramp](series/0d039ba/25-ramp.json) | JavaScript | 0.515 | 0.490–0.536 | 0.749 | 0.594 | 12 / 16 | 4\*, 7, 8\*, 14 |
| [25.9.0 runs](series/0d039ba/25-runs.json) | C++ | 1.172 | 1.131–1.207 | 1.421 | 0.814 | 5 / 16 | 0\*, 1\*, 2, 4\*, 6\*, 7\*, 8\*, 12\*, 13\*, 14, 15 |
| [25.9.0 runs](series/0d039ba/25-runs.json) | Rust | 1.364 | 1.328–1.408 | 1.873 | 0.814 | 7 / 16 | 0\*, 1\*, 4\*, 6\*, 7\*, 8\*, 12\*, 13\*, 14 |
| [25.9.0 runs](series/0d039ba/25-runs.json) | JavaScript | 0.491 | 0.477–0.509 | 0.724 | 0.646 | 12 / 16 | 2, 4\*, 8\*, 13 |
