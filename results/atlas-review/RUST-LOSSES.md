# Where Rust took less time

These tables contain every case whose four-input geometric mean is below one or whose Rust interval ends below one for at least one input. Each cell divides the Rust median by the Veyra median. Values below one favour Rust.

The four letters follow the same input order as the columns. R means the upper interval endpoint is below one, V means the lower endpoint is above one and ? means the interval includes one. These are individual, unadjusted intervals. There is no interval for the four-input geometric mean.

The time column is the largest observed Veyra-minus-Rust median difference in nanoseconds among the four inputs. This is a descriptive maximum selected after seeing the results. The complete CSV includes every interval, difference and static optimization label for all 120 tasks.

## WebAssembly

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| unions | 0.872 | 0.794 | 1.271 | 1.403 | 1.054 | RRVV | 706.0 |
| heat | 1.145 | 1.205 | 1.168 | 0.918 | 1.103 | VVVR | 2574.8 |
| faces | 1.049 | 1.156 | 0.961 | 1.291 | 1.107 | ??RV | 273.0 |
| sand | 0.868 | 1.007 | 0.973 | 2.030 | 1.146 | R??V | 592.7 |

## Native

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| chain | 0.949 | 0.889 | 0.944 | 0.952 | 0.933 | ??RR | 267.9 |
| dijkstra | 1.039 | 1.077 | 0.930 | 0.879 | 0.978 | ??RR | 355.4 |
| mad | 0.879 | 0.963 | 0.975 | 0.971 | 0.946 | ???R | 55.1 |
| lis | 0.887 | 0.992 | 0.964 | 1.036 | 0.968 | ??R? | 3094.9 |
| topk | 0.932 | 0.986 | 0.993 | 0.999169 | 0.977 | R??? | 159.1 |
| impulses | 2.585 | 2.702 | 0.935 | 1.962 | 1.892 | VVRV | 221.9 |
| kmeans | 0.883 | 0.828 | 1.029 | 1.004 | 0.932 | ???? | 473.1 |
| inventory | 0.939 | 0.922 | 0.971 | 0.990 | 0.955 | ???? | 694.2 |
| prim | 0.921 | 0.975 | 0.969 | 0.966 | 0.957 | ???? | 499.7 |
| sand | 0.999286 | 0.867 | 0.977 | 1.021 | 0.964 | ???? | 685.0 |
| luma | 0.967 | 0.925 | 0.997 | 0.982 | 0.967 | ???? | 16.7 |
| saturator | 0.969 | 0.906 | 1.009 | 1.000846 | 0.970 | ???? | 380.4 |
| boxes | 0.910 | 1.003 | 0.982 | 0.992 | 0.971 | ???? | 31.8 |
| scheduler | 0.981 | 0.922 | 0.984 | 0.999283 | 0.971 | ???? | 263.7 |
| wavegrid | 0.977 | 0.905 | 1.012 | 1.005 | 0.974 | ???? | 387.5 |
| lcs | 0.938 | 0.984 | 1.006 | 0.985 | 0.978 | ???? | 1342.5 |
| cachemiss | 0.970 | 0.967 | 0.995 | 0.986 | 0.980 | ???? | 122.7 |
| traffic | 1.054 | 0.882 | 1.016 | 0.998 | 0.985 | ???? | 1424.8 |
| welford | 0.966 | 1.005 | 0.973 | 0.998 | 0.985 | ???? | 702.3 |
| uppercase | 0.972 | 0.974 | 1.010 | 0.990 | 0.986 | ???? | 12.5 |
| knockout | 0.979 | 1.007 | 0.982 | 0.982 | 0.988 | ???? | 85.5 |
| bresenham | 1.001 | 0.976 | 0.987 | 0.997 | 0.990 | ???? | 1910.9 |
| arena | 0.984 | 0.979 | 1.004 | 0.997 | 0.991 | ???? | 141.5 |
| bucket | 0.997 | 1.010 | 0.976 | 0.990 | 0.993 | ???? | 204.4 |
| unique | 1.046 | 0.933 | 1.022 | 0.985 | 0.995 | ??V? | 193.3 |
| reservoir | 0.976 | 1.029 | 0.984 | 0.999 | 0.997 | ???? | 306.4 |
| pid | 0.970 | 1.038 | 0.996 | 0.993 | 0.999 | ???? | 838.6 |
| span | 0.971 | 1.029 | 0.989 | 1.009 | 0.999369 | ???? | 5.8 |
