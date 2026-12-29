# Ledger · Local edition

Open [index.html](index.html) in a desktop browser. It works offline. Ask “How many paid orders in Bristol?” Check the measure, city and status. Change the city in the interpretation, then select **Restore model**.

## Use the larger transformer

1. Keep at least 2 GB of memory free. Open **Local model**.
2. Select **Choose local model**. Choose the [ledger.bin](ledger.bin) file in this directory. Its size is 442,722,912 bytes. The browser checks the expected hash before loading it.
3. Wait until the model is ready. Ask a new question, such as “Which channel has the most refunded orders in Kyoto?” Check the selected filters and open the rows used to compute the answer.
4. Choose **Use included model** to return to the smaller model. The larger file stays on disk. A fresh page opens with the small model.

The language model reads the question and selects six values. A separate Veyra program calculates the numbers from the table. These models handle a fixed English order schema. They can select a wrong filter or miss a request they should decline. Inspect the interpretation before relying on an answer.

The [usage guide](https://github.com/veyra-lang/labs/blob/main/manual/ledger.md) explains the CSV fields. The [evaluation](https://github.com/veyra-lang/labs/tree/main/bench/ledger/evaluation-2) contains the questions, results and mistakes.

The larger model is adapted from [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B/tree/c1899de289a04d12100db370d81485cdf75e47ca). The [notices](NOTICE.txt), [upstream license](QWEN-LICENSE.txt) and [project license](LICENSE.txt) travel with these files.

SHA-256 of ledger.bin

```text
1c59662f5d5c2a952e45773d1628bd0e3fe7d5ed2cfc592796f2dbe92d2c3ae5
```
