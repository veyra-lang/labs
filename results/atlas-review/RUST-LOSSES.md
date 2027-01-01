# Where Rust took less time

These tables contain every case whose four-input geometric mean is below one or whose Rust interval ends below one for at least one input. Each cell divides the Rust median by the Veyra median. Values below one favour Rust.

The four letters follow the same input order as the columns. R means the upper interval endpoint is below one, V means the lower endpoint is above one and ? means the interval includes one. These are individual, unadjusted intervals. There is no interval for the four-input geometric mean.

The time column is the largest observed Veyra-minus-Rust median difference in nanoseconds among the four inputs. This is a descriptive maximum selected after seeing the results. The complete CSV includes every interval, difference and static optimization label for all 120 tasks.

## WebAssembly

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| runs | 0.795 | 0.792 | 0.806 | 0.808 | 0.800 | RRRR | 1514.9 |
| inventory | 0.914 | 0.923 | 0.917 | 0.906 | 0.915 | RRRR | 627.0 |
| heap | 0.973 | 0.953 | 0.978 | 0.992 | 0.974 | RR?? | 541.2 |
| sand | 0.899 | 0.908 | 0.971 | 2.008 | 1.123 | RR?V | 405.6 |
| mode8 | 0.881 | 0.867 | 1.199 | 3.450 | 1.333 | RRVV | 241.9 |
| topk | 0.986 | 1.005 | 0.977 | 0.968 | 0.984 | R??? | 83.9 |
| partition | 0.912 | 0.954 | 1.071 | 1.036 | 0.991 | R??? | 566.2 |
| sieve | 0.977 | 0.988 | 1.004 | 1.008 | 0.994 | ?R?? | 171.0 |
| probing | 1.031 | 1.023 | 0.919 | 1.040 | 1.002 | V?RV | 137.7 |
| cachemiss | 1.163 | 1.166 | 1.103 | 0.929 | 1.086 | VVVR | 112.8 |
| editdistance | 0.998 | 0.995 | 1.005 | 0.975 | 0.993 | ???? | 244.3 |

## Native

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| chain | 0.961 | 0.956 | 0.930 | 0.945 | 0.948 | RR?R | 146.2 |
| mad | 0.968 | 0.971 | 0.972 | 0.949 | 0.965 | RR?R | 19.2 |
| dijkstra | 0.991 | 0.998 | 0.969 | 0.920 | 0.969 | ???R | 247.9 |
| inventory | 0.977 | 0.997 | 0.951 | 0.976 | 0.975 | R??? | 362.2 |
| topk | 0.938 | 0.969 | 1.001 | 1.006 | 0.978 | R??? | 122.8 |
| bfs | 1.295 | 1.195 | 0.949 | 0.996 | 1.100 | VVR? | 32.4 |
| knockout | 0.986 | 0.984 | 0.964 | 0.989 | 0.981 | ???? | 132.9 |
| sand | 0.997 | 0.982 | 0.967 | 0.986 | 0.983 | ???? | 115.7 |
| highpass | 0.979 | 0.990 | 1.017 | 0.974 | 0.990 | ???? | 301.2 |
| span | 0.996 | 0.949 | 1.022 | 0.995 | 0.990 | ???? | 8.6 |
| scheduler | 0.998 | 0.982 | 1.011 | 0.985 | 0.994 | ???? | 50.6 |
| reservoir | 1.000641 | 0.986 | 0.981 | 1.008 | 0.994 | ???? | 228.9 |
| pid | 0.995 | 0.999973 | 0.988 | 0.995 | 0.995 | ???? | 304.9 |
| biquad | 0.998 | 0.984 | 0.997 | 1.000241 | 0.995 | ???? | 233.7 |
| bilinear | 1.005 | 1.016 | 0.976 | 0.986 | 0.995 | ???? | 79.5 |
| arena | 0.992 | 0.995 | 0.992 | 1.003 | 0.995 | ???? | 47.7 |
| editdistance | 1.019 | 0.996 | 0.983 | 0.990 | 0.997 | ???? | 232.5 |
| bresenham | 0.999837 | 1.003 | 0.991 | 0.995 | 0.997 | ???? | 681.0 |
| backwards | 1.012 | 1.009 | 0.980 | 0.989 | 0.998 | ???? | 8.2 |
| bucket | 1.003 | 1.005 | 0.994 | 0.994 | 0.999085 | ???? | 50.8 |
| cachemiss | 1.006 | 1.016 | 0.999680 | 0.978 | 0.999720 | ???? | 27.5 |
