# Ask a question about orders

Open [Ledger](https://veyra-lang.github.io/veyra/ledger/). It starts with 384 sample orders. Type **How many paid orders in Bristol?** and choose **Ask**. Check the three choices that matter. The measure should be Order count, City should be Bristol and Status should be paid.

Change City to Kyoto. The count updates without running the model again. Change Group by to Channel to see the breakdown. Choose **Restore model** to get back to the interpretation of the original question.

## Follow inference in Veyra

Choose [Inference code](https://veyra-lang.github.io/veyra/ledger/#inference). Start at `decode` and follow a token with **Tokens**. **Attention** shows the last head calculation for head 1 of the last layer. **Layers** displays the size of the hidden vector at each layer. **Choices** compares the highest scores for each output. A question outside the supported columns can stop after the first choice.

Under **Calculation**, change the filters or edit an order. The totals change immediately. The token sequence and model scores stay fixed until you ask again. **Download .vey** saves the full calculation or the transformer with the current model dimensions. Weights are a separate input.

## See where a number comes from

The model reads the words you enter. It selects a calculation, a grouping, three optional filters and a sort order. A separate [Veyra program](https://github.com/veyra-lang/labs/blob/main/examples/ledger/query.vey) reads the matching rows and calculates the answer. The model never reads the table. The calculation cannot execute model-generated code.

Try editing an amount under **Orders** with Total revenue selected. Increasing one included order by 10 raises its city's total by 10. Filter that order out and the same edit has no effect on the answer. Choose **Save answer** to export the current result. **Save CSV** keeps all the rows in the source table, including the ones filtered out.

## Bring a table

Use **CSV format** to download a sample. Save a UTF-8 table with one order per line. The header names must appear exactly once, in any order. The three numbers are non-negative whole numbers up to 100,000,000. The file may contain up to 65,536 orders and 4 MiB.

```csv
city,channel,status,amount,minutes,items
Kyoto,app,paid,125,18,3
Porto,web,refunded,61,24,1
Kyoto,store,paid,90,35,2
```

| Field | Accepted values |
| --- | --- |
| City | Austin, Bristol, Kyoto, Porto |
| Channel | web, app, store |
| Status | paid, cancelled, refunded |
| Amount | Whole credits |
| Minutes | Delivery time in whole minutes |
| Items | Number of items |

The three rows above give **215 credits** in Kyoto, **61** in Porto and **276** overall. The default total includes cancelled and refunded orders. Choose paid for settled orders. An empty selection has a count of zero. Other measures have no value until a row matches. Equal scores are ordered alphabetically.

## See what the model can miss

Ask for the top customer last month. This table has neither customer names nor dates. A good answer declines that request. The model can also misunderstand a word or silently select the wrong calculation. Check the interpretation before using an answer. One request can select a single measure and at most one grouping. Split a request for both revenue and average delivery time into two questions.

**Inside the transformer** shows the final token's hidden-state magnitude across layers and the model's original scores for the six menus. High scores are possible even when a selection is wrong. The bars measure activity. They do not identify a cause for a decision.

## Choose a model

Ledger includes a ten-layer transformer with 7,225,216 parameters. Its 7.3 MB checkpoint runs locally in WebAssembly. A worker handles inference while the table stays responsive. Closing the page discards table edits. Save a CSV if you want to keep them.

For the larger model, [download the local edition](https://github.com/veyra-lang/labs/releases/download/v0.4.0/veyra-ledger-local-0.4.0.zip) and extract it, or use the [adapter instructions](https://github.com/veyra-lang/labs/tree/main/bench/ledger) to build the 442.7 MB checkpoint. Open the model menu and select its `ledger.bin`. The 28-layer decoder uses weights adapted from Qwen3-0.6B, a reduced vocabulary and a specialised readout. It has 441,147,392 parameters. The two versions share [one Veyra decoder](https://github.com/veyra-lang/labs/blob/main/examples/ledger/transformer.vey). The training and packing tools use Python and MLX.

## Verify the answers

The [second evaluation](https://github.com/veyra-lang/labs/tree/main/bench/ledger/evaluation-2) contains 144 new questions. The included model was correct on 108, including 18 correct abstentions. The larger one was correct on 116, including 25 correct abstentions. Each had to recognise 32 unsupported requests. You can also inspect the [first edition](https://github.com/veyra-lang/labs/tree/main/bench/ledger/evaluation) and its separate 120 questions. Each supported question must produce the right result on three tables, including ties and missing groups. The comparison separates two ways of asking the reference models to respond, plain SQL and a choice from each menu. This test measures one English order schema. It gives no evidence about open-ended conversations or another business domain.
