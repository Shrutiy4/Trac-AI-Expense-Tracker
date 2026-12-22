# Assistant evaluation

The synthetic routing replay in tool_selection_results.csv contains 60 authored questions derived from ten scenarios. It selected the expected tool for 48 of 60 cases. These are closely related paraphrases, so the score does not estimate real user accuracy.

The replay calls the intent selector only. It does not establish correct arguments, database records, numerical results, clarification behavior or live language-model answer quality. The prior focused controller test used mocked retrieval. No live provider or database was contacted.
