export interface GrammarLesson {
  rule: string;
  title: string;
  category: 'Grammar' | 'Vocabulary' | 'Comprehension';
  summary: string;
  markdown: string;
}

/**
 * Original Class 10 Markdown notes linked directly by canonical `rule` tags.
 * Covers all 17 rule tags used across Phases 1–6 sample questions.
 */
export const GRAMMAR_LESSONS: GrammarLesson[] = [
  {
    rule: 'subject-verb-agreement',
    title: 'Subject–Verb Agreement',
    category: 'Grammar',
    summary: 'Match singular subjects with singular verbs and plural subjects with plural verbs.',
    markdown: `### Core Rule
A verb must agree with its **true subject** in number, not with a nearby noun inside a phrase.

- **Singular subject → singular verb**: *He **does** not like waking up early.*
- **Plural subject → plural verb**: *The flowers in the garden **smell** sweet.*

### High-Frequency Exam Traps
- **Each / Every / One of + plural noun** takes a **singular** verb:
  - *Each of the boys **has** completed the homework.*
  - *One of the books **belongs** to my uncle.*
- **Neither...nor / Either...or**: match the verb to the **nearer** subject:
  - *Neither Rahul nor his friends **were** present.*
- **Uncountable nouns** ending in \`-s\` (*news*, *mathematics*, *advice*) take a **singular** verb:
  - *The news **is** true.*`,
  },
  {
    rule: 'prepositions',
    title: 'Prepositions & Fixed Pairings',
    category: 'Grammar',
    summary: 'Choose exact prepositions for time, movement, comparison, and adjective pairings.',
    markdown: `### Time: \`since\` vs \`for\`
- **\`since\`** = starting point (*since 2021*, *since 8 a.m.*, *since Monday*).
- **\`for\`** = duration (*for five years*, *for two hours*).

### Position & Movement
- **\`between\`** = two people/things (*between the two sisters*).
- **\`among\`** = three or more.
- **\`onto\`** = movement onto a surface; **\`into\`** = movement inside a space.
- **\`above\`** = higher than, without touching (*clouds gathered above the town*).

### Fixed Pairings to Remember
- *good **at*** (not *in*)
- *excited **about***
- *congratulate someone **on***
- *senior / junior / superior **to*** (not *than*)
- *prefer tea **to** coffee* (not *than*)`,
  },
  {
    rule: 'tenses',
    title: 'Tenses & Sequence of Verbs',
    category: 'Grammar',
    summary: 'Keep verb forms consistent across habitual, past, continuous, and perfect actions.',
    markdown: `### Everyday Patterns
- **Simple present** for habits: *She **goes** to the library every Saturday.*
- **Past + Past**: match clause tenses (*Although it **was raining**, they **continued** the match*).
- **\`did not\` + base verb (V1)**: *She did not **go*** (never *did not went*).
- **\`to\` + base verb (V1)**: *began to **fall***.

### Perfect & Perfect Continuous
- **Past perfect + simple past** (earlier action first):
  - *The train **had already left** when we **reached** the station.*
- **Present perfect continuous** for an action still continuing from a point in time:
  - *We **have been waiting** since 8 a.m.*

### Special Structure
- **\`It is high time\` + subject + simple past (V2)**:
  - *It is high time you **started** preparing.*`,
  },
  {
    rule: 'degrees-of-comparison',
    title: 'Degrees of Comparison',
    category: 'Grammar',
    summary: 'Use positive, comparative, and superlative forms accurately without doubling.',
    markdown: `### Choosing the Degree
- **Positive**: describes one item (*tall*, *cheap*).
- **Comparative (\`-er\` / \`more\` + \`than\`)**: compares **two** items (*Meera is **taller than** her cousin*).
- **Superlative (\`the\` + \`-est\` / \`most\`)**: compares **three or more** (*the **most interesting** book this year*).

### Common Mistakes
- **Never double comparatives**: write ***cheaper***, not *more cheaper*.
- **Avoid \`tallest than\`**: use ***taller than*** when comparing two people.`,
  },
  {
    rule: 'conjunctions',
    title: 'Conjunctions & Correlative Pairs',
    category: 'Grammar',
    summary: 'Link clauses correctly and avoid redundant negatives after "unless".',
    markdown: `### Fixed Pairs
- **\`No sooner ... than\`** (never *when* or *then*):
  - *No sooner did the bell ring **than** the students rushed out.*
- **\`or\`** shows an alternative or consequence:
  - *Leave early **or** you will miss the bus.*

### Negative Conjunction Trap
- **\`Unless\`** already means **\`if not\`**. Do **not** add \`not\` again:
  - Wrong: *Unless you do not work hard...*
  - Right: *Unless you **work** hard, you cannot succeed.*`,
  },
  {
    rule: 'conditionals',
    title: 'Conditional Sentences',
    category: 'Grammar',
    summary: 'Match "if" clause tenses with the correct result clause.',
    markdown: `### First Conditional (Real Future Possibility)
**Structure:** \`If + simple present\`, \`subject + will + base verb\`

- *If you **study** regularly, you **will pass** the exam easily.*

### Quick Check
- Do **not** mix \`will\`, \`would\`, or \`had\` awkwardly inside the \`if\` result when the condition is present simple.`,
  },
  {
    rule: 'determiners',
    title: 'Determiners & Quantifiers',
    category: 'Grammar',
    summary: 'Match "any", "many", "a few", and "several" with countable or uncountable nouns.',
    markdown: `### Uncountable vs Countable
- **Uncountable nouns** (*milk*, *water*, *money*, *advice*): use **\`any\`** (questions/negatives), **\`some\`**, **\`much\`**, or **\`a little\`**.
  - *There isn't **any** milk left in the jug.*
- **Countable plural nouns** (*books*, *apples*): use **\`many\`**, **\`a few\`**, or **\`several\`**.

### Tip
If you cannot count it as *1, 2, 3* directly, avoid *many*, *a few*, and *several*.`,
  },
  {
    rule: 'active-passive',
    title: 'Active & Passive Voice',
    category: 'Grammar',
    summary: 'Swap subject and object and transform the verb to "be + V3" keeping the tense.',
    markdown: `### Core Formula
\`Object → Subject\` + **be-form (same tense)** + **Past Participle (V3)** + \`by + agent\`

### Tense Conversion Patterns
- **Simple Present**: *writes* → *is / are written*
- **Simple Past**: *watered* → *was / were watered*
- **Present Continuous**: *is baking* → *is / are being baked*
- **Past Continuous**: *was flying* → *was / were being flown*
- **Present Perfect**: *have finished* → *has / have been finished*
- **Simple Future**: *will announce* → *will be announced*
- **Modal**: *can solve* → *can be solved*

### Imperative Commands
- *Close the main door.* → ***Let** the main door **be closed**.*`,
  },
  {
    rule: 'direct-indirect',
    title: 'Direct & Indirect Speech',
    category: 'Grammar',
    summary: 'Shift pronouns, tenses, time words, and word order when reporting speech.',
    markdown: `### When Reporting Verb Is Past (\`said\`, \`told\`)
- **Tense backshift**:
  - \`am/is\` → \`was\` · \`are\` → \`were\`
  - \`will\` → \`would\` · \`can\` → \`could\`
  - Simple past (*bought*) → Past perfect (*had bought*)
- **Time words**: \`tomorrow\` → *the next day*, \`yesterday\` → *the previous day*.
- **\`said to me\`** → **\`told me\`** (never *told that* without an object, never *said me*).

### Exceptions (No Backshift)
- **Universal truths**: *The teacher said that the sun **rises** in the east.*
- **Present reporting verb** (\`says\`): *She says that she **likes** classical music.*

### Questions & Requests
- **Wh-question**: drop \`that\`, use statement order (*where **I lived***, not *where did I live*).
- **Yes/no question**: use **\`if\`** or **\`whether\`** + statement order.
- **Requests/commands**: \`requested / ordered + object + to + base verb\`.`,
  },
  {
    rule: 'vocab-synonym',
    title: 'Synonyms Strategy',
    category: 'Vocabulary',
    summary: 'Find the closest meaning using context, word roots, and elimination.',
    markdown: `### How to Solve Synonym Questions
1. **Check the part of speech** (noun, verb, adjective) — a synonym usually matches it.
2. **Eliminate opposites** first (often included as distractors, like *Slow* for *Swift*).
3. **Use positive / negative tone** (*Gloom* is negative → *Sadness*; *Polite* is positive → *Courteous*).
4. Revise your saved **Vocab Cards** regularly in **Review**.`,
  },
  {
    rule: 'vocab-antonym',
    title: 'Antonyms Strategy',
    category: 'Vocabulary',
    summary: 'Spot exact opposites while avoiding near-synonym traps.',
    markdown: `### How to Solve Antonym Questions
1. **Confirm you need the opposite**, not the synonym — exams often place a synonym right next to the target.
2. **Check prefixes**: \`un-\`, \`in-\`, \`im-\`, \`dis-\` often flip meaning.
3. **Match tone and strength**: *Ancient* ↔ *Modern*, *Permanent* ↔ *Temporary*, *Scarce* ↔ *Plentiful*.`,
  },
  {
    rule: 'one-word-substitution',
    title: 'One-Word Substitution',
    category: 'Vocabulary',
    summary: 'Break unfamiliar words into common Latin and Greek roots.',
    markdown: `### Useful Roots for Class 10
- **\`biblio-\`** = book (*bibliophile* = book lover)
- **\`-graph / -grapher\`** = write/compile (*lexicographer* = dictionary maker)
- **\`bio-\`** = life (*biography* = life story written by another)
- **\`omni-\` / \`carni-\` / \`herbi-\`** = all / meat / plants (*herbivore*)
- **\`a- / an-\`** = without (*anonymous* = unnamed)
- **\`il- / in-\`** = not (*illiterate* = unable to read or write)

### Time Words
- **Decade** = 10 years · **Century** = 100 years · **Fortnight** = 14 days.`,
  },
  {
    rule: 'idioms-phrases',
    title: 'Idioms & Phrases',
    category: 'Vocabulary',
    summary: 'Read the figurative meaning rather than literal words.',
    markdown: `### Key Rule
Never pick the option that simply repeats a literal word from the idiom (e.g., *cake*, *ice*, *beans*).

### Common Idioms
- **Break the ice**: start a friendly conversation.
- **A piece of cake**: something very easy.
- **Once in a blue moon**: very rarely.
- **Spill the beans**: reveal a secret.
- **Under the weather**: feeling slightly ill.
- **Burn the midnight oil**: study or work late at night.
- **A blessing in disguise**: something good that seemed bad at first.`,
  },
  {
    rule: 'spelling-rules',
    title: 'Spelling Rules',
    category: 'Vocabulary',
    summary: 'Master common vowel order, doubled consonants, and tricky endings.',
    markdown: `### High-Frequency Spelling Rules
- **\`i\` before \`e\`, except after \`c\`**: *ach**ie**ve*, *rec**ei**ve*.
- **Double consonants**:
  - *ne**c**e**ss**ary* (1 \`c\`, 2 \`s\`)
  - *to**m**o**rr**ow* (1 \`m\`, 2 \`r\`)
  - *be**g**i**nn**ing* (1 \`g\`, 2 \`n\`)
- **Silent letters**: *enviro**n**ment* (keep the \`n\`).
- **Look inside the root**: *defi**nite**ly* (from *finite*), *sep**a**rate*, *calend**ar***, *gramm**ar***.`,
  },
  {
    rule: 'contextual-vocabulary',
    title: 'Contextual Vocabulary (Cloze)',
    category: 'Comprehension',
    summary: 'Pick words that match both grammar and the overall mood of the passage.',
    markdown: `### Cloze Solving Steps
1. **Read the whole passage first** without filling blanks so you catch the story and tense.
2. **Check the words just before and after the blank** for collocations (*small acts of **kindness***).
3. **Eliminate tone mismatches**: positive stories rarely take negative words (*anger*, *mistake*, *waste*).
4. Re-read the completed sentence aloud mentally to test flow.`,
  },
  {
    rule: 'reading-detail',
    title: 'Reading Comprehension (Details)',
    category: 'Comprehension',
    summary: 'Locate exact facts in the passage instead of guessing from outside knowledge.',
    markdown: `### Answering Detail Questions
1. **Spot keywords** in the question (names, numbers, hours, causes).
2. **Scan the passage** for the exact sentence containing those words.
3. **Check distractors carefully** — wrong options often twist numbers (*forty* vs *fifty* vs *sixty*) or swap actors.
4. Rely only on what is **stated or directly supported** in the passage.`,
  },
  {
    rule: 'para-jumble',
    title: 'Para Jumble (Ordering)',
    category: 'Comprehension',
    summary: 'Follow opening sentences, pronoun links, and sequence markers.',
    markdown: `### Step-by-Step Ordering
1. **Find the opener**: usually introduces the person, place, or goal (*Maya planted a seed...*, *Neha wanted to improve...*).
2. **Track transition words**: *First → Next → Then → Finally* or *Cause → As a result → Consequently → Therefore*.
3. **Follow pronouns**: nouns come **before** *he / she / they / it*.
4. Check the **closing sentence** (*By sunset*, *Fortunately*, *Finally*, result/lesson).`,
  },
];

export const LESSONS_BY_RULE = new Map<string, GrammarLesson>(
  GRAMMAR_LESSONS.map((lesson) => [lesson.rule, lesson]),
);

export function getLessonByRule(rule: string): GrammarLesson | undefined {
  return LESSONS_BY_RULE.get(rule);
}

/**
 * Returns any rule tags present in `rules` that do not yet have a lesson.
 */
export function findMissingLessonRules(rules: readonly string[]): string[] {
  const unique = Array.from(new Set(rules)).sort();
  return unique.filter((rule) => !LESSONS_BY_RULE.has(rule));
}
