# Where Rust took less time

These tables contain every case whose four-input geometric mean is below one or whose Rust interval ends below one for at least one input. Each cell divides the Rust median by the Veyra median. Values below one favour Rust.

The four letters follow the same input order as the columns. R means the upper interval endpoint is below one, V means the lower endpoint is above one and ? means the interval includes one. These are individual, unadjusted intervals. There is no interval for the four-input geometric mean.

The time column is the largest observed Veyra-minus-Rust median difference in nanoseconds among the four inputs. This is a descriptive maximum selected after seeing the results. The complete CSV includes every interval, difference and static optimization label for all 120 tasks.

## WebAssembly

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| sand | 0.885 | 0.932 | 0.946 | 2.086 | 1.130 | RRRV | 487.4 |
| unions | 0.836 | 0.816 | 1.273 | 1.365 | 1.043 | RRVV | 495.2 |
| heat | 1.150 | 1.151 | 1.202 | 0.923 | 1.101 | VVVR | 2340.8 |
| gradient | 1.007 | 1.012 | 0.980 | 0.999403 | 0.999537 | ???? | 211.9 |

## Native

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| chain | 0.944 | 0.961 | 0.944 | 0.914 | 0.941 | RRRR | 173.3 |
| dijkstra | 0.982 | 0.927 | 0.888 | 0.948 | 0.936 | ?RR? | 348.4 |
| mad | 0.981 | 0.980 | 0.970 | 0.928 | 0.965 | ??RR | 28.5 |
| topk | 0.947 | 0.955 | 0.982 | 0.977 | 0.965 | RR?? | 105.9 |
| inventory | 0.986 | 0.975 | 0.980 | 0.982 | 0.981 | ?R?? | 171.0 |
| cachemiss | 1.002 | 0.952 | 0.976 | 1.050 | 0.995 | ?R?? | 147.7 |
| envelope | 1.002 | 1.006 | 1.014 | 0.965 | 0.997 | ???R | 454.7 |
| unique | 1.084 | 1.033 | 1.052 | 0.926 | 1.022 | VVVR | 141.5 |
| impulses | 2.581 | 2.687 | 0.945 | 1.963 | 1.894 | VVRV | 193.0 |
| lcs | 0.998 | 0.970 | 0.994 | 0.773 | 0.929 | ???? | 4599.6 |
| traffic | 1.018 | 0.965 | 0.964 | 0.987 | 0.983 | ???? | 331.7 |
| depthbuffer | 0.979 | 0.982 | 1.014 | 0.962 | 0.984 | ???? | 70.5 |
| scheduler | 0.963 | 0.969 | 1.026 | 0.985 | 0.985 | ??V? | 100.4 |
| boxes | 0.952 | 1.005 | 1.008 | 0.985 | 0.987 | ???? | 15.0 |
| welford | 0.989 | 1.001 | 1.001 | 0.962 | 0.988 | ???? | 710.3 |
| uppercase | 0.960 | 1.003 | 1.016 | 0.978 | 0.989 | ???? | 15.4 |
| highpass | 0.985 | 0.993 | 0.970 | 1.009 | 0.989 | ???? | 359.6 |
| knockout | 0.964 | 0.999 | 0.995 | 1.001 | 0.989 | ???? | 123.5 |
| luma | 0.990 | 1.000152 | 1.011 | 0.971 | 0.993 | ???? | 5.4 |
| lis | 0.998 | 1.016 | 0.965 | 0.994 | 0.993 | ???? | 715.5 |
| verlet | 1.009 | 1.005 | 0.996 | 0.966 | 0.994 | ???? | 119.8 |
| bresenham | 0.987 | 1.005 | 0.981 | 1.004 | 0.994 | ???? | 1489.1 |
| span | 1.018 | 1.019 | 0.987 | 0.965 | 0.997 | ???? | 5.7 |
| sse | 1.012 | 1.004 | 1.007 | 0.972 | 0.998 | ???? | 6.2 |
| spring | 0.996 | 0.996 | 1.003 | 0.999 | 0.998 | ???? | 13.1 |
| biquad | 0.997 | 0.996 | 0.999980 | 1.001 | 0.998 | ???? | 53.5 |
| kmeans | 1.003 | 1.007 | 0.994 | 0.991 | 0.999 | ???? | 17.0 |
| nearest | 0.987 | 0.987 | 1.018 | 1.004 | 0.999 | ???? | 47.4 |
