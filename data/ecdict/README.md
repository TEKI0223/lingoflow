# ECDICT lemma list

`lemma.en.txt` is the English lemma list from [ECDICT](https://github.com/skywind3000/ECDICT)
by Lin Wei (skywind3000), compiled from the British National Corpus, NodeBox Linguistics and
Yasumasa Someya's lemma list. Per its header it is free to use for research and/or educational
purposes.

Format: `lemma/frequency -> form1,form2,...`. Loaded server-side by `lib/lexicon/lemma.ts` to map
inflected forms (ran, running) to their lemma (run) when saving lookups.
