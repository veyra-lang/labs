# Rejected 0.2.1 run

The first run produced all 120,960 times. It failed the minimum batch duration check. The [archive](verification.zip) contains the original reports for all languages and all inputs, the verifier, calibration rules, generated tasks, compiler bytes and tool records.

| Target | Input | Task | Implementation | Calls per batch | Median batch | Required |
| --- | --- | --- | --- | ---: | ---: | ---: |
| Web comparison | Random A | Top k | Python | 4 | 739,041 ns | 1,000,000 ns |

The Web column includes a separate CPython process. During the eight calibration attempts the probes for this one task varied enough to leave the last batch at four calls. The median of its 21 timed batches was below the predeclared threshold. The observations do not establish why the probes varied.

We kept this series and ran the **complete four-input experiment** again with the same compiler, sources, calibration limits, seed order and tools. None of the first series went into the replacement. This rule also discarded measurements favourable to Veyra. The first random input, for example, had 72 clear native wins against Rust here and 64 in the subsequent accepted series.

## Check the failure

SHA-256 of `verification.zip`

```text
7513f01d14cc2fa0ed108cc92406e89d84df24373ab186db153237fcf1965525
```

Extract to a new folder. From that folder run `python3 -B bench/atlas/verify.py`. It must stop at `sample web topk Python`. To count all short batches in the rejected archive and verify that the repeat used the same inputs, run this from a current Labs checkout.

```sh
python3 -B bench/audit/rejected_series.py
```

The [accepted reports](../../../../results/atlas-review/README.md) include all outcomes. The [earlier calibration pilot](../pilot-1/REVIEW.md) was a different experiment on the prior compiler.
