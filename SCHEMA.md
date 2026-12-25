# `window.SITE_DATA` 数据结构规范（SCHEMA）

本规范用于约束《健康评估》复习站的数据产出。所有并行负责章节解析的 Worker **必须**严格按照本规范向 `work/chapters_json/chXX.json` 输出单章 JSON 文件，最终由 `work/merge_data.py` 校验并合并为前端消费的 `data/site_data.js`。

---

## 1. 顶层结构（`window.SITE_DATA`）

由 `work/merge_data.py` 自动装配生成：

```json
{
  "meta": {
    "title": "健康评估 · 3天期末冲刺复习站",
    "sourceBook": "《健康评估学习指导与习题集》",
    "totalPages": 112,
    "chapterCount": 10,
    "questionCount": 801,
    "keyQuestionCount": 240,
    "typeCounts": { "A1": 387, "A2": 70, "B": 147, "TERM": 67, "BLANK": 76, "SHORT": 45, "CASE": 12 },
    "typeLabels": { "...": "..." },
    "builtAt": "2026-12-25 19:00:00"
  },
  "sprintPlan": [
    {
      "day": 1,
      "title": "Day 1 · 基础框架与核心症状",
      "focus": "打牢评估基础、护理诊断思维与常见症状高频考点",
      "chapterIds": ["ch01", "ch02", "ch03", "ch04"],
      "chapterTitles": ["第1章 绪论", "..."],
      "questionCount": 224,
      "keyQuestionCount": 70,
      "estimatedHours": 4.1
    }
  ],
  "chapters": [ /* 10 个 chapter 对象，按 number 升序 */ ]
}
```

---

## 2. 单章文件规范（`work/chapters_json/chXX.json`）

每个文件对应一个 `chapter` 对象（JSON 根为 `{}`，UTF-8 无 BOM 编码），文件名与 `id` 一致（如 `ch01.json` ~ `ch10.json`）：

```json
{
  "id": "ch01",
  "number": 1,
  "title": "绪论",
  "shortTitle": "绪论",
  "pages": "1-4",
  "weight": "low",
  "sprintDay": 1,
  "summary": [
    {
      "heading": "健康评估的概念与地位",
      "points": [
        "健康评估是护理程序的首要环节，贯穿护理实践全过程。",
        "涵盖生理、心理、社会文化三个维度的主观与客观资料。"
      ]
    }
  ],
  "keyDifficulties": [
    {
      "title": "健康评估与护理程序的关系",
      "type": "重点",
      "content": "评估→诊断→计划→实施→评价，评估是第一步且动态循环……",
      "mnemonic": "评诊计实评，评估打头阵"
    }
  ],
  "quickTables": [
    {
      "title": "主观资料 vs 客观资料对比",
      "headers": ["维度", "主观资料", "客观资料"],
      "rows": [
        ["获取方式", "会谈/询问病史", "体格检查/实验室与辅助检查"],
        ["典型例子", "头晕、胸痛、恶心", "体温38.5℃、心率110次/分"]
      ]
    }
  ],
  "questions": [ /* 见第 3 节 */ ]
}
```

### `chapter` 字段说明

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 章节唯一标识，固定为 `ch01` ~ `ch10` |
| `number` | `integer` | 是 | 章节序号 `1` ~ `10` |
| `title` | `string` | 是 | 完整章名（不含“第X章”，如 `"常见症状评估"`） |
| `shortTitle` | `string` | 是 | 2–5 字导航短标题（如 `"常见症状"`） |
| `pages` | `string` | 是 | 原书起止页码字符串（如 `"23-37"`） |
| `weight` | `string` | 是 | 考试权重：`"high"` \| `"medium"` \| `"low"` |
| `sprintDay` | `integer` | 是 | 建议归属的 3 天冲刺日程：`1` \| `2` \| `3` |
| `summary` | `array` | 是 | 内容提要数组，每项 `{ heading: string, points: string[] }` |
| `keyDifficulties` | `array` | 是 | 重难点解析数组，每项 `{ title, type, content, mnemonic }`；`type` 限于 `"重点"` \| `"难点"` \| `"易混对比"` \| `"口诀速记"`，`mnemonic` 无口诀时填空字符串 `""` |
| `quickTables` | `array` | 是 | 速查对比表数组，每项 `{ title: string, headers: string[], rows: string[][] }`；无表格时填 `[]` |
| `questions` | `array` | 是 | 本章全部习题数组，**必须收录原书全部题目，不可遗漏或截断** |

---

## 3. 题目对象规范（`question`）

