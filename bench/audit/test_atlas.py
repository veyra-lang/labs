"""Small adversarial tests of the new checks. No timing data or network needed."""
import math
import unittest

from check_atlas import (
    CheckedColumn, as_double, check_cells, clean_stats, judge_float,
    near, packed, validate_counts, cases,
)
from atlas_inputs import WIDTH, input_pairs
from atlas_fraction import fractional_pairs
from report_contract import strict_json, check_batch, check_candidate_map, check_calibration


class ReportTests(unittest.TestCase):
    def test_silent_json_replacements(self):
        for text in ('{"time":2,"time":1}', '{"row":{"ok":true,"ok":false}}',
                     '[NaN]', '[Infinity]', '[-Infinity]', '[1e309]', '[-1e309]'):
            with self.subTest(text=text), self.assertRaises(ValueError):
                strict_json(text)
        self.assertEqual(strict_json('{"a":1}'), {"a": 1})

    def test_batches_are_counts_and_samples_are_rounded_times(self):
        ok = dict(batch=2048, raw=[1, 2.1, 3.456], median=2.1, lo=1, hi=3.456)
        check_batch("Veyra", ok, 3)
        with self.assertRaises(ValueError):
            check_batch("Python", dict(ok, batch=500001), 3)
        for changes in (dict(batch=1.5), dict(batch=True), dict(batch=-1), dict(batch=500001),
                        dict(raw=[1, 2]), dict(raw=[1, True, 3]), dict(raw=[1, 2, 3.0001]),
                        dict(raw=[math.inf, 2, 3]), dict(median=False)):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                check_batch("Rust", ok | changes, 3)

    def test_calibration_reconstructs_all_probes_and_all_samples(self):
        record = dict(probes=[[1,110000,109375,71000000],[64,7000000,7000001,6999999]],
                      elapsedNs=[7000000]*5, batch=64, raw=[109375]*5, sufficient=True)
        check_calibration(record, 5)
        for changes in [dict(batch=32), dict(probes=record["probes"][1:]),
                        dict(probes=[record["probes"][0],[32,3500000,3500000,3500000]]),
                        dict(probes=record["probes"]+[record["probes"][1]]),
                        dict(probes=[[True,7000000,7000000,7000000]]),
                        dict(elapsedNs=[7000000]*4),dict(elapsedNs=[7001000]*5),
                        dict(sufficient=False),dict(raw=[109375.001]*5)]:
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                check_calibration(record | changes, 5)

    def test_a_second_previous_entry_cannot_hide_behind_the_first(self):
        pair = dict(ratio=1.0, ci=[0.99, 1.01])
        row = dict(pair, previous=pair, results={"Veyra": {}, "Rust": {}})
        check_candidate_map(row)
        for changes in (dict(results={"Previous": {}}), dict(ci=[2, 1]),
                        dict(ratio=True), dict(previous={"ratio": 1, "ci": [0, 1]})):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                check_candidate_map(row | changes)

    def test_missing_backend_or_guard_coverage_is_rejected(self):
        size = 17
        sample = dict(calls=size * 2, arrays=size * 16, guardChecks=0, failures=[])

        def target(*extra):
            shared = ("Veyra", "Previous", "Rust", "C++", "Scalar", "Renamed", "Permuted")
            entries = {key: sample.copy() for key in shared + extra}
            entries["Padded"] = dict(sample, guardChecks=size * 16)
            return entries

        report = dict(web=target("Go", "TypeScript"), native=target(), failures=[],
                      nativeGo=dict(fixtureOutputs=1440, groups=3, timingSamples=0,
                                    scratchInspected=False))
        self.assertEqual(validate_counts(report, size), [])
        report["web"]["Padded"]["guardChecks"] = 0
        self.assertTrue(validate_counts(report, size))
        report["native"]["Duplicate"] = report["native"].pop("Rust")
        with self.assertRaises(ValueError):
            validate_counts(report, size)


class StateTests(unittest.TestCase):
    def test_a_correct_checksum_can_hide_a_wrong_stable_partition(self):
        # Both swapped positions have zero weight in the reported checksum.
        inputs = bytearray(WIDTH)
        inputs[0] = 17
        inputs[32] = 91
        reference = next(f for _, _, f in cases if f.__name__ == "partition")
        output = [0] * WIDTH
        scalar = reference(inputs, bytes(WIDTH), output, [0] * WIDTH)
        correct = packed("r", output)
        output[0], output[32] = output[32], output[0]
        self.assertEqual(scalar, sum(i % 32 * v for i, v in enumerate(output)))
        stats = clean_stats()
        check_cells(stats, "partition", "r", packed("r", output), correct, bytes(len(correct)), True, True)
        self.assertEqual(stats["failures"], ["partition r"])

    def test_no_read_before_write_or_negative_subscript(self):
        col = CheckedColumn([42] * WIDTH, True)
        with self.assertRaises(ValueError):
            _ = col[0]
        with self.assertRaises(IndexError):
            _ = col[-1]
        with self.assertRaises(IndexError):
            col[WIDTH] = 0
        col[1] = 7
        self.assertEqual(col[1], 7)
        with self.assertRaises(ValueError):
            CheckedColumn([1] * WIDTH)[2] = 4

    def test_peer_tolerance_never_hides_signed_zero_or_tail_edits(self):
        stats = clean_stats()
        tiny = math.nextafter(1., 2.)
        check_cells(stats, "signal", "z", as_double(tiny), as_double(1.), as_double(-12.), True, False)
        self.assertEqual(stats["scratchRounding"], 1)
        self.assertFalse(stats["failures"])
        check_cells(stats, "tail", "z", as_double(tiny), as_double(1.), as_double(1.), True, False)
        judge_float(stats, "zero", -0.0, 0.0, False, "scalarRounding")
        judge_float(stats, "scalar", tiny, 1., True, "scalarRounding")
        self.assertEqual(len(stats["failures"]), 3)
        self.assertFalse(near(float("nan"), 1., True))
        self.assertFalse(near(float("inf"), 1., True))

    def test_generators_are_reproducible_and_separate(self):
        first = list(input_pairs())
        self.assertEqual(first, list(input_pairs()))
        self.assertEqual(len({(a, b) for _, a, b in first}), 8)
        self.assertNotEqual(first[2], list(input_pairs(1))[2])
        for _, a, b in first:
            self.assertEqual(len(a), WIDTH)
            self.assertEqual(len(b), WIDTH)
        for _, x, y in fractional_pairs(19):
            self.assertEqual(len(x), WIDTH)
            self.assertEqual(len(y), WIDTH)
            self.assertTrue(all(0 <= v < 1 for v in x + y))
            self.assertTrue(any(v * 256 != int(v * 256) for v in x))


if __name__ == "__main__":
    unittest.main()
