# Accepted 0.2.1 measurements

The [archive](verification.zip) preserves four accepted timing reports, instruction counts, input definitions, the exact compiler and browser adapter, the comparison tables and the original audit scripts. Its SHA-256 is `fa93fa2b857550c79db5f64518e25ffb69ee6680a150dfb53fc1e72db1607981`. The four timing reports and review folders were byte-compared with the earlier Labs checkout. The compiler and adapter match the hashes recorded by the measured runs.

Run `python3 -B bench/audit/verify_history.py` from the current checkout. This pairs the archive with [0.2.0](../version-0.2.0/verification.zip), verifies both archives before opening them and runs the original checks in a temporary directory. The exact code equality, historical launcher and NaN comparisons are properties of that pair. The [rejected first series](../version-0.2.1-first/README.md) retains its own diagnosis.
