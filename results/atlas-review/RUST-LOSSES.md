# Where Rust took less time

These tables contain every case whose four-input geometric mean is below one or whose Rust interval ends below one for at least one input. Each cell divides the Rust median by the Veyra median. Values below one favour Rust.

The four letters follow the same input order as the columns. R means the upper interval endpoint is below one, V means the lower endpoint is above one and ? means the interval includes one. These are individual, unadjusted intervals. There is no interval for the four-input geometric mean.

The time column is the largest observed Veyra-minus-Rust median difference in nanoseconds among the four inputs. This is a descriptive maximum selected after seeing the results. The complete CSV includes every interval, difference and static optimization label for all 120 tasks.

## WebAssembly

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| runs | 0.800 | 0.819 | 0.802 | 0.804 | 0.806 | RRRR | 1366.3 |
| inventory | 0.909 | 0.914 | 0.914 | 0.913 | 0.912 | RRRR | 548.9 |
| partition | 0.919 | 0.902 | 0.989 | 0.956 | 0.941 | RRRR | 628.8 |
| editdistance | 0.949 | 0.952 | 0.952 | 0.964 | 0.954 | RRRR | 480.1 |
| heap | 0.970 | 0.963 | 0.976 | 1.000394 | 0.977 | RRR? | 393.6 |
| topk | 0.986 | 0.987 | 0.980 | 0.991 | 0.986 | ?RRR | 58.0 |
| sand | 0.886 | 0.887 | 0.986 | 2.001 | 1.116 | RRRV | 457.1 |
| mode8 | 0.882 | 0.865 | 1.127 | 3.492 | 1.316 | RRVV | 232.3 |
| probing | 1.015 | 1.009 | 0.907 | 1.064 | 0.997 | ??RV | 140.0 |
| faces | 1.042 | 1.043 | 0.968 | 0.996 | 1.012 | VVR? | 210.8 |
| cachemiss | 1.142 | 1.148 | 1.083 | 0.921 | 1.069 | VVVR | 111.5 |
| heat | 1.146 | 1.158 | 1.153 | 0.903 | 1.084 | VVVR | 2589.9 |
| sieve | 0.985 | 0.989 | 0.991 | 1.010 | 0.994 | ???? | 104.2 |
| gradient | 1.012 | 0.977 | 1.000857 | 1.008 | 0.999207 | ???? | 218.1 |

## Native

| Case | Random A | Random B | Ramps | Constant | Mean | Intervals | Largest gap (ns) |
|---|---:|---:|---:|---:|---:|---|---:|
| dijkstra | 0.972 | 0.966 | 0.896 | 0.914 | 0.936 | RRRR | 296.0 |
| chain | 0.952 | 0.954 | 0.947 | 0.959 | 0.953 | RRRR | 93.9 |
| mad | 0.964 | 0.966 | 0.961 | 0.974 | 0.967 | RRRR | 13.5 |
| topk | 0.980 | 0.956 | 0.990 | 0.999001 | 0.981 | RR?? | 80.4 |
| scheduler | 0.990 | 0.982 | 0.950 | 0.971 | 0.973 | ??R? | 87.1 |
| inventory | 0.980 | 0.992 | 0.991 | 0.982 | 0.986 | ???R | 122.0 |
| verlet | 1.004 | 0.991 | 0.962 | 1.005 | 0.990 | ??R? | 116.0 |
| span | 0.992 | 0.994 | 0.977 | 1.003 | 0.991 | ??R? | 3.4 |
| sieve | 1.003 | 0.995 | 0.978 | 0.991 | 0.992 | ??R? | 131.8 |
| lcs | 0.987 | 0.993 | 0.996 | 0.993 | 0.992 | ??R? | 218.3 |
| cachemiss | 0.999 | 0.982 | 0.998 | 0.999 | 0.994 | ?R?? | 51.4 |
| tour | 1.000579 | 1.015 | 0.981 | 0.990 | 0.997 | ?V?R | 105.0 |
| impulses | 2.240 | 2.462 | 0.939 | 1.919 | 1.776 | VVRV | 192.8 |
| traffic | 1.003 | 0.979 | 1.003 | 0.978 | 0.991 | ???? | 181.2 |
| reservoir | 0.999931 | 0.996 | 0.989 | 0.993 | 0.994 | ???? | 115.9 |
| boxes | 0.995 | 0.993 | 0.999034 | 0.999 | 0.997 | ???? | 1.9 |
| sand | 1.000829 | 0.984 | 1.003 | 0.998 | 0.997 | ???? | 59.0 |
| pid | 0.997 | 0.993 | 0.999 | 0.998 | 0.997 | ???? | 155.7 |
| bilinear | 0.992 | 0.999 | 1.004 | 0.993 | 0.997 | ???? | 23.2 |
| editdistance | 0.999 | 0.997 | 0.994 | 1.000223 | 0.997 | ???? | 78.9 |
| highpass | 1.002 | 0.971 | 1.000826 | 1.018 | 0.998 | ???? | 302.3 |
| kmeans | 1.003 | 1.000141 | 0.991 | 0.998 | 0.998 | ???? | 15.1 |
| knockout | 1.000706 | 0.990 | 1.001 | 0.999973 | 0.998 | ???? | 31.5 |
| total | 1.002 | 1.005 | 1.004 | 0.982 | 0.998 | ???? | 2.2 |
| luma | 0.999391 | 0.997 | 0.998 | 1.000073 | 0.999 | ???? | 0.5 |
| uppercase | 1.000390 | 0.994 | 0.999 | 1.001 | 0.999 | ???? | 2.1 |
| spring | 1.005 | 0.984 | 1.006 | 1.000185 | 0.999 | ???? | 45.7 |
| wavegrid | 0.984 | 1.000375 | 1.008 | 1.004 | 0.999019 | ???? | 47.7 |
| backwards | 1.000582 | 1.004 | 0.996 | 0.998 | 0.999503 | ???? | 1.5 |
| welford | 1.000986 | 0.997 | 1.002 | 0.999860 | 0.999926 | ???? | 53.2 |