```json
{
  "id": "ch01-a1-001",
  "chapterId": "ch01",
  "type": "A1",
  "typeLabel": "A1型单句最佳选择题",
  "number": 1,
  "isKey": true,
  "groupStem": "",
  "stem": "健康评估是护理程序中的（  ）",
  "options": [
    { "key": "A", "text": "次要环节" },
    { "key": "B", "text": "首要环节" },
    { "key": "C", "text": "第三环节" },
    { "key": "D", "text": "相关环节" },
    { "key": "E", "text": "最终环节" }
  ],
  "answer": "B",
  "explanation": "护理程序分为评估、诊断、计划、实施、评价五个步骤，健康评估是首要环节，也是后续一切护理决策的依据。",
  "memoryTip": "口诀：评诊计实评，评估排第一。",
  "sourcePage": 2
}
```

### `question` 字段说明

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 全站唯一 ID，格式：`{chapterId}-{type小写}-{三位序号}`，如 `ch05-a1-001`、`ch05-b-059`、`ch07-case-001` |
| `chapterId` | `string` | 是 | 必须与所属章节 `chapter.id` 完全一致 |
| `type` | `string` | 是 | 题型代码，限于以下 10 种之一（见下表） |
| `typeLabel` | `string` | 是 | 中文题型名称（见下表） |
| `number` | `integer` | 是 | 该题在原书对应题型中的题号（无编号的单题填 `1`） |
| `isKey` | `boolean` | 是 | 是否为高频/重点必刷题（建议每章标记约 25%–35% 为 `true`，覆盖核心考点、数值阈值、典型病例与易错题） |
| `groupStem` | `string` | 是 | 共享题干/背景说明：A3/A4 题填共用病例描述，B 型题可填本组配伍提示（如 `"以下题共用备选答案"`）；其余题型填 `""` |
| `stem` | `string` | 是 | 完整题干文本（修复 PDF 断行，保留清晰标点与括号/空格） |
| `options` | `array` | 是 | 选择题为 `[{ "key": "A", "text": "..." }, ...]`；非选择题（`TERM`/`BLANK`/`SHORT`/`CASE`）固定填 `[]` |
| `answer` | `string` | 是 | 必须非空。单选（`A1`/`A2`/`A3`/`A4`/`B`）填单个大写字母如 `"B"`；多选（`X`）填连续大写字母如 `"ABC"`；非选择题填完整参考答案（填空多空用 `；` 分隔，简答/病例保留分点结构） |
| `explanation` | `string` | 是 | 面向零基础考生的细致解析：说明“为什么选这个/为什么不选干扰项”或答题采分点，口吻通俗清晰，不跳步 |
| `memoryTip` | `string` | 是 | 一句话速记技巧或口诀（可为空字符串 `""`，重点题建议必写） |
| `sourcePage` | `integer` | 是 | 该题题干所在原书 PDF 页码（正整数，`1`–`112`） |

### 题型代码与标签映射

| `type` | `typeLabel` | 原书对应小节 | `options` 要求 |
| --- | --- | --- | --- |
| `A1` | `A1型单句最佳选择题` | （一）A1 型题 | 必填（A–E），答案须在 `options[].key` 中 |
| `A2` | `A2型病例摘要选择题` | （二）A2 型题 | 必填（A–E），答案须在 `options[].key` 中 |
| `A3` | `A3型病例组最佳选择题` | A3 型题（如有） | 必填，共享病例放 `groupStem` |
| `A4` | `A4型病例串最佳选择题` | A4 型题（如有） | 必填，共享病例放 `groupStem` |
| `B` | `B型配伍选择题` | （三）B 型题 | 必填：每道子题均需把本组共享选项 A–E 完整展开写入 `options` |
| `X` | `X型多项选择题` | X 型题（如有） | 必填，多选答案每个字母均须在 `options[].key` 中 |
| `TERM` | `名词解释` | 二、名词解释 | 填 `[]` |
| `BLANK` | `填空题` | 三、填空题 | 填 `[]` |
| `SHORT` | `简答题` | 四、简答题 | 填 `[]` |
| `CASE` | `论述/病例分析题` | 五、论述题 / 五、病例分析 | 填 `[]` |

---

## 4. 数据质量与校验命令

1. **B 型题展开规则**：原书 B 型题先列 A–E 五个备选答案，再列若干道编号题干；入库时**每一道编号题干**单独生成一个 `question` 对象，并把该组 A–E 完整填入该题的 `options` 数组，`groupStem` 写 `"【配伍题共用备选答案】"` 或组号说明。
2. **修复 PDF 换行**：拼接被 PDF 页宽截断的中文句子和选项文字，确保无无意义的词中断行，同时保留医学符号（如 `℃`、`mmHg`、`×10^12/L`、`＞`、`＜`、`～`）。
3. **合并与校验**：章节 JSON 就绪后运行：
   ```powershell
   python work/merge_data.py --strict
   ```
   脚本将自动检查全部必填字段、选项格式、答案字母匹配、题号唯一性，输出 `data/site_data.js` 与 `work/build_report.json`。
