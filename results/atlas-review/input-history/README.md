# Why the initial count changed

Two pilot runs used the same generator, the same source program and the same seed. The first seed produced 26 byte-level disagreements with the 0.2.0 compiler and 24 with 0.2.1. The input digests revealed a difference **before** either compiler's output ran.

The original generator passed `NaN` and `-NaN` through JavaScript numbers. After warming up the generator in Node 25.9.0, the sign was lost for some inputs. The [original generator](programs.mjs.txt) and [original driver](run.mjs.txt) are here along with the four untouched pilot records.

For geometry 1 with seed 1579204061 and argument 1587469465, compare these input digests.

| Representation | Input SHA-256 | Observed in |
| --- | --- | --- |
| Both signs | `f751188f24a6f5af160b59c9f47af0d2c64563acc6f4142bbc6c774f58523e09` | [0.2.0 pilot](0.2.0-pilot-1579204061.json) |
| Positive only | `1f53ec214531cff92b81caa1dd8970a66410aebcd7559c4ceb1b27fc093ddc5a` | [0.2.1 pilot](0.2.1-pilot-1579204061.json) |

The two missing comparisons were the native coordinate and colour projections for this input. The [second 0.2.0 pilot](0.2.0-pilot-20948194.json) and [second 0.2.1 pilot](0.2.1-pilot-20948194.json) used identical input bytes.

The [updated generator](../../../bench/audit/programs.mjs) writes the sign and payload of every NaN as integer bits in both storage widths. Both representations of the special input run, plus a separate test with varied payloads. The [0.2.0 first](0.2.0-1579204061.json) and [second](0.2.0-20948194.json) matched-input runs produced the same failures as [0.2.1 first](../optimizer-1579204061.json) and [second](../optimizer-20948194.json). Repeating both runs on 0.2.1 produced identical files on this machine.

`python3 -B bench/audit/verify_record.py` matches each old input to its new counterpart, reconstructs the original negative results, checks the stored examples as actual floating-point words and compares both releases. A different C compiler, architecture or runtime can choose different encodings. These generated tests are independent of Atlas timing.
