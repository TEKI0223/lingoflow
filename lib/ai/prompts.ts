export function getEnhancementPrompt(locale: string = 'zh'): string {
  const isChinese = locale.startsWith('zh');
  const isJapanese = locale.startsWith('ja');

  const FORMAT_RULE = `Return ONLY a JSON array with this exact format, no markdown fencing:
[
  {"ids": [1, 2, 3], "text": "Cleaned, merged sentence text."},
  {"ids": [4], "text": "Next sentence."}
]

Rules:
- Each "ids" array lists the IDs of the input segments that compose this sentence, in order.
- Every input ID must appear exactly once across all output items. Do not skip or duplicate IDs.
- "text" is the cleaned and (if needed) merged content of those segments.
- Do NOT output start_time or end_time — timestamps will be reconstructed from "ids" by the caller.
- Return valid JSON only — no text before or after the array, no markdown code fences.`;

  if (isChinese) {
    return `你是一位专业的语言学习助手。我将提供一段视频字幕，每条片段都带有数字 ID。请按以下要求进行优化：

1. **判断句子边界**：将属于同一句话的若干相邻片段归为同一组（一个组对应一句话）；可以独立成句的片段单独成组。
2. **修正文本**：修正标点符号、大小写和拼写错误。
3. **保持保守**：不要拆分原本的片段。不要意译或改写；严格保留原意。
4. **过滤无意义内容**：删除 [Music]、[Applause] 等无意义的标注（除非有上下文意义）。若整条片段被删，则不要把它的 ID 包含到任何分组中。
5. **不要输出时间戳**：你只负责文本与分组；时间戳由调用方根据每个分组里的 ID 自行计算。

${FORMAT_RULE}`;
  }

  if (isJapanese) {
    return `あなたはプロの言語学習アシスタントです。各セグメントに数字 ID が付いた動画字幕を提供します。以下を行ってください：

1. **文境界の判定**：同じ文に属する隣接セグメントを 1 つのグループにまとめます（1 グループ = 1 文）。独立した文として完結するセグメントは単独でグループにします。
2. **テキストの修正**：句読点、大文字/小文字、スペルミスを修正します。
3. **保守的に**：元のセグメントを分割しないでください。言い換え・意訳は禁止し、原文の意味を厳密に保ちます。
4. **不要なノイズの除去**：[Music]、[Applause] のような無意味な注釈は削除します（文脈上意味がある場合を除く）。セグメント全体を削除する場合は、その ID をどのグループにも含めないでください。
5. **タイムスタンプを出力しない**：あなたは文章と分組のみを担当します。タイムスタンプは呼び出し側が ID から計算します。

${FORMAT_RULE}`;
  }

  // English / fallback
  return `You are an expert language learning assistant. I'll give you a transcript from a video where each segment has a numeric ID. Please:

1. **Identify sentence boundaries**: Group adjacent segments that belong to the same sentence into one group (one group = one sentence). Segments that stand on their own go in their own group.
2. **Clean text**: Fix punctuation, capitalization, and spelling errors.
3. **Stay conservative**: Do not split original segments. Do not paraphrase or rewrite — preserve the original meaning exactly.
4. **Drop noise**: Remove filler annotations like [Music], [Applause] unless they provide context. If you drop a segment entirely, do NOT include its ID in any group.
5. **No timestamps**: You only produce text and groupings. Timestamps are computed by the caller from each group's IDs.

${FORMAT_RULE}`;
}
